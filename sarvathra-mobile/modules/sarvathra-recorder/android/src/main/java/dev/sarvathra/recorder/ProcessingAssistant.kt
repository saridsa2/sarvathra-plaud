package dev.sarvathra.recorder

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

/** Matches the iPhone's authenticated Ask/skills service. Audio uses the separate local pipeline. */
internal class ProcessingAssistant(private val context: Context) {
  private val store = ProcessingStore(context)
  private fun transport(): ProcessingTransport {
    val token = store.configuration()?.optString("clientToken")?.takeIf { it.length >= 32 }
      ?: error("Import a setup file with Ask and skills access.")
    return ProcessingTransport(JSONObject().put("origin", ASSISTANT_ORIGIN).put("token", token))
  }
  private fun send(path: String, method: String = "GET", body: JSONObject? = null) =
    JSONObject(transport().request(path, method, body = body?.toString()?.toByteArray()).second)
  fun workflow(path: String, method: String, body: String): String {
    require(method in setOf("GET", "POST") && body.toByteArray().size <= 65536)
    require(path.matches(Regex("^/v1/(categories|skills(/runs(/[0-9a-f-]+(/(retry|cancel))?)?|/[0-9a-f-]+/(archive|restore))?|integrations(/[a-z][a-z0-9-]{0,50}/(connect|disconnect|pages|resources))?)(\\?[^#]*)?$"))) { "Unsupported service request." }
    return transport().request(path, method, body = if (method == "POST") (body.ifEmpty { "{}" }).toByteArray() else null).second
  }
  private fun chat() = store.document("chat") ?: JSONObject().put("turns", JSONArray())
  fun snapshot(): Map<String, Any?> = synchronized(chatLock) {
    val value = chat(); val pending = value.optJSONObject("pending"); val error = pending?.optString("error")?.takeIf { it.isNotEmpty() }
    mapOf("turns" to jsonValue(value.getJSONArray("turns")), "pendingQuestion" to if (error == null) pending?.optString("question") else null,
      "failedQuestion" to if (error != null) pending?.optString("question") else null, "accepted" to (pending?.optBoolean("accepted") ?: false),
      "error" to error, "offline" to (pending?.optBoolean("offline") ?: false))
  }
  fun history(): Any? = synchronized(chatLock) { jsonValue(chat().getJSONArray("turns")) }
  fun startNewChat(): Map<String, Any?> = synchronized(chatLock) {
    val pending = chat().optJSONObject("pending")
    require(pending == null || !pending.optString("error").isNullOrEmpty()) { "Wait for the current answer." }
    store.startNewChat()
    snapshot()
  }
  fun begin(question: String, selectionJSON: String): Map<String, Any?> = synchronized(chatLock) {
    val question = question.trim()
    require(question.isNotEmpty() && question.length <= 2000 && selectionJSON.toByteArray().size <= 65536) { "Enter a shorter question." }
    transport() // Check configuration before accepting locally.
    val value = chat(); val previous = value.optJSONObject("pending")
    require(previous == null || previous.has("error")) { "Wait for the current answer." }
    val selection = JSONObject(selectionJSON); val passages = selection.getJSONArray("passages")
    require(passages.length() in 1..120 && selection.getInt("totalRecords") > 0) { "Transcribe a recording before asking a question." }
    val seen = mutableSetOf<String>(); val segments = JSONArray(); var bytes = question.toByteArray().size
    for (i in 0 until passages.length()) {
      val p = passages.getJSONObject(i); val id = p.getString("recordingID"); val index = p.getInt("segmentID"); val title = p.getString("title")
      val job = store.job(id) ?: error("This recording is no longer available.")
      require(job.getString("phase") == "complete" && index in 0 until job.getJSONArray("segments").length() && title.isNotBlank() && title.length <= 80 && seen.add("$id:$index")) { "Recording context changed. Try again." }
      val segment = job.getJSONArray("segments").getJSONObject(index)
      segments.put(JSONObject().put("id", i).put("start", segment.getDouble("start")).put("text", segment.getString("text")).put("recording_id", id).put("title", title))
      bytes += segment.getString("text").toByteArray().size + title.toByteArray().size
    }
    require(bytes <= 12000) { "Try a shorter question." }
    val turns = value.getJSONArray("turns"); val selectedHistory = mutableListOf<JSONObject>()
    for (i in maxOf(0, turns.length() - 4) until turns.length()) selectedHistory.add(turns.getJSONObject(i))
    while (selectedHistory.isNotEmpty() && bytes + selectedHistory.sumOf { it.getString("question").toByteArray().size + it.getString("answer").toByteArray().size } > 12000) selectedHistory.removeAt(0)
    val history = JSONArray()
    selectedHistory.forEach { history.put(JSONObject().put("role", "user").put("content", it.getString("question"))); history.put(JSONObject().put("role", "assistant").put("content", it.getString("answer"))) }
    val requestID = UUID.randomUUID().toString()
    val payload = JSONObject().put("request_id", requestID).put("question", question).put("segments", segments)
      .put("excerpts", selection.getBoolean("excerpts")).put("total_recordings", selection.getInt("totalRecords")).put("history", history)
    require(payload.toString().toByteArray().size <= 65536)
    value.put("pending", JSONObject().put("requestID", requestID).put("question", question).put("payload", payload).put("selection", selection).put("accepted", false))
    store.saveDocument("chat", value)
    AssistantWorker.enqueue(context)
    snapshot()
  }
  /** Called by a durable worker, never by a UI lifecycle callback. */
  fun pollChat(): Boolean = synchronized(chatLock) {
    val value = chat(); val pending = value.optJSONObject("pending") ?: return@synchronized false
    if (pending.has("error")) return@synchronized false
    try {
      val id = pending.getString("requestID")
      val remote = if (pending.optBoolean("accepted")) send("/v1/ask/jobs/$id") else send("/v1/ask/jobs", "POST", pending.getJSONObject("payload"))
      require(remote.getString("request_id") == id) { "The answer could not be verified." }
      pending.put("accepted", true).put("offline", false)
      if (remote.getString("phase") == "failed") pending.put("error", "Could not answer this question. Try again.")
      else if (remote.getString("phase") == "complete") {
        val answer = remote.getJSONObject("result")
        val turn = validateChatAnswer(pending, answer)
        val turns = value.getJSONArray("turns")
        if ((0 until turns.length()).none { turns.getJSONObject(it).getString("id") == id }) turns.put(turn)
        value.remove("pending"); store.saveDocument("chat", value)
        AssistantWorker.notifyAnswer(context)
        return@synchronized false
      }
    } catch (e: Exception) {
      if (e is ProcessingHTTPError && e.status in setOf(400,401,403,404) || e is IllegalArgumentException || e is org.json.JSONException)
        pending.put("error", if (e is ProcessingHTTPError && e.status == 404) "This question expired. Please ask again." else "Could not verify the answer. Check access and retry.")
      else pending.put("offline", true)
    }
    store.saveDocument("chat", value)
    !pending.has("error")
  }
  fun syncKnowledge(id: String, title: String?, tags: List<String>?) {
    val graph = store.configuration()?.optJSONObject("knowledge") ?: return
    val job = store.job(id) ?: return
    if (job.optString("phase") != "complete") return
    val metadata = job.getJSONObject("metadata")
    val chosenTitle = title ?: metadata.getJSONArray("titles").optString(0, "Recording")
    val chosenTags = tags?.let { JSONArray(it) } ?: metadata.getJSONArray("tags")
    if (job.optBoolean("graphSynced") && chosenTitle == job.optString("graphTitle") && chosenTags.toString() == job.optJSONArray("graphTags")?.toString()) return
    val payload = JSONObject().put("id", job.getString("sessionID")).put("title", chosenTitle).put("tags", chosenTags)
      .put("summary", metadata.getString("summary")).put("segments", job.getJSONArray("segments"))
      .put("entities", JSONArray()).put("decisions", JSONArray()).put("source", "sarvathra://recordings/$id").put("transcription_model", "whisper-large-v3")
    try {
      ProcessingTransport(graph).request("/v1/knowledge/recordings", "POST", body = payload.toString().toByteArray())
      store.update(id) { it.put("graphSynced", true).put("graphTitle", chosenTitle).put("graphTags", chosenTags).put("graphMessage", "") }
    } catch (e: Exception) { store.update(id) { it.put("graphSynced", false).put("graphMessage", "Waiting to sync") }; throw e }
  }
  fun dispatchSkills(): Boolean {
    if (store.configuration()?.optString("clientToken").isNullOrEmpty()) return false
    var pending = false
    for (job in store.jobs().filter { it.optString("phase") == "complete" && it.optString("skillDispatchStatus") !in setOf("submitted", "no_speech") }) {
      val id = job.getString("id")
      val event = job.optJSONObject("pendingSkillEvent") ?: skillCompletion(job, deviceID())
      if (event == null) { store.update(id) { it.put("skillDispatchStatus", "no_speech") }; continue }
      store.update(id) { it.put("pendingSkillEvent", event).put("skillDispatchStatus", "pending") }
      try {
        check(send("/v1/skills/completions", "POST", event).optBoolean("accepted"))
        store.update(id) { it.remove("pendingSkillEvent"); it.remove("skillDispatchError"); it.put("skillDispatchStatus", "submitted") }
      } catch (e: Exception) { pending = true; store.update(id) { it.put("skillDispatchError", "Skills are waiting to send.") } }
    }
    return pending
  }
  private fun deviceID(): String = synchronized(chatLock) {
    (store.document("device") ?: JSONObject().put("id", UUID.randomUUID().toString()).also { store.saveDocument("device", it) }).getString("id")
  }
  companion object { private val chatLock = Any() }
}

