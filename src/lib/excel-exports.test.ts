import { describe, expect, it } from 'vitest'
import { meritMatrix, parseStudentRows, type TabulationRow } from './excel'

// Section-wise merit (0024): each section has its own rank 1.
const rows: TabulationRow[] = [
  { roll: 1, section: 'A', name: 'Boy One', studentCode: 'MHS101', group: 'General', subjects: [], total: 545, gpa: 3.5, merit: 1, status: 'Pass' },
  { roll: 2, section: 'B', name: 'Samira Khatun', studentCode: 'MHS002', group: 'General', subjects: [], total: 652, gpa: 4.44, merit: 1, status: 'Pass' },
  { roll: 1, section: 'B', name: 'Girl One', studentCode: 'MHS201', group: 'General', subjects: [], total: 300, gpa: 0, merit: 2, status: 'Fail' },
]

describe('meritMatrix', () => {
  it('groups by section (0024) with the Section column, rank order inside', () => {
    const m = meritMatrix(rows)
    expect(m[0]).toEqual(['Merit', 'Roll', 'Section', 'Student ID', 'Name', 'Group', 'Total', 'GPA', 'Result'])
    expect(m[1]).toEqual([1, 1, 'A', 'MHS101', 'Boy One', 'General', 545, 3.5, 'Pass'])
    expect(m[2]).toEqual([1, 2, 'B', 'MHS002', 'Samira Khatun', 'General', 652, 4.44, 'Pass'])
  })

  it('keeps failed students ranked after passed ones in their section (0023/0024), and drops only unranked rows', () => {
    const m = meritMatrix(rows)
    expect(m).toHaveLength(4) // header + 3 ranked rows
    expect(m[3]).toEqual([2, 1, 'B', 'MHS201', 'Girl One', 'General', 300, 0, 'Fail'])
    const withUnranked = meritMatrix([...rows, { ...rows[2], studentCode: 'MHS202', merit: null }])
    expect(withUnranked).toHaveLength(4)
    expect(withUnranked.flat()).not.toContain('MHS202')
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
