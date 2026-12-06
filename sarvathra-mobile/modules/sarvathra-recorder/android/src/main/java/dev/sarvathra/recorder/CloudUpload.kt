package dev.sarvathra.recorder

import java.io.File
import java.io.RandomAccessFile

internal const val UPLOAD_PART_SIZE = 8 * 1024 * 1024
/** Never load the full recording into memory; failed parts can be read again independently. */
internal fun readUploadPart(file: File, index: Int): ByteArray {
  val size = file.length()
  require(size in 1..(2L * 1024 * 1024 * 1024) && index >= 0)
  val start = index.toLong() * UPLOAD_PART_SIZE
  require(start < size)
  return RandomAccessFile(file, "r").use { input ->
    input.seek(start)
    ByteArray(minOf(UPLOAD_PART_SIZE.toLong(), size - start).toInt()).also { input.readFully(it) }
  }
}
