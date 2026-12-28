import { supabase } from './supabase'
import type { TabulationRow } from './excel'

/**
 * Class tabulation rows with subject-wise marks joined from
 * result_subjects.
 *
 * Publishing writes one result_subjects row per combined subject
 * (Bangla 1st + 2nd papers together), keyed by the group's first
 * paper. Sections do not all take the same subjects — Agriculture
 * belongs to Section A, Home Economics to Section B (migration
 * 0020) — so rows are aligned to the union of subjects across the
 * class: a subject a student does not take stays blank (obtained
 * null), never a zero, and never shifts another subject's mark into
 * its column. Absence is read from the marks themselves, because
 * result_subjects stores an absent subject as 0/F like a scored zero.
 */

export interface TabulationResult {
  id: string
  enrollmentId: string
  roll: number
  section: string
  name: string
  studentCode: string
  group: string
  total: number
  gpa: number | null
  merit: number | null
  passed: boolean
  // Workflow status (published, locked…). Optional for fixtures.
  status?: string
}

export interface TabulationResultSubject {
  resultId: string
  obtained: number | null
  grade: string | null
  // The representative subject of the combined group (its first paper).
  code: string
  name: string
  combinedCode: string | null
  combinedName: string | null
}

export interface TabulationAbsentMark {
  enrollmentId: string
  // Group key of the absent paper: combined_code, or the subject code
  // for a subject that stands alone.
  groupKey: string
}

function groupKey(code: string, combinedCode: string | null): string {
  return combinedCode?.trim() ? combinedCode.trim() : code
}

/**
 * Build aligned tabulation rows from published results. Pure: the
 * pages fetch the three inputs, this joins them. Subjects are
 * ordered by their representative paper's code — the same order
 * publishing writes them in (order by min(s.code)) — so the sheet
 * matches the report cards. Rows sort by section, then roll.
 */
export function buildTabulationRows(
  results: TabulationResult[],
  resultSubjects: TabulationResultSubject[],
  absentMarks: TabulationAbsentMark[] = [],
): TabulationRow[] {
  const subjectsByKey = new Map<string, { name: string; order: string }>()
  const byResult = new Map<string, Map<string, TabulationResultSubject>>()
  resultSubjects.forEach((rs) => {
    const key = groupKey(rs.code, rs.combinedCode)
    if (!subjectsByKey.has(key)) {
      subjectsByKey.set(key, { name: rs.combinedName?.trim() ? rs.combinedName.trim() : rs.name, order: rs.code })
    }
    if (!byResult.has(rs.resultId)) byResult.set(rs.resultId, new Map())
    byResult.get(rs.resultId)!.set(key, rs)
  })
  const orderedKeys = [...subjectsByKey.entries()]
    .sort((a, b) => a[1].order.localeCompare(b[1].order))
    .map(([key]) => key)

  const absentByEnrollment = new Map<string, Set<string>>()
  absentMarks.forEach((m) => {
    if (!absentByEnrollment.has(m.enrollmentId)) absentByEnrollment.set(m.enrollmentId, new Set())
    absentByEnrollment.get(m.enrollmentId)!.add(m.groupKey)
  })

  return results
    .map((r) => ({
      roll: r.roll,
      section: r.section,
      name: r.name,
      studentCode: r.studentCode,
      group: r.group,
      subjects: orderedKeys.map((key) => {
        const rs = byResult.get(r.id)?.get(key)
        return {
          name: subjectsByKey.get(key)!.name,
          obtained: rs ? rs.obtained : null,
          grade: rs?.grade ?? '',
          absent: absentByEnrollment.get(r.enrollmentId)?.has(key) ?? false,
        }
      }),
      total: r.total,
      gpa: r.gpa,
      merit: r.merit,
      status: r.passed ? 'Pass' : 'Fail',
      resultStatus: r.status ?? '',
    }))
    .sort((a, b) => a.section.localeCompare(b.section) || a.roll - b.roll)
}

