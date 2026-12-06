package dev.sarvathra.recorder

import java.io.File
import java.nio.file.Files
import org.junit.Assert.*
import org.junit.Test

class RecorderImportCacheTest {
  @Test fun completeDownloadSurvivesReopeningAndIsScopedToRecorderAndFileSize() {
    val root = Files.createTempDirectory("recorder-cache-test").toFile()
    try {
      val file = RecorderFile(1234, 600, 0, 0)
      val input = File(root, "transfer.partial").apply { writeBytes(ByteArray(600) { it.toByte() }) }
      val cache = RecorderImportCache(File(root, "pending"))
      val retained = cache.preserve(input, "8810B30000000001", file)
      assertFalse(input.exists())
      assertArrayEquals(ByteArray(600) { it.toByte() }, retained.readBytes())
      val reopened = RecorderImportCache(File(root, "pending"))
      assertEquals(retained, reopened.find("8810B30000000001", file))
      assertNull(reopened.find("8820B50271564153", file))
      assertNull(reopened.find("8810B30000000001", file.copy(size = 601)))
      assertNull(reopened.find("8810B30000000001", file.copy(id = 1235)))
      assertEquals(retained, reopened.preserve(retained, "8810B30000000001", file))
    } finally { root.deleteRecursively() }
  }

  @Test fun incompleteDownloadCannotBecomeRetryable() {
    val root = Files.createTempDirectory("recorder-cache-test").toFile()
    try {
      val file = RecorderFile(1234, 600, 0, 0)
      val input = File(root, "transfer.partial").apply { writeBytes(ByteArray(599)) }
      val cache = RecorderImportCache(File(root, "pending"))
      try { cache.preserve(input, "8810B30000000001", file); fail("Accepted truncated download") }
      catch (_: IllegalStateException) { }
      assertTrue(input.exists())
      assertNull(cache.find("8810B30000000001", file))
    } finally { root.deleteRecursively() }
  }
}
