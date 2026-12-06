export interface AgentDefinition {
  id: string
  name: string
  instructions: string
  createdAt?: string
  updatedAt: string
}

export function buildAgentDefinition(
  id: string,
  name: string,
  instructions: string,
  now = new Date().toISOString(),
): AgentDefinition {
  const cleanName = name.trim()
  const cleanInstructions = instructions.trim()
  if (!cleanName || !cleanInstructions) throw new Error("Add a name and instructions.")
  if (cleanName.length > 60) throw new Error("Keep the name under 61 characters.")
  if (cleanInstructions.length > 4000) throw new Error("Keep instructions under 4,001 characters.")
  return { id, name: cleanName, instructions: cleanInstructions, createdAt: now, updatedAt: now }
}
