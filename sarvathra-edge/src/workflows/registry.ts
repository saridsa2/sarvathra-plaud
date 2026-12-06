/** Versioned connector/action contract consumed by the mobile workflow editor. */
export interface Field { key: string; label: string; required?: boolean; maxLength: number; placeholder?: string; multiline?: boolean; default?: string; resource?: string }
export interface Operation { id: string; version: 1; connector: string; name: string; description: string; effect: "read" | "generate" | "write"; fields: Field[] }
export const connectors = [
  { id: "google-calendar", name: "Google Calendar", description: "Read meeting context.", authorizationHost: "accounts.google.com", icon: "faCalendar" },
  { id: "notion", name: "Notion", description: "Publish notes to a page you choose.", authorizationHost: "api.notion.com", icon: "faFileLines" },
];
export const operations: Operation[] = [
  { id: "google-calendar.events", version: 1, connector: "google-calendar", name: "Find meetings", description: "Meetings overlapping the recording, from your primary calendar.", effect: "read", fields: [] },
  { id: "ai.generate", version: 1, connector: "sarvathra", name: "Generate", description: "Use the transcript and previous steps to produce an answer with sources.", effect: "generate", fields: [{ key: "instructions", label: "Instructions", required: true, maxLength: 2000, multiline: true, placeholder: "Extract decisions, owners and next steps." }] },
  { id: "notion.create-page", version: 1, connector: "notion", name: "Create page", description: "Review and publish the previous step’s text to Notion.", effect: "write", fields: [{ key: "parentPage", label: "Destination page", required: true, maxLength: 36, resource: "/v1/integrations/notion/pages" }, { key: "title", label: "Page title", maxLength: 80, placeholder: "Use recording title" }] },
];
export interface Step { id: string; operation: string; version: 1; config: Record<string, string> }
export interface Workflow { id: string; name: string; revision: number; steps: Step[]; updatedAt: string; archivedAt?: string }
export const uuid = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(s);
export const pageID = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f]{8}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{4}-?[0-9a-f]{12}$/i.test(s);
export function validateWorkflow(data: any): Omit<Workflow, "updatedAt"> {
  if (!data || !uuid(data.id) || typeof data.name !== "string" || !data.name.trim() || data.name.length > 60 || !Number.isInteger(data.revision) || data.revision < 0 || !Array.isArray(data.steps) || data.steps.length < 1 || data.steps.length > 8) throw new Error("Add a name and between one and eight steps.");
  const seen = new Set<string>(); let generated = false;
  const steps = data.steps.map((step: any): Step => {
    const op = operations.find(o => o.id === step?.operation && o.version === step?.version);
    if (!op || !uuid(step.id) || seen.has(step.id) || !step.config || typeof step.config !== "object" || Array.isArray(step.config)) throw new Error("Invalid workflow step.");
    seen.add(step.id);
    if (Object.keys(step.config).some(k => !op.fields.some(f => f.key === k))) throw new Error("Unknown step setting.");
    const config: Record<string, string> = {};
    for (const field of op.fields) {
      const value = step.config[field.key] ?? field.default ?? "";
      if (typeof value !== "string" || value.length > field.maxLength || field.required && !value.trim()) throw new Error(`Check ${field.label.toLowerCase()}.`);
      config[field.key] = value.trim();
    }
    if (op.id === "notion.create-page" && (!generated || !pageID(config.parentPage))) throw new Error("Add a Generate step before publishing, and choose a valid Notion page.");
    if (op.effect === "generate") generated = true;
    return { id: step.id, operation: op.id, version: 1, config };
  });
  if (!generated) throw new Error("Add a Generate step to this agent.");
  return { id: data.id, name: data.name.trim(), revision: data.revision, steps };
}
