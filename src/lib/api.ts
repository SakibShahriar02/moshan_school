import { supabase } from './supabase'

/** Shared data layer — every read/write goes through Supabase (RLS enforced). No localStorage as primary DB. */
export async function fetchTable<T>(table: string, query?: (q: any) => any): Promise<T[]> { // eslint-disable-line @typescript-eslint/no-explicit-any
  let q: any = supabase.from(table).select('*') // eslint-disable-line @typescript-eslint/no-explicit-any
  if (query) q = query(q)
  const { data, error } = await q
  if (error) throw error
  return (data ?? []) as T[]
}
export async function insertRow(table: string, row: Record<string, unknown>) {
  const { data, error } = await supabase.from(table).insert(row).select().single()
  if (error) throw error
  return data
}
export async function updateRow(table: string, id: string, patch: Record<string, unknown>) {
  const { data, error } = await supabase.from(table).update(patch).eq('id', id).select().single()
  if (error) throw error
  return data
}
export async function deleteRow(table: string, id: string) {
  const { error } = await supabase.from(table).delete().eq('id', id)
  if (error) throw error
}
export async function upsertMarks(rows: Record<string, unknown>[]) {
  const { error } = await supabase.from('marks').upsert(rows, { onConflict: 'enrollment_id,exam_subject_id' })
  if (error) throw error
}
export async function callPublishResults(examId: string) {
  const { data, error } = await supabase.rpc('calculate_and_publish_results', { p_exam_id: examId })
  if (error) throw error
  return data
}
