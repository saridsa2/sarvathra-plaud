import { workflowAPI } from "./workflows"

export interface Skill {
  id: string
  name: string
  revision: number
  instructions: string
  updatedAt?: string
}
// Reuse the authenticated native transport; credentials never enter JavaScript.
export const skillAPI = workflowAPI
export { workflowID as skillID, workflowMessage as skillMessage } from "./workflows"
