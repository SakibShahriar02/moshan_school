// Pure helpers for the Report Cards filters: class/section option
// lists with counts, section-wise filtering, and the searchable
// student options (Select2-style dropdown). Kept free of React and
// Supabase so the filtering and search rules are unit-testable.

export interface ResultLike {
  id: string
  total_marks: number
  grade: string
  enrollments: {
    roll_number: number
    students: { full_name: string; student_code: string }
    classes: { name: string }
    sections: { name: string }
  }
}

export interface FilterOption {
  name: string
  count: number
}

export interface StudentOption {
  value: string
  label: string
  sublabel: string
  group: string
  searchText: string
}

const byNameNumeric = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true })

/** Distinct classes present in the results, with published counts. */
export function classOptions(results: ResultLike[]): FilterOption[] {
  const counts = new Map<string, number>()
  for (const r of results) {
    const name = r.enrollments.classes.name
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  return [...counts.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => byNameNumeric(a.name, b.name))
}

/** Distinct sections within the chosen class (or all classes when
 *  className is ''), with published counts. */
export function sectionOptions(results: ResultLike[], className: string): FilterOption[] {
  const counts = new Map<string, number>()
  for (const r of results) {
    if (className && r.enrollments.classes.name !== className) continue
    const name = r.enrollments.sections.name
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  return [...counts.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => byNameNumeric(a.name, b.name))
}

/** Results in the chosen class/section ('' = all), ordered class →
 *  section → roll so print-all and prev/next follow the class list. */
export function filterResults<T extends ResultLike>(results: T[], className: string, sectionName: string): T[] {
  return results
    .filter((r) => (!className || r.enrollments.classes.name === className) && (!sectionName || r.enrollments.sections.name === sectionName))
    .slice()
    .sort((a, b) =>
      byNameNumeric(a.enrollments.classes.name, b.enrollments.classes.name) ||
      byNameNumeric(a.enrollments.sections.name, b.enrollments.sections.name) ||
      a.enrollments.roll_number - b.enrollments.roll_number)
}

/** Searchable dropdown options for the given (already filtered)
 *  results. The group header is the class-section, so an unfiltered
 *  list reads like the class lists. */
export function studentOptions(results: ResultLike[]): StudentOption[] {
  return results.map((r) => {
    const { students, classes, sections, roll_number } = r.enrollments
    return {
      value: r.id,
      label: `Roll ${roll_number} · ${students.full_name}`,
      sublabel: `${students.student_code} · Total ${r.total_marks} · ${r.grade}`,
      group: `${classes.name} — Section ${sections.name}`,
      searchText: `${students.full_name} ${students.student_code} roll ${roll_number} ${classes.name} section ${sections.name}`.toLowerCase(),
    }
  })
}

/** Select2-style matching: every whitespace-separated token of the
 *  query must appear in the option's search text, so "samira 2",
 *  "MHS002" and "roll 2" all find the same student. */
export function matchesQuery(searchText: string, query: string): boolean {
  const tokens = query.toLowerCase().split(/\s+/).filter(Boolean)
  return tokens.every((t) => searchText.includes(t))
}
