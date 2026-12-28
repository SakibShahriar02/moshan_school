import { describe, expect, it } from 'vitest'
import { buildTabulationRows, type TabulationResult, type TabulationResultSubject } from './tabulation'
import { tabulationMatrix } from './excel'

const results: TabulationResult[] = [
  { id: 'r-samira', enrollmentId: 'e-samira', roll: 2, section: 'B', name: 'Samira Khatun', studentCode: 'MHS002', group: 'General', total: 652, gpa: 4.44, merit: 1, passed: true, status: 'locked' },
  { id: 'r-boy', enrollmentId: 'e-boy', roll: 1, section: 'A', name: 'Boy One', studentCode: 'MHS101', group: 'General', total: 545, gpa: 3.5, merit: 2, passed: true },
  { id: 'r-absent', enrollmentId: 'e-absent', roll: 3, section: 'A', name: 'Absent Boy', studentCode: 'MHS103', group: 'General', total: 343, gpa: 0, merit: 3, passed: false },
]

function rs(resultId: string, code: string, name: string, obtained: number, grade: string, combinedCode: string | null = null, combinedName: string | null = null): TabulationResultSubject {
  return { resultId, obtained, grade, code, name, combinedCode, combinedName }
}

const resultSubjects: TabulationResultSubject[] = [
  // Samira (Section B): Home Economics, no Agriculture. Sums to 652.
  rs('r-samira', 'BAN1', 'Bangla 1st Paper', 140, 'A', 'BAN', 'Bangla'),
  rs('r-samira', 'ENG1', 'English 1st Paper', 135, 'A', 'ENG', 'English'),
  rs('r-samira', 'MAT8', 'Mathematics', 88, 'A+'),
  rs('r-samira', 'SCI8', 'Science', 82, 'A+'),
  rs('r-samira', 'BGS8', 'Bangladesh and Global Studies', 74, 'A'),
  rs('r-samira', 'REL8', 'Religion', 68, 'A-'),
  rs('r-samira', 'ICT8', 'Information and Communication Technology', 42, 'A+'),
  rs('r-samira', 'HEC8', 'Home Economics', 23, 'C'),
  // Boy (Section A): Agriculture, no Home Economics. Sums to 545.
  rs('r-boy', 'BAN1', 'Bangla 1st Paper', 120, 'A-', 'BAN', 'Bangla'),
  rs('r-boy', 'ENG1', 'English 1st Paper', 110, 'B', 'ENG', 'English'),
  rs('r-boy', 'MAT8', 'Mathematics', 70, 'A'),
  rs('r-boy', 'SCI8', 'Science', 65, 'A-'),
  rs('r-boy', 'BGS8', 'Bangladesh and Global Studies', 60, 'A-'),
  rs('r-boy', 'REL8', 'Religion', 55, 'B'),
  rs('r-boy', 'ICT8', 'Information and Communication Technology', 35, 'A'),
  rs('r-boy', 'AGR8', 'Agriculture', 30, 'A-'),
  // Absent boy: Mathematics absent (stored 0/F), failed — merit 3 under
  // 0023 (passed students ranked first, then failed by total).
  rs('r-absent', 'BAN1', 'Bangla 1st Paper', 90, 'C', 'BAN', 'Bangla'),
  rs('r-absent', 'ENG1', 'English 1st Paper', 80, 'C', 'ENG', 'English'),
  rs('r-absent', 'MAT8', 'Mathematics', 0, 'F'),
  rs('r-absent', 'SCI8', 'Science', 50, 'B'),
  rs('r-absent', 'BGS8', 'Bangladesh and Global Studies', 45, 'C'),
  rs('r-absent', 'REL8', 'Religion', 40, 'C'),
  rs('r-absent', 'ICT8', 'Information and Communication Technology', 20, 'C'),
  rs('r-absent', 'AGR8', 'Agriculture', 18, 'D'),
]

