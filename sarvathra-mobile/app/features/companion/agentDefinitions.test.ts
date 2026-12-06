import { buildAgentDefinition } from "./agentDefinitions"

describe("agent definitions", () => {
  it("saves a trimmed definition without introducing execution permissions", () => {
    expect(
      buildAgentDefinition("a1", " Follow-up ", " Extract next steps. ", "2026-12-04T00:00:00Z"),
    ).toEqual({
      id: "a1",
      name: "Follow-up",
      instructions: "Extract next steps.",
      createdAt: "2026-12-04T00:00:00Z",
      updatedAt: "2026-12-04T00:00:00Z",
    })
  })
  it.each([
    ["", "Extract next steps"],
    ["Follow-up", "  "],
    ["a".repeat(61), "Instructions"],
    ["Follow-up", "a".repeat(4001)],
  ])("rejects an incomplete or oversized definition", (name, instructions) => {
    expect(() => buildAgentDefinition("a1", name, instructions)).toThrow()
  })
})
