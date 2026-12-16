import { writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { crc32, createZipBlob } from './zip'
import { rowsToInsertSql, sqlValue } from './backup'

describe('crc32', () => {
  it('matches the standard check value', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926)
  })
})

describe('createZipBlob', () => {
  it('produces a readable zip with stored contents intact', async () => {
    const enc = new TextEncoder()
    const blob = createZipBlob([
      { name: 'data/students.json', data: enc.encode('[{"name":"মশান"}]') },
      { name: 'restore-data.sql', data: enc.encode("insert into t values ('O''Brien');") },
    ], new Date(2026, 11, 14, 23, 50, 0))
    const buf = Buffer.from(await blob.arrayBuffer())
    writeFileSync('/tmp/mosan-sample.zip', buf)
    expect(buf.readUInt32LE(0)).toBe(0x04034b50) // local header
    expect(buf.readUInt32LE(buf.length - 22)).toBe(0x06054b50) // end record
    expect(buf.readUInt16LE(buf.length - 22 + 10)).toBe(2) // file count
    const text = buf.toString('utf8')
    expect(text).toContain('data/students.json')
    expect(text).toContain('মশান')
    expect(text).toContain("O''Brien")
  })
})

describe('sqlValue', () => {
  it('escapes strings, jsonb, booleans and nulls', () => {
    expect(sqlValue("O'Brien")).toBe("'O''Brien'")
    expect(sqlValue(null)).toBe('NULL')
    expect(sqlValue(true)).toBe('true')
    expect(sqlValue(42.5)).toBe('42.5')
    expect(sqlValue({ cq: 70 })).toBe('\'{"cq":70}\'::jsonb')
  })
})

describe('restore SQL sample (verified against local Postgres)', () => {
  it('writes a restore file covering FK order, jsonb, Bengali and generated columns', () => {
    const parts = [
      rowsToInsertSql('academic_years', [{ id: '11111111-1111-1111-1111-111111111111', name: '2026', is_current: true, created_at: '2026-01-01T00:00:00Z' }]),
      rowsToInsertSql('classes', [{ id: '22222222-2222-2222-2222-222222222222', name: 'Class 8', level: 8 }]),
      rowsToInsertSql('sections', [{ id: '33333333-3333-3333-3333-333333333333', class_id: '22222222-2222-2222-2222-222222222222', name: 'B' }]),
      rowsToInsertSql('groups', [{ id: '44444444-4444-4444-4444-444444444444', name: 'General' }]),
      rowsToInsertSql('subjects', [{ id: '55555555-5555-5555-5555-555555555555', name: 'Mathematics', name_bn: 'গণিত', code: 'MAT8', class_level: 8, full_marks: 100, is_optional: false, combined_code: '', combined_name: '', combined_name_bn: '' }]),
      rowsToInsertSql('subject_sections', [{ subject_id: '55555555-5555-5555-5555-555555555555', section_id: '33333333-3333-3333-3333-333333333333' }]),
      rowsToInsertSql('exams', [{ id: '66666666-6666-6666-6666-666666666666', academic_year_id: '11111111-1111-1111-1111-111111111111', name: 'Pre-selection Examination', status: 'active' }]),
      rowsToInsertSql('exam_subjects', [{ id: '77777777-7777-7777-7777-777777777777', exam_id: '66666666-6666-6666-6666-666666666666', subject_id: '55555555-5555-5555-5555-555555555555', components: { cq: 70, mcq: 30, practical: 0, written: 0 }, pass_mark: 33, pass_marks: { cq: 23, mcq: 10 }, enforce_component_pass: true }]),
      rowsToInsertSql('students', [{ id: '88888888-8888-8888-8888-888888888888', student_code: 'MHS002', full_name: "Mst. Samira O'Brien", gender: 'Female', guardian_name: 'Karim', guardian_phone: '01700000000' }]),
      rowsToInsertSql('enrollments', [{ id: '99999999-9999-9999-9999-999999999999', student_id: '88888888-8888-8888-8888-888888888888', academic_year_id: '11111111-1111-1111-1111-111111111111', class_id: '22222222-2222-2222-2222-222222222222', section_id: '33333333-3333-3333-3333-333333333333', group_id: '44444444-4444-4444-4444-444444444444', roll_number: 2 }]),
      rowsToInsertSql('marks', [{ id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', enrollment_id: '99999999-9999-9999-9999-999999999999', exam_subject_id: '77777777-7777-7777-7777-777777777777', cq: 50, mcq: 17, practical: null, written: null, total: 67, is_absent: false, status: 'approved', entered_by: null }], ['total']),
    ]
    writeFileSync('/tmp/restore-sample.sql', parts.join('\n'))
    expect(parts.join('\n')).toContain('গণিত')
  })
})

describe('rowsToInsertSql', () => {
  it('excludes generated columns and skips conflicts', () => {
    const sql = rowsToInsertSql('marks', [{ id: 'x', cq: 50, total: 50 }], ['total'])
    expect(sql).toContain('insert into marks (id, cq)')
    expect(sql).toContain('on conflict do nothing')
    expect(sql).not.toContain('total')
  })
  it('notes empty tables', () => {
    expect(rowsToInsertSql('students', [])).toContain('no rows')
  })
})
