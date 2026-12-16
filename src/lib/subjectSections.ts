/**
 * Section scope for subjects (migration 0020): a subject with no rows
 * in subject_sections applies to every section; a subject with rows
 * applies only to those sections (e.g. Home Economics → Section B,
 * Agriculture → Section A).
 */

export interface SubjectSectionRow {
  subject_id: string
  section_id: string
}

/** Map of subject_id → set of section_ids it is restricted to. */
export function restrictionsBySubject(rows: SubjectSectionRow[]): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>()
  rows.forEach((r) => {
    if (!map.has(r.subject_id)) map.set(r.subject_id, new Set())
    map.get(r.subject_id)!.add(r.section_id)
  })
  return map
}

/** True when the subject applies to the given section. */
export function subjectAppliesToSection(
  restrictions: Map<string, Set<string>>,
  subjectId: string,
  sectionId: string,
): boolean {
  const set = restrictions.get(subjectId)
  return !set || set.size === 0 || set.has(sectionId)
}
