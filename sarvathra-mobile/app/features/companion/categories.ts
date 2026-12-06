import { workflowAPI } from "./workflows"

export interface RecordingCategory {
  id: string
  name: string
  description: string
  icon: string
  revision: number
}
export const defaultCategories: RecordingCategory[] = [
  {
    id: "work",
    name: "Work",
    description:
      "Work meetings, projects, budgets, and conversations with colleagues. Exclude personal errands and family plans.",
    icon: "faBriefcase",
    revision: 0,
  },
  {
    id: "personal",
    name: "Personal",
    description: "Family, friends, home life, and personal plans. Exclude work meetings.",
    icon: "faUser",
    revision: 0,
  },
  {
    id: "health",
    name: "Health",
    description: "Medical appointments, exercise, wellbeing, treatment, and recovery.",
    icon: "faHeart",
    revision: 0,
  },
  {
    id: "ideas",
    name: "Ideas",
    description: "Brainstorming and possibilities that are not yet part of an active project.",
    icon: "faLightbulb",
    revision: 0,
  },
]
export const categoryAPI = workflowAPI
