import { describe, expect, it } from 'vitest'
import { cardPdfFileName, cardZipFileName, sanitizeFileName } from './cardPdf'

describe('cardPdfFileName', () => {
  it('names the PDF by student, roll, section, exam and year', () => {
    expect(cardPdfFileName({ studentName: 'Samira Khatun', roll: 2, sectionName: 'B', examName: 'Pre-selection Examination', examYear: '2026' }))
      .toBe('Samira Khatun - Roll 02 - Section B - Pre-selection Examination 2026.pdf')
  })

  it('keeps two same-name students in different sections apart', () => {
    const a = cardPdfFileName({ studentName: 'Md. Sakib', roll: 1, sectionName: 'A', examName: 'Annual Examination', examYear: '2026' })
    const b = cardPdfFileName({ studentName: 'Md. Sakib', roll: 1, sectionName: 'B', examName: 'Annual Examination', examYear: '2026' })
    expect(a).not.toBe(b)
  })

  it('omits the year cleanly when unknown', () => {
    expect(cardPdfFileName({ studentName: 'A B', roll: 12, sectionName: 'A', examName: 'Midterm' }))
      .toBe('A B - Roll 12 - Section A - Midterm.pdf')
  })
})

describe('sanitizeFileName / cardZipFileName', () => {
  it('replaces characters file systems reject', () => {
    expect(sanitizeFileName('A/B: C*D?')).toBe('A-B- C-D-')
  })

  it('names the zip by exam, year and filter scope', () => {
    expect(cardZipFileName('Pre-selection Examination', '2026', 'Class 8', 'A'))
      .toBe('Report Cards - Pre-selection Examination 2026 - Class 8 - Section A.zip')
    expect(cardZipFileName('Pre-selection Examination', '2026', '', ''))
      .toBe('Report Cards - Pre-selection Examination 2026 - All classes - All sections.zip')
  })
})
