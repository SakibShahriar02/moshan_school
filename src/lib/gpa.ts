/**
 * Bangladesh standard grading scale (percentage based).
 * 80+ A+ 5.00 | 70-79 A 4.00 | 60-69 A- 3.50 | 50-59 B 3.00
 * 40-49 C 2.00 | 33-39 D 1.00 | <33 F 0.00
 */
export interface Grade { letter: string; point: number }

export function gradeForPercent(pct: number): Grade {
  if (pct >= 80) return { letter: 'A+', point: 5.0 }
  if (pct >= 70) return { letter: 'A', point: 4.0 }
  if (pct >= 60) return { letter: 'A-', point: 3.5 }
  if (pct >= 50) return { letter: 'B', point: 3.0 }
  if (pct >= 40) return { letter: 'C', point: 2.0 }
  if (pct >= 33) return { letter: 'D', point: 1.0 }
  return { letter: 'F', point: 0 }
}

export interface SubjectResultInput {
  subjectId: string
  subjectName: string
  obtained: number | null // null = missing (not entered)
  fullMarks: number
  isOptional: boolean
  isAbsent: boolean
}

export interface SubjectResult {
  subjectId: string
  subjectName: string
  obtained: number | null
  fullMarks: number
  percent: number | null
  grade: Grade
  isOptional: boolean
  isAbsent: boolean
  passed: boolean
}

export interface CalculatedResult {
  subjects: SubjectResult[]
  totalObtained: number
  totalFull: number
  gpa: number
  overallGrade: Grade
  passed: boolean
  complete: boolean // false if any required subject is missing
}

/**
 * Required-subject fail => GPA 0 and overall Fail.
 * Optional (4th) subject: bonus = max(GP - 2, 0); GPA capped at 5.00.
 * Optional failure alone does NOT fail the student.
 * Absent in a required subject counts as F (0 marks entered).
 */
export function calculateResult(inputs: SubjectResultInput[]): CalculatedResult {
  const subjects: SubjectResult[] = inputs.map((s) => {
    const obtained = s.isAbsent ? 0 : s.obtained
    const percent = obtained === null || s.fullMarks <= 0 ? null : (obtained / s.fullMarks) * 100
    const grade = percent === null ? { letter: '—', point: 0 } : gradeForPercent(percent)
    return {
      subjectId: s.subjectId, subjectName: s.subjectName, obtained,
      fullMarks: s.fullMarks, percent, grade, isOptional: s.isOptional,
      isAbsent: s.isAbsent, passed: grade.letter !== 'F' && percent !== null,
    }
  })
  const required = subjects.filter((s) => !s.isOptional)
  const optional = subjects.filter((s) => s.isOptional)
  const complete = required.every((s) => s.obtained !== null)
  const totalObtained = subjects.reduce((a, s) => a + (s.obtained ?? 0), 0)
  const totalFull = subjects.reduce((a, s) => a + s.fullMarks, 0)
  const requiredFailed = required.some((s) => s.grade.letter === 'F')
  const passed = complete && !requiredFailed
  let gpa = 0
  if (passed) {
    const reqPoints = required.reduce((a, s) => a + s.grade.point, 0)
    const bonus = optional.reduce((a, s) => a + Math.max(s.grade.point - 2, 0), 0)
    const denom = required.length || 1
    gpa = Math.min(5, Math.round(((reqPoints + bonus) / denom) * 100) / 100)
  }
  const overallGrade = !passed ? { letter: 'F', point: 0 } : gradeForPercent(gpa * 20)
  return { subjects, totalObtained, totalFull, gpa, overallGrade, passed, complete }
}

/** Merit ranking: passing students only, by total marks desc; ties share a rank. */
export function meritRank(
  rows: { enrollmentId: string; total: number; passed: boolean }[],
): Map<string, number> {
  const ranks = new Map<string, number>()
  const passing = [...rows].filter((r) => r.passed).sort((a, b) => b.total - a.total)
  let rank = 0
  let prevTotal: number | null = null
  passing.forEach((r, i) => {
    if (prevTotal === null || r.total !== prevTotal) rank = i + 1
    ranks.set(r.enrollmentId, rank)
    prevTotal = r.total
  })
  return ranks
}

/** Component validation: each component must be within 0..max; absent overrides. */
export function validateComponents(
  values: Record<string, number | null>,
  maxima: Record<string, number>,
): string[] {
  const errors: string[] = []
  for (const [key, max] of Object.entries(maxima)) {
    const v = values[key]
    if (v === null || v === undefined) continue
    if (typeof v !== 'number' || Number.isNaN(v)) errors.push(`${key}: not a number`)
    else if (v < 0) errors.push(`${key}: below 0`)
    else if (v > max) errors.push(`${key}: ${v} exceeds maximum ${max}`)
  }
  return errors
}
