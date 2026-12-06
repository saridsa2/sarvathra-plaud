package dev.sarvathra.recorder

import org.junit.Assert.*
import org.junit.Test
import java.io.File
import java.security.KeyPairGenerator
import java.security.interfaces.RSAPrivateCrtKey
import java.util.Base64
import javax.crypto.Cipher
import org.bouncycastle.crypto.modes.ChaCha20Poly1305
import org.bouncycastle.crypto.params.AEADParameters
import org.bouncycastle.crypto.params.KeyParameter

class RecorderProtocolTest {
  private fun hex(s: String) = s.chunked(2).map { it.toInt(16).toByte() }.toByteArray()
  private fun rejects(block: () -> Unit) { try { block(); fail("Expected invalid input to be rejected") } catch (_: IllegalArgumentException) {} }
  @Test fun parsesActualNoteProAdvertisementAndRejectsTruncation() {
    val b = hex("0271030456010801088810B30000000001441400040101")
    assertEquals(RecorderAdvertisement("8810B30000000001",20), RecorderAdvertisement.parse(b))
    for (length in 0..18) assertNull(RecorderAdvertisement.parse(b.copyOf(length)))
    assertNull(RecorderAdvertisement.parse(b.copyOf().apply { this[1] = 0 }))
  }
  @Test fun sessionFragmentsHandleOrderingAndRejectConflictingDuplicates() {
    val payload = ByteArray(256) { it.toByte() }; val parts = fragments(0xFE12, payload); val a = SessionAssembler()
    assertNull(a.append(parts[2])); assertNull(a.append(parts[0])); assertNull(a.append(parts[0])); assertArrayEquals(payload,a.append(parts[1])); assertNull(a.append(parts[1]))
    val b = SessionAssembler(); b.append(parts[0]); rejects { b.append(parts[0].copyOf().apply { this[5] = 42 }) }
    rejects { SessionAssembler().append(byteArrayOf(18,-2,0,0,1)) }
  }
  @Test fun parsesNotePinSCompactAdvertisementWithoutProjectPrefix() {
    val b = hex("0456070201088820B502715641534414000452E407D20101")
    val ad = RecorderAdvertisement.parse(b)
    assertEquals(RecorderAdvertisement("8820B50271564153", 20), ad)
    assertEquals("Plaud NotePin S", ad!!.name)
    for (length in 0..16) assertNull(RecorderAdvertisement.parse(b.copyOf(length)))
    assertNull(RecorderAdvertisement.parse(b.copyOf().apply { this[6] = 0 }))
  }
  private val key = ByteArray(32) { it.toByte() }; private val nonce = ByteArray(12) { (it + 32).toByte() }; private val aad = ByteArray(12) { (it + 44).toByte() }
  private fun seal(input: ByteArray): ByteArray { val c = ChaCha20Poly1305(); c.init(true, AEADParameters(KeyParameter(key),128,nonce,aad)); val out = ByteArray(c.getOutputSize(input.size)); val n = c.processBytes(input,0,input.size,out,0); c.doFinal(out,n); return out }
  private fun envelope() = key + nonce + aad + seal("PLAUD.AI".toByteArray())
  @Test fun verifiesSessionRejectsReplaysAndCorruption() {
    val session = RecorderSession(envelope()); val packet = seal(le32(7)+byteArrayOf(1,26,0))
    assertArrayEquals(byteArrayOf(1,26,0), session.decrypt(packet)); rejects { session.decrypt(packet) }
    try { RecorderSession(envelope().apply { this[79] = (this[79].toInt() xor 1).toByte() }); fail() } catch (_: org.bouncycastle.crypto.InvalidCipherTextException) {}
  }
  @Test fun completesBothOwnershipHandshakeStages() {
    val pair = KeyPairGenerator.getInstance("RSA").apply { initialize(2048) }.generateKeyPair()
    val public = "-----BEGIN PUBLIC KEY-----\n${Base64.getEncoder().encodeToString(pair.public.encoded)}\n-----END PUBLIC KEY-----"
    val keys = RecorderKeys("8810000000000001","user",ByteArray(256),public,pair.private as RSAPrivateCrtKey)
    val auth = RecorderAuthentication(keys, keys.serial)
    assertEquals(3, auth.start().size)
    assertTrue(auth.receive(byteArrayOf(17,-2)).isNotEmpty())
    val cipher = Cipher.getInstance("RSA/ECB/PKCS1Padding").apply { init(Cipher.ENCRYPT_MODE,pair.public) }.doFinal(envelope())
    val responses = fragments(0xFE12,cipher).flatMap { auth.receive(it) }; assertEquals(1,responses.size)
    val challenge = byteArrayOf(1,2,0) + keys.serial.toByteArray().copyOf(56)
    assertEquals(1,auth.receive(seal(le32(1)+challenge)).size)
    auth.receive(seal(le32(2)+byteArrayOf(1,1,0,0,20,0))); assertTrue(auth.authenticated)
    assertArrayEquals(byteArrayOf(1,26,0),auth.decrypt(seal(le32(3)+byteArrayOf(1,26,0))))
    rejects { RecorderAuthentication(keys,"8810000000000002") }
  }
  @Test fun validatesListPagesAndDoesNotDuplicateThem() {
    val a = RecordingList(42); val entry = le32(100) + le32(1024) + byteArrayOf(0,0)
    val first = byteArrayOf(1,26,0)+le32(42)+byteArrayOf(2,0,0,0)+entry
    assertFalse(a.receive(first)); assertFalse(a.receive(first)); assertEquals(1,a.files.size)
    val second = byteArrayOf(1,26,0)+le32(42)+byteArrayOf(2,0,1,0)+le32(101)+entry.copyOfRange(4,10)
    assertTrue(a.receive(second)); assertEquals(2,a.files.size)
    rejects { RecordingList(42).receive(second) }
  }
  @Test fun transferRequiresOrderedExactBytesAndSuccessfulTail() {
    val f = RecorderFile(100,513,0,0); val a = RecordingDownload(f)
    a.receive(byteArrayOf(1,28,0)+le32(100)+byteArrayOf(0))
    for ((offset,size) in listOf(0 to 255,255 to 255,510 to 3)) assertEquals(size,a.receive(byteArrayOf(2)+le32(100)+le32(offset.toLong())+byteArrayOf(size.toByte())+ByteArray(size))!!.size)
    a.receive(byteArrayOf(2)+le32(100)+le32(0xFFFFFFFFL)+byteArrayOf(0,1)); assertTrue(a.complete)
    val b = RecordingDownload(f); b.receive(byteArrayOf(1,28,0)+le32(100)+byteArrayOf(0))
    rejects { b.receive(byteArrayOf(1,29,0)+le32(100)+byteArrayOf(-1,-1)) }
    rejects { b.receive(byteArrayOf(2)+le32(100)+le32(1)+byteArrayOf(1,42)) }
  }
  @Test fun decryptsIndependentAudioFixtureAndRejectsInvalidOgg() {
    val folder = File(requireNotNull(System.getenv("SARVATHRA_ANDROID_FIXTURES")))
    val key = readRSA(File(folder,"rsa.pem").readText(),true) as java.security.PrivateKey
    val audio = RecorderAudio.decrypt(File(folder,"multiplexed.plaud").readBytes(),key)
    assertEquals(1.0,audio.duration,0.00001)
    assertArrayEquals(File(folder,"reference.ogg").readBytes(),audio.playback)
    rejects { RecorderAudio.validate(audio.original.copyOf().apply { this[45] = (this[45].toInt() xor 1).toByte() }) }
    rejects { RecorderAudio.validate(File(folder,"metadata-gap.ogg").readBytes()) }
    rejects { RecorderAudio.validate(File(folder,"metadata-unfinished.ogg").readBytes()) }
  }
  @Test fun decryptsSegmentedOpusAndProducesIndependentlyDecodableOgg() {
    val folder = File(requireNotNull(System.getenv("SARVATHRA_ANDROID_FIXTURES")))
    val key = readRSA(File(folder,"rsa.pem").readText(),true) as java.security.PrivateKey
    val encrypted = File(folder,"segmented.plaud").readBytes()
    val audio = RecorderAudio.decrypt(encrypted, key)
    assertEquals(File(folder,"fixed.rawopus").length() / 80 * 0.02, audio.duration, 0.00001)
    val ogg = File(folder,"wrapped.ogg").apply { writeBytes(audio.playback) }
    val decoder = ProcessBuilder("ffmpeg", "-v", "error", "-i", ogg.path, "-f", "null", "-").redirectErrorStream(true).start()
    val errors = decoder.inputStream.bufferedReader().readText()
    assertEquals(errors, 0, decoder.waitFor())
    val marked = RecorderAudio.decrypt(File(folder,"segmented-marked.plaud").readBytes(),key)
    assertArrayEquals(audio.playback, marked.playback)
    val anomaly = File(folder,"segmented-key-anomaly.plaud").readBytes()
    assertArrayEquals(audio.playback, RecorderAudio.decrypt(anomaly, key).playback)
    rejects { RecorderAudio.decrypt(anomaly.copyOf().apply { this[479] = 1 }, key) }
    rejects { RecorderAudio.decrypt(encrypted.copyOf(encrypted.size - 1), key) }
    rejects { RecorderAudio.decrypt(encrypted.copyOf().apply { this[512] = (this[512].toInt() xor 4).toByte() }, key) }
    rejects { RecorderAudio.decrypt(encrypted.copyOf().apply { this[144] = 81 }, key) }
  }
}
