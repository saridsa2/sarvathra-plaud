package dev.sarvathra.recorder

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class ProcessingResultTest {
  private fun result() = JSONObject("""{"duration_seconds":12,"metadata":{"titles":["Planning review"],"tags":["planning"],"category":"work","summary":"Review the plan."}}""")
  @Test fun mapsCompletedResultWithoutLosingRemoteIdentity() {
    val job = JSONObject().put("id", "local.ogg").put("remoteID", "remote")
    val segments = JSONArray("""[{"start":0.2,"end":3.5,"text":"Review the plan."},{"start":5,"end":9,"text":"Meet next week."}]""")
    applyPipelineResult(job, result(), segments)
    assertEquals("complete", job.getString("phase")); assertEquals("remote", job.getString("remoteID"))
    assertEquals(5.0, job.getJSONArray("segments").getJSONObject(1).getDouble("start"), 0.001)
    assertEquals("Review the plan. Meet next week.", job.getJSONArray("chunks").getJSONObject(0).getString("text"))
    assertFalse(job.getJSONObject("metadata").getBoolean("excerpts"))
  }
  @Test fun rejectsOutOfOrderAndInvalidTimestamps() {
    listOf("""[{"start":2,"end":1,"text":"bad"}]""", """[{"start":1,"end":30,"text":"bad"}]""",
      """[{"start":5,"end":6,"text":"one"},{"start":1,"end":2,"text":"two"}]""").forEach {
      val job = JSONObject().put("phase", "transcribing")
      assertThrows(IllegalArgumentException::class.java) { applyPipelineResult(job, result(), JSONArray(it)) }
      assertEquals("transcribing", job.getString("phase"))
    }
  }
  @Test fun acceptsNoSpeechResult() {
    val job = JSONObject(); applyPipelineResult(job, result().put("metadata", JSONObject("""{"titles":["No speech detected"],"summary":"","tags":[],"category":"other"}""")), JSONArray())
    assertEquals("complete", job.getString("phase")); assertEquals(0, job.getJSONArray("segments").length())
  }
  @Test fun migratesLanSettingsToCloudflareWithoutBackendCredentials() {
    val config = JSONObject().put("version", 1).put("clientToken", "c".repeat(32))
      .put("pipeline", JSONObject().put("origin", "https://192.168.1.10:8789").put("token", "private-backend"))
      .put("knowledge", JSONObject().put("origin", "https://computer.local:8766").put("token", "private-graph"))
    val migrated = cloudProcessingConfiguration(config)
    assertEquals(ASSISTANT_ORIGIN, migrated.getJSONObject("pipeline").getString("origin"))
    assertEquals("c".repeat(32), migrated.getJSONObject("knowledge").getString("token"))
    assertFalse(migrated.toString().contains("private-"))
    assertFalse(migrated.toString().contains("192.168"))
    validateProcessingConfiguration(JSONObject().put("version", 1).put("clientToken", "c".repeat(32)))
    config.remove("clientToken")
    assertThrows(IllegalArgumentException::class.java) { validateProcessingConfiguration(config) }
  }
  @Test fun readsBoundedResumableParts() {
    val file = java.io.File.createTempFile("upload", ".audio")
    try {
      java.io.RandomAccessFile(file, "rw").use { it.setLength(UPLOAD_PART_SIZE.toLong()); it.seek(UPLOAD_PART_SIZE.toLong()); it.write(byteArrayOf(7,8,9)) }
      assertEquals(UPLOAD_PART_SIZE, readUploadPart(file, 0).size)
      assertArrayEquals(byteArrayOf(7,8,9), readUploadPart(file, 1))
      assertArrayEquals(readUploadPart(file, 1), readUploadPart(file, 1))
      assertThrows(IllegalArgumentException::class.java) { readUploadPart(file, 2) }
      assertThrows(IllegalArgumentException::class.java) { readUploadPart(file, -1) }
    } finally { file.delete() }
  }
  @Test fun limitsNetworkResponses() {
    assertEquals(4, byteArrayOf(1,2,3,4).inputStream().readBytesLimited(4).size)
    assertThrows(IllegalArgumentException::class.java) { byteArrayOf(1,2,3,4,5).inputStream().readBytesLimited(4) }
  }
}
