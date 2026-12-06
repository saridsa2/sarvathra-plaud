import { missingSummaryMessage, summaryText } from "./recordingContent"

test("shared summary retains every visible section and owner", () => {
  expect(
    summaryText({
      lead: "Agreed on the launch.",
      points: ["Ship Friday."],
      next: [
        ["Alex", "Run the checks."],
        ["", "Book a review."],
      ],
    }),
  ).toBe(
    "Agreed on the launch.\n\nKey points\n- Ship Friday.\n\nNext steps\n- Alex: Run the checks.\n- Book a review.",
  )
  expect(summaryText(undefined)).toBe("")
})

test("missing summary never labels an existing transcript as silence", () => {
  expect(missingSummaryMessage({ transcript: [{ t: 0, text: "Hello", who: "" }] })).toContain(
    "transcript is available",
  )
  expect(missingSummaryMessage({ transcript: [] })).toContain("Transcribe")
})
