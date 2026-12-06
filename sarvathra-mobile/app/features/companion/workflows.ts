import type { ChatSource } from "./chatTypes"
import { recorder } from "./recorder"

export interface WorkflowField {
  key: string
  label: string
  required?: boolean
  maxLength: number
  placeholder?: string
  multiline?: boolean
  resource?: string
  default?: string
}
export interface Operation {
  id: string
  version: 1
  connector: string
  name: string
  description: string
  effect: "read" | "generate" | "write"
  fields: WorkflowField[]
}
export interface WorkflowStep {
  id: string
  operation: string
  version: 1
  config: Record<string, string>
}
export interface Workflow {
  id: string
  name: string
  revision: number
  steps: WorkflowStep[]
  updatedAt?: string
}
export interface Connection {
  id: string
  name: string
  description: string
  icon: string
  status: "not_configured" | "connected" | "needs_attention" | "disconnected"
  account: string | null
  authorizationHost?: string
}
export interface WorkflowRun {
  id: string
  workflow: Workflow
  recordingID: string
  recordingTitle: string
  excerpts: boolean
  createdAt: string
  phase: string
  steps: {
    phase: string
    error?: string
    output?: {
      text?: string
      sources?: ChatSource[]
      previewHash?: string
      url?: string
      events?: { title: string; start: string }[]
      contextTruncated?: boolean
      excerpts?: boolean
    }
    preview?: { parentPage: string; title: string; content: string }
  }[]
}
export async function workflowAPI<T>(path: string, body?: unknown): Promise<T> {
  if (!recorder?.workflowRequest) throw new Error("Install the latest app build to use agents.")
  return JSON.parse(
    await recorder.workflowRequest(
      path,
      body === undefined ? "GET" : "POST",
      body === undefined ? "" : JSON.stringify(body),
    ),
  )
}
// IDs identify records, never authorize requests. Authentication stays in Keychain.
export const workflowID = () =>
  "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const n = Math.floor(Math.random() * 16)
    return (c === "x" ? n : (n & 3) | 8).toString(16)
  })
export const workflowMessage = (e: unknown) =>
  e instanceof Error ? e.message : "Could not complete this request. Try again."