async function pageAll<T>(make: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await make(from, from + 999)
    if (error) throw new Error(error.message)
    out.push(...(data ?? []))
    if (!data || data.length < 1000) return out
  }
}

/**
 * Load one exam + class tabulation from Supabase: results, their
 * subject-wise rows, and absent marks. Shared by the Tabulation page
 * and the Excel exports so both always show the same sheet.
 */
export async function loadTabulationRows(examId: string, classId: string): Promise<TabulationRow[]> {
  const { data, error: err } = await supabase.from('results')
    .select('id,enrollment_id,total_marks,gpa,passed,status,merit_position,enrollments!inner(roll_number,class_id,students(full_name,student_code),sections(name),groups(name))')
    .eq('exam_id', examId).eq('enrollments.class_id', classId)
  if (err) throw new Error(err.message)
  type ResultRow = {
    id: string; enrollment_id: string; total_marks: number; gpa: number | null; passed: boolean; status: string; merit_position: number | null
    enrollments: { roll_number: number; students: { full_name: string; student_code: string }; sections: { name: string } | null; groups: { name: string } | null }
  }
  const results: TabulationResult[] = ((data ?? []) as unknown as ResultRow[]).map((r) => ({
    id: r.id,
    enrollmentId: r.enrollment_id,
    roll: r.enrollments.roll_number,
    section: r.enrollments.sections?.name ?? '',
    name: r.enrollments.students.full_name,
    studentCode: r.enrollments.students.student_code,
    group: r.enrollments.groups?.name ?? '',
    total: Number(r.total_marks),
    gpa: r.gpa === null ? null : Number(r.gpa),
    merit: r.merit_position,
    passed: r.passed,
    status: r.status,
  }))
  if (!results.length) return []

  const resultIds = results.map((r) => r.id)
  type RsRow = { result_id: string; obtained: number | null; grade: string | null; subjects: { code: string; name: string; combined_code: string | null; combined_name: string | null } | null }
  const rsRows = await pageAll<RsRow>((from, to) => supabase.from('result_subjects')
    .select('result_id,obtained,grade,subjects(code,name,combined_code,combined_name)')
    .in('result_id', resultIds).range(from, to) as never)
  const resultSubjects: TabulationResultSubject[] = rsRows
    .filter((rs) => rs.subjects)
    .map((rs) => ({
      resultId: rs.result_id,
      obtained: rs.obtained === null ? null : Number(rs.obtained),
      grade: rs.grade,
      code: rs.subjects!.code,
      name: rs.subjects!.name,
      combinedCode: rs.subjects!.combined_code,
      combinedName: rs.subjects!.combined_name,
    }))

  // Absence lives on the marks: any absent paper makes its combined
  // subject absent on the sheet.
  const { data: esData, error: esErr } = await supabase.from('exam_subjects')
    .select('id,subjects(code,combined_code)').eq('exam_id', examId)
  if (esErr) throw new Error(esErr.message)
  type EsRow = { id: string; subjects: { code: string; combined_code: string | null } | null }
  const groupByExamSubject = new Map<string, string>()
  ;((esData ?? []) as unknown as EsRow[]).forEach((es) => {
    if (es.subjects) groupByExamSubject.set(es.id, groupKey(es.subjects.code, es.subjects.combined_code))
  })
  const enrollmentIds = new Set(results.map((r) => r.enrollmentId))
  type MarkRow = { enrollment_id: string; exam_subject_id: string; is_absent: boolean }
  const markRows = groupByExamSubject.size
    ? await pageAll<MarkRow>((from, to) => supabase.from('marks')
      .select('enrollment_id,exam_subject_id,is_absent')
      .in('exam_subject_id', [...groupByExamSubject.keys()]).eq('is_absent', true).range(from, to) as never)
    : []
  const absentMarks: TabulationAbsentMark[] = markRows
    .filter((m) => enrollmentIds.has(m.enrollment_id))
    .map((m) => ({ enrollmentId: m.enrollment_id, groupKey: groupByExamSubject.get(m.exam_subject_id)! }))

  return buildTabulationRows(results, resultSubjects, absentMarks)
}
