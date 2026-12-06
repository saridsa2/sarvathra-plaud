export interface ChatSource {
  recording_id: string
  title: string
  segment_id: number
  start: number
  quote: string
}
export interface ChatTurn {
  id: string
  question: string
  answer: string
  sources: ChatSource[]
}
