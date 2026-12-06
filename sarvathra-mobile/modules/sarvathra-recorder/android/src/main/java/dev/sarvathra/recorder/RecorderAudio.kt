package dev.sarvathra.recorder

import java.io.ByteArrayOutputStream
import java.security.PrivateKey
import org.bouncycastle.crypto.engines.ChaCha7539Engine
import org.bouncycastle.crypto.params.KeyParameter
import org.bouncycastle.crypto.params.ParametersWithIV

internal object RecorderAudio {
  data class Audio(val original: ByteArray, val playback: ByteArray, val duration: Double)
  private data class Stream(var sequence: Long = 0, var continuation: Boolean = false, var ended: Boolean = false, var opus: Boolean = false)
  fun decrypt(file: ByteArray, key: PrivateKey): Audio {
    protocolCheck(file.size.toLong() in 513..MAX_RECORDING_SIZE)
    protocolCheck(file.copyOfRange(0, 8).contentEquals("PLAUD.AI".toByteArray()) && file.u16(8) == 1 && file.u16(10) == 512, "Unsupported recording format.")
    val segment = file.u32(144)
    protocolCheck(segment == 0L || segment == 80L, "Unsupported recording segment size: $segment.")
    val wrapped = file.copyOfRange(256, 512)
    val secret = try { rsaOpen(wrapped, key) } catch (error: java.security.GeneralSecurityException) {
      // E2eeKeyResolver.shouldUseKeyCipherTail: specific firmware anomaly only.
      protocolCheck(wrapped[0] == 0.toByte() && wrapped[1] == 2.toByte() && wrapped[223] == 0.toByte(), "Recording key could not be opened with saved recorder access.")
      wrapped.takeLast(32).toByteArray()
    }
    protocolCheck(secret.size >= 32)
    val cipher = ChaCha7539Engine()
    cipher.init(false, ParametersWithIV(KeyParameter(secret.takeLast(32).toByteArray()), file.copyOfRange(132, 144)))
    val audio = ByteArray(file.size - 512)
    if (segment == 0L) {
      cipher.seekTo(file.u32(128) * 64)
      cipher.processBytes(file, 512, audio.size, audio, 0)
    } else {
      // E2eeStreamCipher.segmentedRun resets ChaCha to counter zero per segment.
      for (offset in audio.indices step segment.toInt()) {
        cipher.reset()
        cipher.processBytes(file, 512 + offset, minOf(segment.toInt(), audio.size - offset), audio, offset)
      }
    }
    if (file.u16(48) == 5) {
      protocolCheck(file.u16(50) == 1, "This raw Opus channel layout is not supported yet.")
      return validate(wrapRawOpus(audio))
    }
    return validate(audio)
  }
  private fun wrapRawOpus(raw: ByteArray): ByteArray {
    protocolCheck(raw.isNotEmpty() && raw.size % 80 == 0, "Raw Opus recording has an incomplete frame.")
    val out = ByteArrayOutputStream()
    var sequence = 0
    fun page(packets: List<ByteArray>, flags: Int, granule: Long) {
      val body = packets.fold(ByteArrayOutputStream()) { stream, packet -> stream.apply { write(packet) } }.toByteArray()
      val header = ByteArray(27 + packets.size)
      "OggS".toByteArray().copyInto(header); header[5] = flags.toByte()
      repeat(8) { header[6 + it] = (granule shr (8 * it)).toByte() }
      le32(1).copyInto(header, 14); le32(sequence++.toLong()).copyInto(header, 18)
      header[26] = packets.size.toByte()
      packets.forEachIndexed { i, packet -> protocolCheck(packet.size < 255); header[27 + i] = packet.size.toByte() }
      val page = header + body; le32(crc(page)).copyInto(page, 22); out.write(page)
    }
    // Fixed 20 ms mono packets at 16 kHz (SDK sci / OpusFrameScanner).
    page(listOf("OpusHead".toByteArray() + byteArrayOf(1, 1, 0, 0) + le32(16000) + byteArrayOf(0, 0, 0)), 2, 0)
    page(listOf("OpusTags".toByteArray() + le32(0) + le32(0)), 0, 0)
    var consumed = 0L
    val packets = ArrayList<ByteArray>(50)
    for (offset in raw.indices step 80) {
      val packet = raw.copyOfRange(offset, offset + 80)
      protocolCheck(packet.u8(0) in listOf(0xB8, 0xB9), "Raw Opus frame validation failed at frame ${offset / 80}.")
      // B9 marks a hardware bookmark, not an Opus two-frame packet.
      packet[0] = 0xB8.toByte()
      protocolCheck(frames(packet) == 960L)
      packets.add(packet); consumed += 960
      if (packets.size == 50 || offset + 80 == raw.size) {
        page(packets, if (offset + 80 == raw.size) 4 else 0, consumed); packets.clear()
      }
    }
    return out.toByteArray()
  }
  fun crc(b: ByteArray): Long {
    var crc = 0
    b.forEachIndexed { i, value ->
      crc = crc xor ((if (i in 22..25) 0 else value.toInt() and 255) shl 24)
      repeat(8) { crc = (crc shl 1) xor (if (crc < 0) 0x04C11DB7 else 0) }
    }
    return crc.toLong() and 0xFFFFFFFFL
  }
  private fun frames(p: ByteArray): Long {
    protocolCheck(p.isNotEmpty())
    val toc = p.u8(0)
    val perFrame = if (toc and 128 != 0) 120 shl ((toc shr 3) and 3)
      else if (toc and 96 == 96) { if (toc and 8 != 0) 960 else 480 }
      else { val mode = (toc shr 3) and 3; if (mode == 3) 2880 else 480 shl mode }
    val count = when (toc and 3) { 0 -> 1; 1, 2 -> 2; else -> { protocolCheck(p.size >= 2); p.u8(1) and 63 } }
    protocolCheck(count > 0 && count * perFrame <= 5760)
    return (count * perFrame).toLong()
  }
  fun validate(b: ByteArray): Audio {
    var offset = 0; var nonBOS = false; val streams = mutableMapOf<Long, Stream>()
    var opusID: Long? = null; var preSkip = 0; var packetCount = 0; var encodedFrames = 0L; var origin: Long? = null; var finalGranule = 0L
    val partial = ByteArrayOutputStream(); val playback = ByteArrayOutputStream()
    while (offset < b.size) {
      protocolCheck(b.size - offset >= 27 && b.copyOfRange(offset, offset + 4).contentEquals("OggS".toByteArray()) && b.u8(offset + 4) == 0, "Recording failed its Ogg integrity check.")
      val flags = b.u8(offset + 5); val segments = b.u8(offset + 26); val body = offset + 27 + segments
      protocolCheck(flags and 7 == flags && body <= b.size)
      val lengths = (offset + 27 until body).map { b.u8(it) }; val end = body + lengths.sum()
      protocolCheck(end <= b.size)
      val page = b.copyOfRange(offset, end)
      protocolCheck(crc(page) == b.u32(offset + 22), "Recording failed its Ogg checksum.")
      val id = b.u32(offset + 14); val sequence = b.u32(offset + 18)
      val stream = streams[id] ?: run {
        protocolCheck(!nonBOS && streams.size < 8 && sequence == 0L && flags and 2 != 0 && end > body)
        val opus = end - body >= 8 && b.copyOfRange(body, body + 8).contentEquals("OpusHead".toByteArray())
        if (opus) { protocolCheck(opusID == null && end - body == 19 && b.u8(body + 8) == 1 && b.u8(body + 9) in 1..2 && b.u8(body + 18) == 0); opusID = id; preSkip = b.u16(body + 10) }
        Stream(opus = opus).also { streams[id] = it }
      }
      protocolCheck(!stream.ended && sequence == stream.sequence && (flags and 1 != 0) == stream.continuation && (sequence == 0L || flags and 2 == 0))
      if (flags and 2 == 0) nonBOS = true
      if (lengths.isNotEmpty()) stream.continuation = lengths.last() == 255
      stream.ended = flags and 4 != 0; stream.sequence++
      if (stream.ended) protocolCheck(!stream.continuation)
      if (stream.opus) {
        var cursor = body
        lengths.forEach { length ->
          partial.write(b, cursor, length); cursor += length
          protocolCheck(partial.size() <= 65536)
          if (length < 255) {
            val packet = partial.toByteArray()
            if (packetCount == 1) protocolCheck(packet.size >= 8 && packet.copyOfRange(0, 8).contentEquals("OpusTags".toByteArray()))
            if (packetCount > 1) encodedFrames += frames(packet)
            packetCount++; partial.reset()
          }
        }
        val granule = (0..7).fold(0L) { a, i -> a or (page.u8(6 + i).toLong() shl (i * 8)) }
        if (packetCount > 2 && granule >= 0) {
          if (origin == null) origin = maxOf(0L, granule - encodedFrames)
          val adjusted = granule - origin!!
          protocolCheck(adjusted >= 0)
          repeat(8) { page[6 + it] = (adjusted shr (8 * it)).toByte() }
          if (stream.ended) finalGranule = adjusted
          val crc = crc(page); repeat(4) { page[22 + it] = (crc shr (8 * it)).toByte() }
        }
        playback.write(page)
      }
      offset = end
    }
    protocolCheck(opusID != null && streams.values.all { it.ended } && partial.size() == 0 && packetCount > 2 && finalGranule > preSkip && finalGranule <= encodedFrames)
    return Audio(b, playback.toByteArray(), (finalGranule - preSkip) / 48000.0)
  }
}
