package dev.sarvathra.recorder

/** SDK le3/qa3 request and BattStatusRsp response for Note Pro / NotePin S. */
internal data class RecorderBatteryStatus(val percent: Int, val charging: Boolean) {
  companion object {
    fun request() = byteArrayOf(1, 9, 0)
    fun parse(packet: ByteArray): RecorderBatteryStatus? {
      if (packet.size < 5 || packet.u8(0) != 1 || packet.u16(1) != 9) return null
      val level = packet.u8(4)
      if (level !in 0..100 || packet.u8(3) !in 0..1) return null
      return RecorderBatteryStatus(level, packet.u8(3) == 1)
    }
  }
}
