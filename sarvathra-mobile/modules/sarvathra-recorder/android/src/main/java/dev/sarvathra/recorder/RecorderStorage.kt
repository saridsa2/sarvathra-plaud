package dev.sarvathra.recorder

import android.content.Context
import android.net.Uri
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.AtomicFile
import org.json.JSONObject
import java.io.File
import java.security.KeyStore
import java.security.interfaces.RSAPrivateCrtKey
import org.bouncycastle.util.encoders.Base64
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** Connection preference only. Credentials remain separately encrypted in Android Keystore. */
internal class RecorderConnectionStore(context: Context) {
  private val file = AtomicFile(File(context.noBackupFilesDir, "recorder-connection.json"))
  fun load(): RecorderRestorePolicy {
    val value = try { JSONObject(file.readFully().toString(Charsets.UTF_8)) } catch (_: Exception) { JSONObject() }
    val serial = value.optString("serial").takeIf { it.matches(Regex("(?:881|882|883)[0-9A-F]{13}")) }
    return RecorderRestorePolicy(serial, value.optBoolean("enabled", true))
  }
  fun save(policy: RecorderRestorePolicy) {
    val value = JSONObject().put("serial", policy.preferredSerial ?: JSONObject.NULL).put("enabled", policy.enabled)
    val output = file.startWrite()
    try { output.write(value.toString().toByteArray()); file.finishWrite(output) }
    catch (e: Exception) { file.failWrite(output); throw e }
  }
}

internal class RecorderCredentialStore(private val context: Context) {
  private val legacyFile get() = File(context.noBackupFilesDir, "recorder-access.enc")
  private val directory get() = File(context.noBackupFilesDir, "RecorderAccess").apply { mkdirs() }
  private fun file(serial: String): File {
    protocolCheck(serial.matches(Regex("(?:881|882|883)[0-9A-F]{13}")), "Invalid recorder serial.")
    return File(directory, "$serial.enc")
  }
  private val alias = "sarvathra.recorder.access.v1"
  private fun key(create: Boolean): SecretKey {
    val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    (store.getKey(alias, null) as? SecretKey)?.let { return it }
    check(create) { "Recorder access is unavailable. Import the access file again." }
    return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore").run {
      init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
        .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
        .setRandomizedEncryptionRequired(true).build())
      generateKey()
    }
  }
  fun decode(data: ByteArray): RecorderKeys {
    protocolCheck(data.size <= 16384, "Recorder access file is too large.")
    val value = JSONObject(data.toString(Charsets.UTF_8))
    protocolCheck(value.getInt("version") == 1, "Use a version-1 recorder access file.")
    return RecorderKeys(value.getString("serial"), value.getString("userID"), Base64.decode(value.getString("signature")),
      value.getString("publicKeyPEM"), readRSA(value.getString("privateKeyPEM"), true) as RSAPrivateCrtKey)
  }
  private fun read(file: File): RecorderKeys? {
    if (!file.exists()) return null
    val data = AtomicFile(file).readFully()
    protocolCheck(data.size in 29..17000, "Saved recorder access is damaged.")
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.DECRYPT_MODE, key(false), GCMParameterSpec(128, data.copyOfRange(0, 12)))
    return decode(cipher.doFinal(data.copyOfRange(12, data.size)))
  }
  fun load(serial: String): RecorderKeys? {
    val current = read(file(serial))
    if (current != null) { check(current.serial == serial); return current }
    return read(legacyFile)?.takeIf { it.serial == serial }
  }
  fun serials(): Set<String> {
    val values = mutableSetOf<String>()
    read(legacyFile)?.let { values.add(it.serial) }
    directory.listFiles()?.filter { it.extension == "enc" }?.forEach { f -> read(f)?.let { values.add(it.serial) } }
    return values
  }
  fun import(uri: String): RecorderKeys {
    val parsed = Uri.parse(uri)
    protocolCheck(parsed.scheme in listOf("file", "content"), "Select a local recorder access file.")
    val data = context.contentResolver.openInputStream(parsed)?.use { input ->
      val out = java.io.ByteArrayOutputStream(); val buffer = ByteArray(4096)
      while (true) { val n = input.read(buffer); if (n < 0) break; protocolCheck(out.size() + n <= 16384, "Recorder access file is too large."); out.write(buffer, 0, n) }
      out.toByteArray()
    } ?: throw IllegalArgumentException("Could not open recorder access file.")
    val keys = decode(data)
    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
    cipher.init(Cipher.ENCRYPT_MODE, key(true))
    val encrypted = cipher.iv + cipher.doFinal(data)
    val atomic = AtomicFile(file(keys.serial)); val output = atomic.startWrite()
    try { output.write(encrypted); atomic.finishWrite(output) } catch (e: Exception) { atomic.failWrite(output); throw e }
    check(load(keys.serial)?.serial == keys.serial) { "Recorder access could not be saved." }
    return keys
  }
}
