package dev.sarvathra.recorder

import java.io.File

/** Completed encrypted downloads survive verification errors and app restarts. */
internal class RecorderImportCache(private val folder: File) {
  private fun path(serial: String, recording: RecorderFile): File {
    require(serial.matches(Regex("[0-9A-Fa-f]{16}")))
    require(recording.id in 0..0xFFFFFFFFL && recording.supported)
    return File(folder, "$serial-${recording.id}-${recording.size}.plaud")
  }
  fun find(serial: String, recording: RecorderFile): File? =
    path(serial, recording).takeIf { it.isFile && it.length() == recording.size }

  fun preserve(input: File, serial: String, recording: RecorderFile): File {
    check(input.length() == recording.size) { "Downloaded recording has the wrong size." }
    check(folder.isDirectory || folder.mkdirs()) { "Could not retain the downloaded recording." }
    val destination = path(serial, recording)
    if (input != destination) check(input.renameTo(destination)) { "Could not retain the downloaded recording." }
    return destination
  }
}
