import { describe, expect, it } from 'vitest'
import { meritMatrix, parseStudentRows, type TabulationRow } from './excel'

const rows: TabulationRow[] = [
  { roll: 1, section: 'A', name: 'Boy One', studentCode: 'MHS101', group: 'General', subjects: [], total: 545, gpa: 3.5, merit: 2, status: 'Pass' },
  { roll: 2, section: 'B', name: 'Samira Khatun', studentCode: 'MHS002', group: 'General', subjects: [], total: 652, gpa: 4.44, merit: 1, status: 'Pass' },
  { roll: 1, section: 'B', name: 'Girl One', studentCode: 'MHS201', group: 'General', subjects: [], total: 300, gpa: 0, merit: null, status: 'Fail' },
]

describe('meritMatrix', () => {
  it('includes the Section column so two roll-1 students stay distinguishable', () => {
    const m = meritMatrix(rows)
    expect(m[0]).toEqual(['Merit', 'Roll', 'Section', 'Student ID', 'Name', 'Group', 'Total', 'GPA', 'Result'])
    expect(m[1]).toEqual([1, 2, 'B', 'MHS002', 'Samira Khatun', 'General', 652, 4.44, 'Pass'])
    expect(m[2]).toEqual([2, 1, 'A', 'MHS101', 'Boy One', 'General', 545, 3.5, 'Pass'])
  })

  it('excludes students without a merit rank (failed students)', () => {
    const m = meritMatrix(rows)
    expect(m).toHaveLength(3) // header + 2 ranked rows
    expect(m.flat()).not.toContain('MHS201')
  })
})

describe('parseStudentRows', () => {
  it('parses gender and keeps the section from the file', () => {
    const { valid, errors } = parseStudentRows([
      { student_code: 'MHS301', name: 'Test Girl', class_name: 'Class 8', section: 'B', group: 'General', roll: 5, gender: 'female' },
    ])
    expect(errors).toEqual([])
    expect(valid[0].gender).toBe('Female')
    expect(valid[0].section).toBe('B')
  })

  it('requires a section instead of silently defaulting to A', () => {
    const { valid, errors } = parseStudentRows([
      { student_code: 'MHS302', name: 'No Section', class_name: 'Class 8', roll: 6 },
    ])
    expect(valid).toEqual([])
    expect(errors.some((e) => e.field === 'section')).toBe(true)
  })

  it('rejects an unknown gender value', () => {
    const { valid, errors } = parseStudentRows([
      { student_code: 'MHS303', name: 'Bad Gender', class_name: 'Class 8', section: 'A', roll: 7, gender: 'F' },
    ])
    expect(valid).toEqual([])
    expect(errors.some((e) => e.field === 'gender')).toBe(true)
  })
})
