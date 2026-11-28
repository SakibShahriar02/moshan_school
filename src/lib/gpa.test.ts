import { describe, it, expect } from 'vitest'
import { gradeForPercent, calculateResult, meritRank } from './gpa'

const req = (obtained: number | null, full = 100, isAbsent = false) => ({
  subjectId: 's1', subjectName: 'Bangla', obtained, fullMarks: full, isOptional: false, isAbsent,
})
const opt = (obtained: number | null, full = 100) => ({
  subjectId: 's2', subjectName: 'Higher Math', obtained, fullMarks: full, isOptional: true, isAbsent: false,
})

describe('gradeForPercent boundaries', () => {
  it('80 is A+, 79.99 is A', () => {
    expect(gradeForPercent(80)).toEqual({ letter: 'A+', point: 5 })
    expect(gradeForPercent(79.99)).toEqual({ letter: 'A', point: 4 })
  })
  it('33 is D, 32.99 is F', () => {
    expect(gradeForPercent(33)).toEqual({ letter: 'D', point: 1 })
    expect(gradeForPercent(32.99)).toEqual({ letter: 'F', point: 0 })
  })
})

describe('calculateResult', () => {
  it('any required-subject fail => GPA 0 and Fail', () => {
    const r = calculateResult([req(90), req(20)])
    expect(r.gpa).toBe(0)
    expect(r.passed).toBe(false)
  })
  it('optional bonus capped at 5.00', () => {
    const r = calculateResult([req(85), opt(95)]) // req 5.0 + bonus 3.0 => capped 5
    expect(r.gpa).toBe(5)
    expect(r.passed).toBe(true)
  })
  it('optional failure alone does not fail', () => {
    const r = calculateResult([req(75), opt(10)])
    expect(r.passed).toBe(true)
    expect(r.gpa).toBe(4)
  })
  it('absent counts as F, missing marks make result incomplete', () => {
    const absent = calculateResult([req(null, 100, true)])
    expect(absent.subjects[0].grade.letter).toBe('F')
    const missing = calculateResult([req(null)])
    expect(missing.complete).toBe(false)
    expect(missing.passed).toBe(false)
  })
  it('zero marks are distinct from missing marks', () => {
    const zero = calculateResult([req(0)])
    expect(zero.complete).toBe(true)
    expect(zero.subjects[0].obtained).toBe(0)
    expect(zero.subjects[0].grade.letter).toBe('F')
  })
})

describe('meritRank', () => {
  it('ties share a rank and next rank skips', () => {
    const ranks = meritRank([
      { enrollmentId: 'a', total: 500, passed: true },
      { enrollmentId: 'b', total: 500, passed: true },
      { enrollmentId: 'c', total: 480, passed: true },
      { enrollmentId: 'd', total: 490, passed: false },
    ])
    expect(ranks.get('a')).toBe(1)
    expect(ranks.get('b')).toBe(1)
    expect(ranks.get('c')).toBe(3)
    expect(ranks.has('d')).toBe(false)
  })
})
