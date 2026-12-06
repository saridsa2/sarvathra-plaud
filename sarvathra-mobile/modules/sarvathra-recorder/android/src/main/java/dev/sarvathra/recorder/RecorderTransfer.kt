package dev.sarvathra.recorder

internal const val MAX_RECORDING_SIZE = 64L * 1024 * 1024
internal data class RecorderFile(val id: Long, val size: Long, val scene: Int, val attribute: Int) {
  val supported get() = size in 513..MAX_RECORDING_SIZE
}
internal class RecordingList(val timestamp: Long) {
  val files = mutableListOf<RecorderFile>()
  private var total: Int? = null
  var complete = false; private set
  fun request() = byteArrayOf(1, 26, 0) + le32(timestamp) + ByteArray(5)
  fun receive(b: ByteArray): Boolean {
    protocolCheck(b.size >= 11 && b.u8(0) == 1 && b.u16(1) == 26 && (b.size - 11) % 10 == 0)
    if (b.u32(3) != timestamp) return false
    val count = b.u16(7); val index = b.u16(9)
    protocolCheck(count <= 10000 && (total == null || total == count), "Recording list changed. Refresh to retry.")
    val page = (11 until b.size step 10).map { RecorderFile(b.u32(it), b.u32(it + 4), b.u8(it + 8), b.u8(it + 9)) }
    protocolCheck(index <= files.size && index + page.size <= count)
    if (index < files.size) {
      protocolCheck(index + page.size <= files.size && files.subList(index, index + page.size) == page)
      return false
    }
    if (complete) return false
    protocolCheck(count == 0 || page.isNotEmpty())
    total = count; files.addAll(page)
    protocolCheck(files.distinctBy { it.id }.size == files.size)
    complete = files.size == count
    return complete
  }
}
internal class RecordingDownload(val file: RecorderFile) {
  var received = 0L; private set
  private var started = false
  var complete = false; private set
  init { protocolCheck(file.supported, "Choose a recording smaller than 64 MB.") }
  fun request() = byteArrayOf(1, 28, 0) + le32(file.id) + le32(0) + le32(file.size)
  private fun finish() { protocolCheck(started && received == file.size, "Recording download was incomplete. Reconnect and retry."); complete = true }
  fun receive(b: ByteArray): ByteArray? {
    protocolCheck(b.isNotEmpty())
    if (complete) return null
    if (b.u8(0) == 1) {
      protocolCheck(b.size >= 3)
      val command = b.u16(1)
      if (command !in listOf(28, 29)) return null
      protocolCheck(b.size >= if (command == 28) 8 else 9)
      if (b.u32(3) != file.id) return null
      if (command == 28) { protocolCheck(!started && b.u8(7) == 0, "Recorder refused the download."); started = true } else finish()
      return null
    }
    if (b.u8(0) != 2) return null
    protocolCheck(b.size >= 10)
    if (b.u32(1) != file.id) return null
    protocolCheck(started)
    val offset = b.u32(5); val size = b.u8(9)
    if (offset == 0xFFFFFFFFL) { protocolCheck(b.size >= 11 && b.u8(10) == 1); finish(); return null }
    protocolCheck(size > 0 && b.size == 10 + size && offset == received && received + size <= file.size, "Recording data arrived out of order. Reconnect and retry.")
    received += size
    return b.copyOfRange(10, b.size)
  }
}
