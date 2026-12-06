package dev.sarvathra.recorder

import java.security.KeyFactory
import java.security.interfaces.RSAPrivateCrtKey
import java.security.interfaces.RSAPublicKey
import java.security.spec.PKCS8EncodedKeySpec
import java.security.spec.X509EncodedKeySpec
import org.bouncycastle.util.encoders.Base64
import javax.crypto.Cipher
import org.bouncycastle.asn1.pkcs.PrivateKeyInfo
import org.bouncycastle.asn1.pkcs.PKCSObjectIdentifiers
import org.bouncycastle.asn1.x509.AlgorithmIdentifier
import org.bouncycastle.asn1.x509.SubjectPublicKeyInfo
import org.bouncycastle.asn1.DERNull
import org.bouncycastle.crypto.modes.ChaCha20Poly1305
import org.bouncycastle.crypto.params.AEADParameters
import org.bouncycastle.crypto.params.KeyParameter

internal fun ByteArray.u8(i: Int) = this[i].toInt() and 255
internal fun ByteArray.u16(i: Int) = u8(i) or (u8(i + 1) shl 8)
internal fun ByteArray.u32(i: Int): Long = (0..3).fold(0L) { a, n -> a or (u8(i + n).toLong() shl (8 * n)) }
internal fun le32(n: Long) = ByteArray(4) { (n shr (it * 8)).toByte() }
internal fun protocolCheck(ok: Boolean, message: String = "The recorder returned an invalid protocol packet.") {
  if (!ok) throw IllegalArgumentException(message)
}
internal data class RecorderAdvertisement(val serial: String, val version: Int) {
  val name get() = if (serial.startsWith("882")) "Plaud NotePin S" else "Plaud Note Pro"
  companion object {
    // Android strips the two-byte manufacturer ID from this payload.
    fun parse(b: ByteArray): RecorderAdvertisement? {
      if (b.size < 5) return null
      // Note Pro prefixes a 16-bit project; NotePin S starts with the version length.
      val project = if (b.u8(0) == 2) b.u16(1) else null
      if (project != null && project !in listOf(881, 883)) return null
      val versionOffset = if (project == null) 0 else 3
      val length = b.u8(versionOffset)
      val serialLengthOffset = versionOffset + 1 + length
      if (length !in 2..5 || b.u8(versionOffset + 1) !in 65..90 || b.size <= serialLengthOffset || b.u8(serialLengthOffset) != 8) return null
      val start = serialLengthOffset + 1
      if (b.size < start + 11) return null
      val serial = b.copyOfRange(start, start + 8).joinToString("") { "%02X".format(it.toInt() and 255) }
      if (project != null && !serial.startsWith(project.toString())) return null
      if (project == null && !serial.startsWith("882")) return null
      return RecorderAdvertisement(serial, b.u16(start + 9))
    }
  }
}
internal data class RecorderKeys(val serial: String, val userID: String, val signature: ByteArray,
                                val publicPEM: String, val privateKey: RSAPrivateCrtKey) {
  init {
    protocolCheck(serial.matches(Regex("(?:881|882|883)[0-9A-F]{13}")), "Invalid recorder serial.")
    protocolCheck(userID.isNotEmpty() && userID.length <= 32 && userID.all { it.code in 33..126 }, "Invalid recorder account identifier.")
    protocolCheck(signature.size == 256, "Invalid recorder signature.")
    val pub = readRSA(publicPEM, false) as RSAPublicKey
    protocolCheck(pub.modulus == privateKey.modulus && pub.publicExponent == privateKey.publicExponent && pub.modulus.bitLength() == 2048, "Recorder keys do not match.")
  }
  val bindToken get() = userID.padEnd(32, '0').toByteArray(Charsets.US_ASCII)
}
internal fun readRSA(pem: String, private: Boolean): java.security.Key {
  protocolCheck(pem.length <= if (private) 8192 else 4096, "Invalid RSA key.")
  val text = pem.trim()
  val label = (if (private) listOf("PRIVATE KEY", "RSA PRIVATE KEY") else listOf("PUBLIC KEY", "RSA PUBLIC KEY"))
    .firstOrNull { text.startsWith("-----BEGIN $it-----") && text.endsWith("-----END $it-----") }
    ?: throw IllegalArgumentException("An unencrypted RSA PEM key is required.")
  val body = text.removePrefix("-----BEGIN $label-----").removeSuffix("-----END $label-----").filterNot { it.isWhitespace() }
  var der = Base64.decode(body)
  val algorithm = AlgorithmIdentifier(PKCSObjectIdentifiers.rsaEncryption, DERNull.INSTANCE)
  if (label == "RSA PRIVATE KEY") der = PrivateKeyInfo(algorithm, org.bouncycastle.asn1.pkcs.RSAPrivateKey.getInstance(der)).encoded
  if (label == "RSA PUBLIC KEY") der = SubjectPublicKeyInfo(algorithm, org.bouncycastle.asn1.pkcs.RSAPublicKey.getInstance(der)).encoded
  val factory = KeyFactory.getInstance("RSA")
  return if (private) factory.generatePrivate(PKCS8EncodedKeySpec(der)) else factory.generatePublic(X509EncodedKeySpec(der))
}
internal fun rsaOpen(data: ByteArray, key: java.security.PrivateKey): ByteArray = Cipher.getInstance("RSA/ECB/PKCS1Padding").run {
  init(Cipher.DECRYPT_MODE, key); doFinal(data)
}
internal fun fragments(command: Int, payload: ByteArray): List<ByteArray> {
  protocolCheck(payload.isNotEmpty() && payload.size <= 4096)
  val count = (payload.size + 99) / 100
  return (0 until count).map { i -> byteArrayOf(command.toByte(), (command shr 8).toByte(), count.toByte(), i.toByte()) + payload.copyOfRange(i * 100, minOf((i + 1) * 100, payload.size)) }
}
internal class SessionAssembler {
  private var total: Int? = null
  private val parts = mutableMapOf<Int, ByteArray>()
  private var completed = false
  fun append(b: ByteArray): ByteArray? {
    protocolCheck(b.size > 4 && b.u16(0) == 0xFE12 && b.u8(2) in 1..41 && b.u8(3) < b.u8(2))
    val count = b.u8(2); val index = b.u8(3); val part = b.copyOfRange(4, b.size)
    protocolCheck((total == null || total == count) && part.size <= 512)
    protocolCheck(parts[index]?.contentEquals(part) != false, "Conflicting session fragments.")
    if (completed) return null
    protocolCheck(parts.values.sumOf { it.size } - (parts[index]?.size ?: 0) + part.size <= 4096)
    total = count; parts[index] = part
    if (parts.size != count) return null
    completed = true
    return (0 until count).fold(byteArrayOf()) { a, i -> a + parts.getValue(i) }
  }
}
internal class RecorderSession(envelope: ByteArray) {
  private val key: ByteArray
  private val nonce: ByteArray
  private val aad: ByteArray
  private var sent = 1L
  private var received = 0L
  init {
    protocolCheck(envelope.size == 80, "Invalid encrypted recorder session.")
    key = envelope.copyOfRange(0, 32); nonce = envelope.copyOfRange(32, 44); aad = envelope.copyOfRange(44, 56)
    protocolCheck(crypt(false, envelope.copyOfRange(56, 80)).contentEquals("PLAUD.AI".toByteArray()), "Recorder session could not be verified.")
  }
  // Fixed nonce is required by this firmware protocol. Never reuse this design for new transports.
  private fun crypt(encrypt: Boolean, input: ByteArray): ByteArray {
    val cipher = ChaCha20Poly1305()
    cipher.init(encrypt, AEADParameters(KeyParameter(key), 128, nonce, aad))
    val output = ByteArray(cipher.getOutputSize(input.size))
    val n = cipher.processBytes(input, 0, input.size, output, 0)
    val end = cipher.doFinal(output, n)
    return output.copyOf(n + end)
  }
  fun encrypt(packet: ByteArray): ByteArray {
    protocolCheck(sent < 0xFFFFFFFFL && packet.isNotEmpty() && packet.size <= 2048)
    return crypt(true, le32(++sent) + packet)
  }
  fun decrypt(packet: ByteArray): ByteArray {
    protocolCheck(packet.size in 16..4096)
    val plain = crypt(false, packet)
    protocolCheck(plain.size >= 5)
    val sequence = plain.u32(0)
    protocolCheck(sequence > received, "Repeated or out-of-order encrypted packet. Reconnect to retry.")
    received = sequence
    return plain.copyOfRange(4, plain.size)
  }
}
internal class RecorderAuthentication(private val keys: RecorderKeys, serial: String) {
  var stage = "Waiting for recorder session"; private set
  private var sentPublic = false
  private val assembler = SessionAssembler()
  private var session: RecorderSession? = null
  val authenticated get() = stage == "Authenticated"
  init { protocolCheck(keys.serial == serial, "These credentials belong to a different recorder.") }
  fun start() = fragments(0xFE10, keys.signature)
  private fun handshake(second: Boolean) = session!!.encrypt(byteArrayOf(1, 1, 0, 2, 0, if (second) 1 else 0) + keys.bindToken)
  fun receive(b: ByteArray): List<ByteArray> {
    if (session == null) {
      protocolCheck(b.size >= 2)
      if (b.u16(0) == 0xFE11) {
        protocolCheck(!sentPublic); sentPublic = true
        return fragments(0xFE12, keys.publicPEM.toByteArray())
      }
      val cipher = assembler.append(b) ?: return emptyList()
      protocolCheck(cipher.size == 256)
      session = RecorderSession(rsaOpen(cipher, keys.privateKey))
      stage = "Checking recorder ownership"
      return listOf(handshake(false))
    }
    val plain = session!!.decrypt(b)
    protocolCheck(plain.size >= 3 && plain.u8(0) == 1)
    when (plain.u16(1)) {
      2 -> {
        protocolCheck(stage == "Checking recorder ownership" && plain.size >= 59)
        val serial = plain.copyOfRange(3, 59).takeWhile { it != 0.toByte() }.toByteArray().toString(Charsets.UTF_8).uppercase()
        protocolCheck(serial == keys.serial, "Recorder identity does not match the access file.")
        stage = "Confirming recorder ownership"
        return listOf(handshake(true))
      }
      1 -> {
        protocolCheck(plain.size >= 4)
        protocolCheck(plain.u8(3) == 0, "Recorder refused ownership verification (status ${plain.u8(3)}).")
        protocolCheck(plain.size >= 6 && plain.u16(4) == 20)
        stage = "Authenticated"
      }
    }
    return emptyList()
  }
  fun encrypt(packet: ByteArray): ByteArray { check(authenticated); return session!!.encrypt(packet) }
  fun decrypt(packet: ByteArray): ByteArray { check(authenticated); return session!!.decrypt(packet) }
}
