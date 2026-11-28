/** Marks validation shared by frontend and (mirrored in SQL) backend. */
export type MarkStatus = 'entered' | 'absent' | 'missing'

export function classifyMark(obtained: number | null, isAbsent: boolean): MarkStatus {
  if (isAbsent) return 'absent'
  if (obtained === null || obtained === undefined) return 'missing'
  return 'entered'
}

export function validateMark(value: number | null, max: number, isAbsent: boolean): string | null {
  if (isAbsent) return null
  if (value === null || value === undefined) return null // missing is allowed as draft, not as submitted
  if (Number.isNaN(value)) return 'Not a number'
  if (value < 0) return 'Marks cannot be negative'
  if (value > max) return `Exceeds maximum ${max}`
  return null
}

export function isValidStudentCode(code: string): boolean {
  return /^MHS\d{3}$/.test(code.trim().toUpperCase())
}
