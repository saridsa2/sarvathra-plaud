package dev.sarvathra.recorder

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class ProcessingAssistantTest {
  private fun pending() = JSONObject("""{"requestID":"test","question":"When?","payload":{"segments":[{"start":12,"text":"Meet on Friday.","recording_id":"audio","title":"Plan"}]},"selection":{"passages":[{"segmentID":7}]}}""")
  private fun answer() = JSONObject("""{"request_id":"test","answer":"Friday.","sources":[{"segment_id":0,"start":12,"quote":"Friday","recording_id":"audio","title":"Plan"}]}""")
  @Test fun mapsSelectedEvidenceBackToOriginalTranscript() {
    val turn = validateChatAnswer(pending(), answer())
    assertEquals(7, turn.getJSONArray("sources").getJSONObject(0).getInt("segment_id"))
  }
  @Test fun rejectsInventedQuoteAndWrongRecording() {
    listOf("quote" to "Tuesday", "recording_id" to "another", "title" to "Different").forEach { (field, value) ->
      val data = answer(); data.getJSONArray("sources").getJSONObject(0).put(field, value)
      assertThrows(IllegalArgumentException::class.java) { validateChatAnswer(pending(), data) }
    }
  }
  @Test fun doesNotPresentUnsupportedAnswerAsFact() {
    val data = answer().put("sources", JSONArray())
    assertEquals("I couldn’t find that in your recordings.", validateChatAnswer(pending(), data).getString("answer"))
  }
  @Test fun samplesLongSkillInputAcrossWholeRecordingAndPreservesEventID() {
    val parts = JSONArray()
    for (i in 0..999) parts.put(JSONObject().put("start", i).put("text", "word ".repeat(100)))
    val job = JSONObject().put("id", "audio").put("sessionID", "stable-event").put("duration", 1000).put("segments", parts)
      .put("metadata", JSONObject().put("titles", JSONArray().put("Planning")))
    val event = requireNotNull(skillCompletion(job, "device")); val input = event.getJSONObject("input"); val selected = input.getJSONArray("segments")
    assertTrue(input.getBoolean("excerpts")); assertEquals("stable-event", event.getString("eventID"))
    assertEquals(999, selected.getJSONObject(selected.length()-1).getInt("id"))
    assertTrue((0 until selected.length()).sumOf { selected.getJSONObject(it).getString("text").toByteArray().size + "Planning".length } <= 8000)
  }
}
