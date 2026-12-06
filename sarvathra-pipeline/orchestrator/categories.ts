export interface Category { id: string; name: string; description: string }
export function validateCategories(value: unknown): Category[] {
  if (!Array.isArray(value) || value.length > 32) throw new Error('Invalid categories');
  const ids = new Set<string>();
  return value.map(c => {
    if (!c || typeof c.id !== 'string' || !/^[a-z0-9][a-z0-9-]{0,59}$/.test(c.id) || ids.has(c.id)
      || typeof c.name !== 'string' || !c.name.trim() || c.name.length > 40
      || typeof c.description !== 'string' || !c.description.trim() || c.description.length > 1000) throw new Error('Invalid category');
    ids.add(c.id); return { id: c.id, name: c.name, description: c.description };
  });
}
