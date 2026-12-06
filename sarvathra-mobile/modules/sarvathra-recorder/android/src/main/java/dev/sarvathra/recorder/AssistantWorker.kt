package dev.sarvathra.recorder

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.work.*
import java.util.concurrent.TimeUnit

class AssistantWorker(context: Context, parameters: WorkerParameters) : Worker(context, parameters) {
  override fun doWork(): Result {
    val assistant = ProcessingAssistant(applicationContext)
    var pending = assistant.pollChat()
    pending = assistant.dispatchSkills() || pending
    val store = ProcessingStore(applicationContext)
    if (store.configuration()?.optJSONObject("knowledge") != null) {
      for (job in store.jobs().filter { it.optString("phase") == "complete" && !it.optBoolean("graphSynced") }) {
        try { assistant.syncKnowledge(job.getString("id"), null, null) }
        catch (_: Exception) { pending = true }
      }
    }
    if (pending) enqueue(applicationContext, 15, ExistingWorkPolicy.APPEND_OR_REPLACE)
    return Result.success()
  }
  companion object {
    const val ASK_EXTRA = "sarvathra.ask.answer"
    fun enqueue(context: Context, delay: Long = 0, policy: ExistingWorkPolicy = ExistingWorkPolicy.KEEP) {
      WorkManager.getInstance(context).enqueueUniqueWork("sarvathra-assistant", policy, OneTimeWorkRequestBuilder<AssistantWorker>()
        .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
        .setInitialDelay(delay, TimeUnit.SECONDS).build())
    }
    fun notifyAnswer(context: Context) {
      val manager = NotificationManagerCompat.from(context)
      if (!manager.areNotificationsEnabled()) return
      val channel = "ask-answers"
      if (Build.VERSION.SDK_INT >= 26) context.getSystemService(NotificationManager::class.java)
        .createNotificationChannel(NotificationChannel(channel, "Ask answers", NotificationManager.IMPORTANCE_DEFAULT))
      val intent = requireNotNull(context.packageManager.getLaunchIntentForPackage(context.packageName))
        .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP).putExtra(ASK_EXTRA, true)
      val pending = PendingIntent.getActivity(context, 7330, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
      manager.notify(7330, NotificationCompat.Builder(context, channel).setSmallIcon(R.drawable.ic_recorder_import)
        .setContentTitle("Your answer is ready").setContentText("Open Ask to read it.").setContentIntent(pending)
        .setAutoCancel(true).setVisibility(NotificationCompat.VISIBILITY_PRIVATE).build())
    }
  }
}
