package dev.sarvathra.recorder

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.work.*
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID
import java.util.concurrent.TimeUnit

/** Upload is streamed by WorkManager; once accepted, the durable job runs on the computer. */
class ProcessingWorker(context: Context, parameters: WorkerParameters) : Worker(context, parameters) {
  override fun doWork(): Result {
    val id = inputData.getString("recording") ?: return Result.failure()
    val store = ProcessingStore(applicationContext)
    try {
      val config = store.configuration() ?: return Result.failure()
      val transport = ProcessingTransport(config.getJSONObject("pipeline"))
      var job = store.job(id) ?: return Result.failure()
      if (job.optString("phase") == "complete") return Result.success()
      if (job.optString("remoteID").isEmpty()) {
        setForegroundAsync(foreground(id)).get()
        store.update(id) { it.put("phase", "uploading").put("message", "Uploading audio…") }
        val language = job.optString("language").takeIf { !job.isNull("language") && it.matches(Regex("[a-zA-Z-]{2,10}")) }
        val audio = store.audio(id)
        require(audio.length() in 1..(2L * 1024 * 1024 * 1024)) { "Unsupported recording size." }
        store.update(id) { it.put("uploadStarted", true) }
        val upload = job.getString("sessionID")
        val path = "/v1/processing/uploads/$upload"
        val manifest = JSONObject().put("size", audio.length()).put("part_size", UPLOAD_PART_SIZE)
          .put("categories", job.optJSONArray("categories") ?: JSONArray())
        if (language != null) manifest.put("language", language)
        var state = JSONObject(transport.request(path, "POST", body = manifest.toString().toByteArray()).second)
        val partCount = ((audio.length() + UPLOAD_PART_SIZE - 1) / UPLOAD_PART_SIZE).toInt()
        require(state.getInt("part_size") == UPLOAD_PART_SIZE && state.getInt("part_count") == partCount)
        var next = state.getInt("next_part")
        require(next in 0..partCount)
        while (next < partCount && !state.has("accepted")) {
          if (isStopped) return Result.retry()
          val bytes = readUploadPart(audio, next)
          val digest = java.security.MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
          state = JSONObject(transport.request("$path/parts/$next", "PUT", body = bytes, contentType = "application/octet-stream", checksum = digest).second)
          val committed = state.getInt("next_part")
          require(committed == next + 1) { "Unexpected upload progress." }
          next = committed
          store.update(id) { it.put("uploadedBytes", state.getLong("uploaded_bytes")).put("uploadSize", audio.length())
            .put("message", "Uploading audio… ${state.getLong("uploaded_bytes") * 100 / audio.length()}%") }
        }
        if (isStopped) return Result.retry()
        val accepted = state.optJSONObject("accepted") ?: JSONObject(transport.request("$path/complete", "POST").second)
        val remote = accepted.getString("job_id")
        require(UUID.fromString(remote).toString() == remote.lowercase())
        job = store.update(id) { it.put("remoteID", remote).put("phase", "transcribing").put("message", "Audio uploaded. Processing continues when you leave the app.") }
      }
      if (isStopped) return Result.retry()
      val remote = job.getString("remoteID")
      if (job.optBoolean("resumeRequested")) {
        val state = JSONObject(transport.request("/v1/processing/jobs/$remote").second).getString("status")
        if (state in setOf("CANCELLED", "ERROR", "MAX_RECOVERY_ATTEMPTS_EXCEEDED")) transport.request("/v1/processing/jobs/$remote/resume", "POST")
        store.update(id) { it.remove("resumeRequested") }
      }
      val status = JSONObject(transport.request("/v1/processing/jobs/$remote").second)
      when (status.getString("status")) {
        "SUCCESS" -> {
          val result = transport.request("/v1/processing/jobs/$remote/result")
          check(result.first == 200) { "The result is not ready yet." }
          val transcript = transport.request("/v1/processing/jobs/$remote/transcript")
          check(transcript.first == 200) { "The transcript is not ready yet." }
          val metadata = JSONObject(result.second)
          val segments = JSONArray(transcript.second)
          store.update(id) { applyPipelineResult(it, metadata, segments) }
          ready(id)
          AssistantWorker.enqueue(applicationContext)
          return Result.success()
        }
        "ERROR", "CANCELLED", "MAX_RECOVERY_ATTEMPTS_EXCEEDED" -> {
          store.update(id) { it.put("phase", "failed").put("message", "Processing stopped. Resume to continue from saved progress.") }
          return Result.success()
        }
        else -> {
          val progress = status.optJSONObject("progress")
          val count = progress?.optInt("completed_chunks", 0) ?: 0
          store.update(id) { it.put("phase", "transcribing").put("chunkCount", count)
            .put("message", if (count > 0) "$count audio parts transcribed. Processing continues in the background." else "Audio uploaded. Waiting for processing.") }
        }
      }
      // A successor is durable and does not require a continuously running foreground service.
      enqueue(applicationContext, id, 15, ExistingWorkPolicy.APPEND_OR_REPLACE)
      return Result.success()
    } catch (e: Exception) {
      android.util.Log.w("SarvathraProcessing", "Processing ${e.javaClass.simpleName}; progress retained")
      val permanent = e is ProcessingHTTPError && (e.status in 300..499 && e.status != 429)
        || e is IllegalArgumentException || e is org.json.JSONException || e is javax.net.ssl.SSLHandshakeException
      val failureMessage = when (e) {
        is ProcessingHTTPError -> e.message
        is javax.net.ssl.SSLHandshakeException -> "Could not verify the processing service. Import your setup again."
        else -> "The processing result could not be read. Saved progress is retained."
      }
      store.update(id) { it.put("phase", if (permanent) "failed" else "paused")
        .put("message", if (permanent) failureMessage else "Waiting to reconnect. Saved progress will resume automatically.") }
      return if (permanent) Result.failure() else Result.retry()
    }
  }
  private fun notification(id: String, title: String, text: String, ongoing: Boolean): android.app.Notification {
    val context = applicationContext
    val channel = if (ongoing) "transcription-upload" else "transcription-ready"
    if (Build.VERSION.SDK_INT >= 26) context.getSystemService(NotificationManager::class.java)
      .createNotificationChannel(NotificationChannel(channel, if (ongoing) "Audio uploads" else "Transcripts", if (ongoing) NotificationManager.IMPORTANCE_LOW else NotificationManager.IMPORTANCE_DEFAULT))
    val intent = requireNotNull(context.packageManager.getLaunchIntentForPackage(context.packageName))
      .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
      .putExtra(RecorderImportService.RECORDING_EXTRA, id)
    val pending = PendingIntent.getActivity(context, id.hashCode(), intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    return NotificationCompat.Builder(context, channel).setSmallIcon(R.drawable.ic_recorder_import)
      .setContentTitle(title).setContentText(text).setContentIntent(pending)
      .setOngoing(ongoing).setAutoCancel(!ongoing).setOnlyAlertOnce(true)
      .setVisibility(NotificationCompat.VISIBILITY_PRIVATE).apply { if (ongoing) setProgress(0, 0, true) }.build()
  }
  private fun foreground(id: String): ForegroundInfo {
    val note = notification(id, "Uploading recording", "Transcription will continue on your computer.", true)
    return if (Build.VERSION.SDK_INT >= 29) ForegroundInfo(7320, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC) else ForegroundInfo(7320, note)
  }
  private fun ready(id: String) {
    val manager = NotificationManagerCompat.from(applicationContext)
    if (manager.areNotificationsEnabled()) manager.notify(id.hashCode() xor 0x5432,
      notification(id, "Transcript ready", "Open your recording to read the transcript and summary.", false))
  }
  companion object {
    fun start(context: Context, id: String, language: String?, categories: JSONArray? = null) {
      val store = ProcessingStore(context)
      check(store.configuration() != null) { "Import your transcription setup first." }
      store.audio(id)
      require(language == null || language.matches(Regex("[a-zA-Z-]{2,10}"))) { "Unsupported language code." }
      if (store.job(id)?.optString("phase") == "complete") return
      store.update(id) { it.put("phase", "preparing").put("message", "Waiting to upload…")
        .put("resumeRequested", !it.optString("remoteID").isEmpty())
        if (!it.optBoolean("uploadStarted") && it.optString("remoteID").isEmpty()) {
          it.put("language", language ?: JSONObject.NULL)
          if (categories != null) it.put("categories", categories)
        }
      }
      enqueue(context, id, 0, ExistingWorkPolicy.KEEP)
    }
    private fun enqueue(context: Context, id: String, delay: Long, policy: ExistingWorkPolicy) {
      val request = OneTimeWorkRequestBuilder<ProcessingWorker>()
        .setInputData(workDataOf("recording" to id))
        .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
        .setBackoffCriteria(BackoffPolicy.LINEAR, 10, TimeUnit.SECONDS)
        .setInitialDelay(delay, TimeUnit.SECONDS).build()
      WorkManager.getInstance(context).enqueueUniqueWork("transcription.$id", policy, request)
    }
  }
}

internal fun applyPipelineResult(job: JSONObject, result: JSONObject, segments: JSONArray) {
  val duration = result.getDouble("duration_seconds")
  require(duration.isFinite() && duration >= 0)
  var previous = -1.0
  for (index in 0 until segments.length()) {
    val part = segments.getJSONObject(index)
    val start = part.getDouble("start"); val end = part.getDouble("end")
    require(start.isFinite() && end.isFinite() && start >= 0 && start >= previous && end >= start && end <= duration + 2) { "Invalid transcript timestamps." }
    require(part.get("text") is String)
    previous = start
  }
  val metadata = result.getJSONObject("metadata")
  require(metadata.get("summary") is String && metadata.get("category") is String)
  require((0 until metadata.getJSONArray("titles").length()).all { metadata.getJSONArray("titles").get(it) is String })
  require(metadata.get("tags") is JSONArray)
  metadata.put("excerpts", false)
  job.put("duration", duration).put("segments", segments).put("metadata", metadata)
    .put("chunks", JSONArray().put(JSONObject().put("segments", segments).put("text", (0 until segments.length()).joinToString(" ") { segments.getJSONObject(it).getString("text") })))
    .put("phase", "complete").put("message", "Transcript ready")
}