const rows = buildTabulationRows(results, resultSubjects, [{ enrollmentId: 'e-absent', groupKey: 'MAT8' }])

describe('buildTabulationRows', () => {
  it('aligns both sections to one subject union, ordered like publishing', () => {
    expect(rows.map((r) => r.studentCode)).toEqual(['MHS101', 'MHS103', 'MHS002'])
    expect(rows[0].subjects.map((s) => s.name)).toEqual([
      'Agriculture', 'Bangla', 'Bangladesh and Global Studies', 'English',
      'Home Economics', 'Information and Communication Technology', 'Mathematics', 'Religion', 'Science',
    ])
    rows.forEach((r) => expect(r.subjects).toHaveLength(9))
  })

  it('leaves the other section subject blank, never zero', () => {
    const samira = rows.find((r) => r.studentCode === 'MHS002')!
    const boy = rows.find((r) => r.studentCode === 'MHS101')!
    expect(samira.subjects.find((s) => s.name === 'Agriculture')).toMatchObject({ obtained: null, grade: '', absent: false })
    expect(samira.subjects.find((s) => s.name === 'Home Economics')).toMatchObject({ obtained: 23, grade: 'C' })
    expect(boy.subjects.find((s) => s.name === 'Home Economics')).toMatchObject({ obtained: null, grade: '' })
    expect(boy.subjects.find((s) => s.name === 'Agriculture')).toMatchObject({ obtained: 30, grade: 'A-' })
  })

  it('subject marks sum to each published total', () => {
    rows.forEach((r) => {
      const sum = r.subjects.reduce((acc, s) => acc + (s.obtained ?? 0), 0)
      expect(sum).toBe(r.total)
    })
  })

  it('carries the workflow status apart from the Pass/Fail outcome', () => {
    const samira = rows.find((r) => r.studentCode === 'MHS002')!
    expect(samira.status).toBe('Pass')
    expect(samira.resultStatus).toBe('locked')
    // Fixtures without a workflow status stay blank, never Pass/Fail.
    const boy = rows.find((r) => r.studentCode === 'MHS101')!
    expect(boy.resultStatus).toBe('')
  })

  it('marks absence from the marks, and carries the failed merit rank', () => {
    const absent = rows.find((r) => r.studentCode === 'MHS103')!
    expect(absent.subjects.find((s) => s.name === 'Mathematics')).toMatchObject({ obtained: 0, grade: 'F', absent: true })
    expect(absent.merit).toBe(3)
    expect(absent.status).toBe('Fail')
  })
})

describe('tabulationMatrix', () => {
  const matrix = tabulationMatrix(rows)

  it('puts Section beside Roll and keeps subject columns aligned by name', () => {
    expect(matrix[0].slice(0, 5)).toEqual(['Roll', 'Section', 'Student ID', 'Name', 'Group'])
    const header = matrix[0]
    const agrCol = header.indexOf('Agriculture')
    const hecCol = header.indexOf('Home Economics')
    const matCol = header.indexOf('Mathematics')
    const samiraRow = matrix.find((r) => r[2] === 'MHS002')!
    const boyRow = matrix.find((r) => r[2] === 'MHS101')!
    const absentRow = matrix.find((r) => r[2] === 'MHS103')!
    expect(samiraRow[agrCol]).toBe('')
    expect(samiraRow[hecCol]).toBe(23)
    expect(boyRow[hecCol]).toBe('')
    expect(boyRow[agrCol]).toBe(30)
    expect(absentRow[matCol]).toBe('AB')
    expect(samiraRow[header.indexOf('Total')]).toBe(652)
    expect(absentRow[header.indexOf('Merit')]).toBe(3)
  })

  it('produces no subject columns when no subjects were joined', () => {
    const bare = tabulationMatrix([{ ...rows[0], subjects: [] }])
    expect(bare[0]).toEqual(['Roll', 'Section', 'Student ID', 'Name', 'Group', 'Total', 'GPA', 'Merit', 'Result'])
  })
})
