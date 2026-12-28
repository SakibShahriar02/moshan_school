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

  it('leads with section and merit rank so an extracted folder sorts in merit order', () => {
    expect(cardPdfFileName({ studentName: 'Samira Khatun', roll: 2, sectionName: 'B', examName: 'Annual Examination', examYear: '2026', meritPosition: 1 }))
      .toBe('B-01 - Samira Khatun - Roll 02 - Section B - Annual Examination 2026.pdf')
    const names = [
      cardPdfFileName({ studentName: 'Zara', roll: 9, sectionName: 'B', examName: 'Annual Examination', examYear: '2026', meritPosition: 3 }),
      cardPdfFileName({ studentName: 'Afsana', roll: 5, sectionName: 'B', examName: 'Annual Examination', examYear: '2026', meritPosition: 16 }),
      cardPdfFileName({ studentName: 'Samira', roll: 2, sectionName: 'B', examName: 'Annual Examination', examYear: '2026', meritPosition: 1 }),
      cardPdfFileName({ studentName: 'Mimi', roll: 7, sectionName: 'A', examName: 'Annual Examination', examYear: '2026', meritPosition: 2 }),
      cardPdfFileName({ studentName: 'Nusrat', roll: 11, sectionName: 'B', examName: 'Annual Examination', examYear: '2026', meritPosition: null }),
    ]
    expect([...names].sort()).toEqual([
      'A-02 - Mimi - Roll 07 - Section A - Annual Examination 2026.pdf',
      'B-01 - Samira - Roll 02 - Section B - Annual Examination 2026.pdf',
      'B-03 - Zara - Roll 09 - Section B - Annual Examination 2026.pdf',
      'B-16 - Afsana - Roll 05 - Section B - Annual Examination 2026.pdf',
      'B-ZZ - Nusrat - Roll 11 - Section B - Annual Examination 2026.pdf',
    ])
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