internal fun validateChatAnswer(pending: JSONObject, answer: JSONObject): JSONObject {
  require(answer.getString("request_id") == pending.getString("requestID") && answer.getString("answer").length in 1..4000)
  val sources = answer.getJSONArray("sources"); require(sources.length() <= 6)
  val originals = pending.getJSONObject("payload").getJSONArray("segments")
  val passages = pending.getJSONObject("selection").getJSONArray("passages")
  val mapped = JSONArray()
  for (i in 0 until sources.length()) {
    val source = JSONObject(sources.getJSONObject(i).toString()); val index = source.getInt("segment_id")
    require(index in 0 until originals.length())
    val original = originals.getJSONObject(index)
    require(source.getDouble("start") == original.getDouble("start") && source.getString("recording_id") == original.getString("recording_id") && source.getString("title") == original.getString("title") && source.getString("quote").isNotEmpty() && original.getString("text").contains(source.getString("quote")))
    source.put("segment_id", passages.getJSONObject(index).getInt("segmentID")); mapped.put(source)
  }
  return JSONObject().put("id", pending.getString("requestID")).put("question", pending.getString("question"))
    .put("answer", if (mapped.length() == 0) "I couldn’t find that in your recordings." else answer.getString("answer")).put("sources", mapped)
}

internal fun skillCompletion(job: JSONObject, deviceID: String): JSONObject? {
  val source = job.getJSONArray("segments")
  val valid = (0 until source.length()).filter { source.getJSONObject(it).getString("text").isNotBlank() }
  if (valid.isEmpty()) return null
  val title = job.getJSONObject("metadata").getJSONArray("titles").optString(0, "Recording").take(80).ifBlank { "Recording" }
  val titleBytes = title.toByteArray().size
  val complete = valid.size <= 120 && valid.sumOf { source.getJSONObject(it).getString("text").toByteArray().size + titleBytes } <= 8000
  val count = if (complete) valid.size else minOf(40, valid.size, maxOf(1, 8000 / (titleBytes + 32)))
  val segments = JSONArray()
  for (n in 0 until count) {
    val index = valid[if (complete || count == 1) n else n * (valid.size - 1) / (count - 1)]
    val part = source.getJSONObject(index); val text = part.getString("text")
    var chosen = text
    if (!complete) {
      val budget = maxOf(1, 8000 / count - titleBytes); val prefix = StringBuilder()
      for (code in text.codePoints().toArray()) { val next = String(Character.toChars(code)); if ((prefix.toString() + next).toByteArray().size > budget) break; prefix.append(next) }
      chosen = prefix.toString()
    }
    if (chosen.isNotBlank()) segments.put(JSONObject().put("id", index).put("start", part.getDouble("start")).put("text", chosen).put("recording_id", job.getString("id")).put("title", title))
  }
  return JSONObject().put("eventID", job.getString("sessionID")).put("deviceID", deviceID)
    .put("input", JSONObject().put("recordingID", job.getString("id")).put("title", title).put("duration", job.getDouble("duration")).put("segments", segments).put("excerpts", !complete))
}
