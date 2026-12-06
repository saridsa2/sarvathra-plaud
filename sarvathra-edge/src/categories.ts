import { WorkflowError } from './workflows/http.ts';
export interface Category { id: string; name: string; description: string; icon: string; revision: number }
export const defaultCategories: Category[] = [
  {id:'work',name:'Work',description:'Work meetings, projects, budgets, and conversations with colleagues. Exclude personal errands and family plans.',icon:'faBriefcase',revision:0},
  {id:'personal',name:'Personal',description:'Family, friends, home life, and personal plans. Exclude work meetings.',icon:'faUser',revision:0},
  {id:'health',name:'Health',description:'Medical appointments, exercise, wellbeing, treatment, and recovery.',icon:'faHeart',revision:0},
  {id:'ideas',name:'Ideas',description:'Brainstorming and possibilities that are not yet part of an active project.',icon:'faLightbulb',revision:0},
];
export async function listCategories(store: DurableObjectStorage): Promise<Category[]> {
  const saved = await store.list<Category>({prefix:'category:'});
  const values = new Map(defaultCategories.map(c=>[c.id,c]));
  for(const c of saved.values()) values.set(c.id,c);
  return [...values.values()];
}
export function validateCategory(value: any, existing: Category[]): Category {
  if(!value || Object.keys(value).some(k=>!['id','name','description','icon','revision'].includes(k)) || typeof value.id!=='string' || !/^[a-z0-9][a-z0-9-]{0,59}$/.test(value.id) || ['all','new','other'].includes(value.id) || typeof value.name!=='string' || !value.name.trim() || value.name.trim().length>40 || typeof value.description!=='string' || !value.description.trim() || value.description.length>1000 || !Number.isInteger(value.revision) || value.revision<0 || !['faBriefcase','faUser','faHeart','faLightbulb','faLayerGroup','faFileLines','faHeadphones','faCalendar'].includes(value.icon)) throw new WorkflowError(400,'Supply a category name, description, and icon.');
  const previous=existing.find(c=>c.id===value.id);
  if((previous?.revision??0)!==value.revision) throw new WorkflowError(409,'This category changed. Reload before saving.');
  if(['all','uncategorized'].includes(value.name.trim().toLowerCase()) || existing.some(c=>c.id!==value.id && c.name.toLowerCase()===value.name.trim().toLowerCase())) throw new WorkflowError(409,'Use a unique category name.');
  if(!previous && existing.length>=32) throw new WorkflowError(429,'Category limit reached.');
  return {id:value.id,name:value.name.trim(),description:value.description.trim(),icon:value.icon,revision:value.revision+1};
}
