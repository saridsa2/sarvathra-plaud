package dev.sarvathra.recorder

import android.content.Context
import android.net.Uri
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.AtomicFile
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Keystore-protected provisioning; jobs and transcripts never enter Android backups. */
internal class ProcessingStore(private val context: Context) {
  private val root get() = File(context.noBackupFilesDir, "Processing").apply { mkdirs() }
  private val configFile get() = File(root, "configuration.enc")
  private fun key(create: Boolean): SecretKey {
    val alias = "sarvathra.processing.v1"
    val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    (store.getKey(alias, null) as? SecretKey)?.let { return it }
    check(create) { "Import your transcription setup again." }
    return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").run {
      init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build())
      generateKey()
    }
  }
  fun configuration(): JSONObject? = synchronized(lock) {
    if (!configFile.exists()) return@synchronized null
    val bytes = AtomicFile(configFile).readFully()
    check(bytes.size in 29..17000) { "Import your transcription setup again." }
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.DECRYPT_MODE, key(false), GCMParameterSpec(128, bytes.copyOfRange(0, 12)))
    cloudProcessingConfiguration(JSONObject(String(cipher.doFinal(bytes.copyOfRange(12, bytes.size)), Charsets.UTF_8)))
  }
  fun install(uri: String) {
    val parsed = Uri.parse(uri)
    require(parsed.scheme in listOf("content", "file")) { "Choose a local setup file." }
    val bytes = context.contentResolver.openInputStream(parsed)?.use { it.readBytesLimited(16384) }
      ?: error("Could not open setup file.")
    val value = cloudProcessingConfiguration(JSONObject(String(bytes, Charsets.UTF_8)))
    validateProcessingConfiguration(value)
    // Authenticate at Cloudflare; provisioning does not require the Mac to be awake.
    ProcessingTransport(value.getJSONObject("pipeline")).request("/v1/categories")
    synchronized(lock) {
      val cipher = Cipher.getInstance("AES/GCM/NoPadding")
      cipher.init(Cipher.ENCRYPT_MODE, key(true))
      atomic(configFile, cipher.iv + cipher.doFinal(value.toString().toByteArray(Charsets.UTF_8)))
    }
  }
  fun audio(id: String): File {
    validateID(id)
    return File(context.noBackupFilesDir, "RecorderAudio/$id").also { check(it.isFile) { "Recording audio is missing." } }
  }
  private fun jobFile(id: String): File { validateID(id); return File(root, "$id.json") }
  fun job(id: String): JSONObject? = synchronized(lock) {
    val file = jobFile(id)
    if (file.exists()) JSONObject(String(AtomicFile(file).readFully(), Charsets.UTF_8)) else null
  }
  fun jobs(): List<JSONObject> = synchronized(lock) {
    root.listFiles()?.filter { it.name.endsWith(".ogg.json") }?.map { JSONObject(String(AtomicFile(it).readFully(), Charsets.UTF_8)) } ?: emptyList()
  }
  fun update(id: String, change: (JSONObject) -> Unit): JSONObject = synchronized(lock) {
    val value = job(id) ?: JSONObject().put("id", id).put("sessionID", java.util.UUID.randomUUID().toString())
      .put("duration", 0).put("chunkCount", 0).put("chunks", JSONArray()).put("segments", JSONArray())
      .put("graphSynced", false).put("graphMessage", "")
    change(value)
    atomic(jobFile(id), value.toString().toByteArray())
    value
  }
  fun state(): Map<String, Any?> {
    val values = jobs()
    return mapOf("supported" to true, "configured" to (configuration() != null), "knowledgeConfigured" to (configuration()?.optJSONObject("knowledge") != null),
      "durable" to true, "activeID" to values.firstOrNull { it.optString("phase") in setOf("preparing", "uploading", "transcribing", "suggesting") }?.getString("id"),
      "jobs" to values.map { jsonValue(JSONObject(it.toString()).apply { remove("pendingSkillEvent"); remove("categories") }) })
  }
  // Switching one atomic pointer retains old chats and isolates both turns and pending jobs.
  private fun documentFile(name: String): File {
    if (name != "chat") return File(root, "$name.json")
    val pointer = File(root, "active-chat")
    if (!pointer.exists()) return File(root, "chat.json") // Existing installations.
    val session = String(AtomicFile(pointer).readFully(), Charsets.UTF_8)
    require(java.util.UUID.fromString(session).toString() == session) { "Could not read the active chat." }
    return File(File(root, "Chats").apply { mkdirs() }, "$session.json")
  }
  fun startNewChat() = synchronized(lock) {
    val session = java.util.UUID.randomUUID().toString()
    val folder = File(root, "Chats").apply { mkdirs() }
    atomic(File(folder, "$session.json"), JSONObject().put("turns", JSONArray()).toString().toByteArray())
    atomic(File(root, "active-chat"), session.toByteArray())
  }
  fun document(name: String): JSONObject? = synchronized(lock) {
    require(name in setOf("chat", "device"))
    val file = documentFile(name)
    if (file.exists()) JSONObject(String(AtomicFile(file).readFully(), Charsets.UTF_8)) else null
  }
  fun saveDocument(name: String, value: JSONObject) = synchronized(lock) {
    require(name in setOf("chat", "device"))
    atomic(documentFile(name), value.toString().toByteArray())
  }
  companion object {
    private val lock = Any()
    fun validateID(id: String) { require(id.matches(Regex("[0-9]+-[0-9a-fA-F-]+\\.ogg"))) { "Invalid recording." } }
    fun atomic(file: File, bytes: ByteArray) {
      val atomic = AtomicFile(file); val out = atomic.startWrite()
      try { out.write(bytes); atomic.finishWrite(out) } catch (e: Exception) { atomic.failWrite(out); throw e }
    }
  }
}
internal fun java.io.InputStream.readBytesLimited(limit: Int): ByteArray {
  val out = java.io.ByteArrayOutputStream(); val buffer = ByteArray(8192)
  while (true) { val n = read(buffer); if (n < 0) break; require(out.size() + n <= limit) { "Response exceeds the supported size." }; out.write(buffer, 0, n) }
  return out.toByteArray()
}
/** Migrate saved LAN provisioning without losing job IDs or asking for a new setup file. */
internal fun cloudProcessingConfiguration(value: JSONObject): JSONObject {
  require(value.getInt("version") == 1) { "Use a version-1 transcription setup file." }
  val token = value.optString("clientToken")
  require(token.length in 32..256) { "Import a setup file with Cloudflare access." }
  val connection = JSONObject().put("origin", ASSISTANT_ORIGIN).put("token", token)
  return JSONObject().put("version", 1).put("clientToken", token).put("pipeline", connection)
    .apply { if (value.optJSONObject("knowledge") != null) put("knowledge", JSONObject(connection.toString())) }
}
internal fun validateProcessingConfiguration(value: JSONObject) { cloudProcessingConfiguration(value) }
internal fun jsonValue(value: Any?): Any? = when (value) {
  null, JSONObject.NULL -> null
  is JSONObject -> value.keys().asSequence().associateWith { jsonValue(value.get(it)) }
  is JSONArray -> (0 until value.length()).map { jsonValue(value.get(it)) }
  else -> value
}
