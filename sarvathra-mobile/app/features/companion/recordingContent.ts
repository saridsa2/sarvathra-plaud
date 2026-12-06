import type { Conversation } from "./types"

export function summaryText(summary: Conversation["summary"]) {
  if (!summary) return ""
  return [
    summary.lead,
    summary.points.length
      ? `Key points\n${summary.points.map((point) => `- ${point}`).join("\n")}`
      : "",
    summary.next.length
      ? `Next steps\n${summary.next.map(([who, text]) => `- ${who ? `${who}: ` : ""}${text}`).join("\n")}`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n")
}

export function missingSummaryMessage(item: Pick<Conversation, "transcript" | "processing">) {
  if (item.transcript.length)
    return "Your transcript is available. A summary hasn't been generated."
  if (item.processing?.phase === "complete") return "No speech was detected in this recording."
  return "Transcribe this recording to read its notes."
}
