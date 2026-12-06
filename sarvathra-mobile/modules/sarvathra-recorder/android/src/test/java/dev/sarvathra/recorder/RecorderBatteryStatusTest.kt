package dev.sarvathra.recorder

import org.junit.Assert.*
import org.junit.Test

class RecorderBatteryStatusTest {
  @Test fun matchesSdkCommandAndResponseLayout() {
    assertArrayEquals(byteArrayOf(1, 9, 0), RecorderBatteryStatus.request())
    assertEquals(RecorderBatteryStatus(78, true), RecorderBatteryStatus.parse(byteArrayOf(1, 9, 0, 1, 78)))
    assertEquals(RecorderBatteryStatus(0, false), RecorderBatteryStatus.parse(byteArrayOf(1, 9, 0, 0, 0)))
    assertEquals(RecorderBatteryStatus(100, false), RecorderBatteryStatus.parse(byteArrayOf(1, 9, 0, 0, 100)))
  }

  @Test fun rejectsTruncatedUnrelatedAndUnknownValues() {
    val packet = byteArrayOf(1, 9, 0, 1, 78)
    for (size in 0..4) assertNull(RecorderBatteryStatus.parse(packet.copyOf(size)))
    for (level in listOf(101, 128, 255)) assertNull(RecorderBatteryStatus.parse(byteArrayOf(1, 9, 0, 0, level.toByte())))
    assertNull(RecorderBatteryStatus.parse(byteArrayOf(1, 3, 0, 0, 50)))
    assertNull(RecorderBatteryStatus.parse(byteArrayOf(1, 9, 1, 0, 50)))
    assertNull(RecorderBatteryStatus.parse(byteArrayOf(0, 9, 0, 0, 50)))
    assertNull(RecorderBatteryStatus.parse(byteArrayOf(1, 9, 0, 2, 50)))
  }
}
