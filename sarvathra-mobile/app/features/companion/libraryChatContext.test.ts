import { libraryChatContext } from "./libraryChatContext"
import type { Conversation } from "./types"

const recording = (id: string, texts: string[], phase = "complete") =>
  ({
    id,
    title: id,
    transcript: texts.map((text, t) => ({ text, t, who: "" })),
    processing: { phase },
  }) as Conversation

test("includes evidence from every completed recording in a small library", () => {
  const result = libraryChatContext(
    [
      recording("Launch", ["Friday"]),
      recording("Budget", ["Tuesday"]),
      recording("Pending", ["unavailable"], "transcribing"),
    ],
    "Compare deadlines",
  )
  expect(result).toEqual({
    totalRecords: 2,
    excerpts: false,
    passages: [
      { recordingID: "Launch", segmentID: 0, title: "Launch" },
      { recordingID: "Budget", segmentID: 0, title: "Budget" },
    ],
  })
})
test("searches beyond the first recording and respects the UTF-8 context budget", () => {
  const recordings = [
    recording("Noise", Array(50).fill("अ".repeat(100))),
    recording("Decision", ["The launch deadline is Friday."]),
  ]
  const result = libraryChatContext(recordings, "launch deadline")
  expect(result.passages).toContainEqual({
    recordingID: "Decision",
    segmentID: 0,
    title: "Decision",
  })
  expect(result.excerpts).toBe(true)
  expect(
    result.passages.reduce(
      (n, p) =>
        n +
        Buffer.byteLength(
          p.title + recordings.find((r) => r.id === p.recordingID)!.transcript[p.segmentID].text,
        ),
      0,
    ),
  ).toBeLessThanOrEqual(8000)
})
test("broad questions distribute available context across recordings", () => {
  const result = libraryChatContext(
    Array.from({ length: 4 }, (_, i) => recording(`r${i}`, Array(50).fill("word ".repeat(20)))),
    "Summarize",
  )
  expect(new Set(result.passages.map((p) => p.recordingID)).size).toBe(4)
  expect(result.passages.length).toBeLessThanOrEqual(120)
})
