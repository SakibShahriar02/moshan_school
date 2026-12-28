import ExcelJS from 'exceljs'
import { isValidStudentCode } from './validation'

export interface TabulationRow {
  roll: number; name: string; studentCode: string; group: string
  // Section name (e.g. 'A'). Rolls restart at 1 in every section, so a
  // class tabulation needs the section to tell two roll-1 students apart.
  section: string
  subjects: { name: string; obtained: number | null; grade: string; absent: boolean }[]
  total: number; gpa: number | null; merit: number | null; status: string
  // The result's workflow status (published, locked…), kept apart
  // from `status` above, which is the Pass/Fail outcome. Optional so
  // export fixtures built before it existed stay valid.
  resultStatus?: string
}

function styleHeader(row: ExcelJS.Row) {
  row.eachCell((c) => {
    c.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F2A44' } }
    c.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true }
    c.border = { top: { style: 'thin' }, bottom: { style: 'thin' }, left: { style: 'thin' }, right: { style: 'thin' } }
  })
}
function titleBlock(ws: ExcelJS.Worksheet, school: string, title: string, meta: string) {
  ws.mergeCells('A1:H1'); const a = ws.getCell('A1'); a.value = school; a.font = { bold: true, size: 16, color: { argb: 'FF0F2A44' } }; a.alignment = { horizontal: 'center' }
  ws.mergeCells('A2:H2'); const b = ws.getCell('A2'); b.value = title; b.font = { bold: true, size: 13 }; b.alignment = { horizontal: 'center' }
  ws.mergeCells('A3:H3'); const c = ws.getCell('A3'); c.value = meta; c.font = { size: 11 }; c.alignment = { horizontal: 'center' }
}
async function download(wb: ExcelJS.Workbook, filename: string) {
  const buf = await wb.xlsx.writeBuffer()
  const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob); a.download = filename; a.click()
  URL.revokeObjectURL(a.href)
}

/**
 * The tabulation sheet as a plain matrix (header row first), so the
 * export shape can be unit-tested without a browser download.
 * Subject columns are the union of every row's subjects, matched by
 * name: sections do not all take the same subjects (Agriculture for
 * Section A, Home Economics for Section B), so a subject a student
 * does not take stays blank instead of shifting into another column.
 */
export function tabulationMatrix(rows: TabulationRow[]): (string | number)[][] {
  const subjects: string[] = []
  rows.forEach((r) => r.subjects.forEach((s) => { if (!subjects.includes(s.name)) subjects.push(s.name) }))
  const header = ['Roll', 'Section', 'Student ID', 'Name', 'Group', ...subjects.flatMap((s) => [s, `${s} Grade`]), 'Total', 'GPA', 'Merit', 'Result']
  const body = rows.map((r) => {
    const byName = new Map(r.subjects.map((s) => [s.name, s]))
    return [r.roll, r.section, r.studentCode, r.name, r.group,
      ...subjects.flatMap((name) => {
        const s = byName.get(name)
        if (!s) return ['', '']
        return [s.absent ? 'AB' : s.obtained ?? '', s.grade]
      }),
      r.total, r.gpa ?? '', r.merit ?? '', r.status]
  })
  return [header, ...body]
}

export async function exportTabulation(rows: TabulationRow[], school: string, meta: string, filename: string) {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Tabulation')
  titleBlock(ws, school, 'Tabulation Sheet', meta)
  const matrix = tabulationMatrix(rows)
  ws.addRow([])
  matrix.forEach((row) => ws.addRow(row))
  styleHeader(ws.getRow(5))
  ws.columns.forEach((c) => { c.width = 14 })
  ws.getColumn(4).width = 24
  await download(wb, filename)
}

/** The merit list as a plain matrix (header row first), unit-testable
 *  like tabulationMatrix. Section is included: rolls restart at 1 in
 *  every section, so Roll alone cannot identify a student. */
export function meritMatrix(rows: TabulationRow[]): (string | number)[][] {
  const header = ['Merit', 'Roll', 'Section', 'Student ID', 'Name', 'Group', 'Total', 'GPA', 'Result']
  // Merit is section-wise (0024): group the list by section, rank order inside.
  const body = rows.filter((r) => r.merit !== null).sort((a, b) => a.section.localeCompare(b.section) || (a.merit ?? 0) - (b.merit ?? 0))
    .map((r) => [r.merit ?? '', r.roll, r.section, r.studentCode, r.name, r.group, r.total, r.gpa ?? '', r.status])
  return [header, ...body]
}

export async function exportMeritList(rows: TabulationRow[], school: string, meta: string, filename: string) {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Merit List')
  titleBlock(ws, school, 'Merit List', meta)
  ws.addRow([])
  const matrix = meritMatrix(rows)
  matrix.forEach((row) => ws.addRow(row))
  styleHeader(ws.getRow(5))
  ws.columns.forEach((c) => { c.width = 16 }); ws.getColumn(5).width = 26
  await download(wb, filename)
}

export async function exportStudentDB(students: Record<string, unknown>[], filename: string) {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Students')
  const keys = Object.keys(students[0] ?? { student_code: '', name: '', class: '', section: '', group: '', roll: '' })
  const hr = ws.addRow(keys.map((k) => k.replace(/_/g, ' ').toUpperCase()))
  styleHeader(hr)
  students.forEach((s) => ws.addRow(keys.map((k) => (s[k] as string | number | null) ?? '')))
  ws.columns.forEach((c) => { c.width = 18 })
  await download(wb, filename)
}

export async function exportSubjectMarks(
  rows: { roll: number; name: string; studentCode: string; cq: number | null; mcq: number | null; practical: number | null; written: number | null; total: number | null; grade: string; absent: boolean }[],
  school: string, subject: string, meta: string, filename: string,
) {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Subject Marks')
  titleBlock(ws, school, `Subject-wise Marks — ${subject}`, meta)
  ws.addRow([])
  const hr = ws.addRow(['Roll', 'Student ID', 'Name', 'CQ', 'MCQ', 'Practical', 'Written', 'Total', 'Grade'])
  styleHeader(hr)
  rows.forEach((r) => ws.addRow([r.roll, r.studentCode, r.name, r.absent ? 'AB' : r.cq ?? '', r.mcq ?? '', r.practical ?? '', r.written ?? '', r.absent ? 'AB' : r.total ?? '', r.grade]))
  ws.columns.forEach((c) => { c.width = 15 }); ws.getColumn(3).width = 26
  await download(wb, filename)
}

export async function exportMarksheet(row: TabulationRow, school: string, meta: string, filename: string) {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Marksheet')
  titleBlock(ws, school, 'Individual Marksheet', meta)
  ws.addRow([]); ws.addRow(['Student', row.name]); ws.addRow(['Student ID', row.studentCode]); ws.addRow(['Section', row.section]); ws.addRow(['Roll', row.roll]); ws.addRow(['Group', row.group])
  ws.addRow([])
  const hr = ws.addRow(['Subject', 'Marks', 'Grade']); styleHeader(hr)
  row.subjects.forEach((s) => ws.addRow([s.name, s.absent ? 'AB' : s.obtained ?? '', s.grade]))
  ws.addRow([]); ws.addRow(['Total', row.total]); ws.addRow(['GPA', row.gpa ?? '']); ws.addRow(['Merit Position', row.merit ?? '']); ws.addRow(['Result', row.status])
  ws.columns.forEach((c) => { c.width = 20 })
  await download(wb, filename)
}

/* ---------- Import parsing with validation + duplicate detection ---------- */
export interface ImportError { row: number; field: string; message: string }
export interface StudentImportRow { student_code: string; name: string; class_name: string; section: string; group: string; roll: number; gender?: string; date_of_birth?: string }
export interface MarksSubjectConfig {
  code: string; name: string; examSubjectId: string
  components: Record<string, number>
}
export interface WideMarkCell {
  examSubjectId: string; subjectCode: string
  cq: number | null; mcq: number | null; practical: number | null; written: number | null
  is_absent: boolean
}
export interface WideMarksRow {
  student_code: string; row: number
  cells: WideMarkCell[]; blankSubjects: string[]
}

export function parseStudentRows(data: Record<string, unknown>[]): { valid: StudentImportRow[]; errors: ImportError[] } {
  const valid: StudentImportRow[] = []
  const errors: ImportError[] = []
  const seen = new Set<string>()
  data.forEach((r, i) => {
    const rowNo = i + 2
    const code = String(r.student_code ?? r['Student ID'] ?? '').trim().toUpperCase()
    const name = String(r.name ?? r.Name ?? '').trim()
    if (!isValidStudentCode(code)) errors.push({ row: rowNo, field: 'student_code', message: `Invalid student code "${code}" (expected MHS###)` })
    else if (seen.has(code)) errors.push({ row: rowNo, field: 'student_code', message: `Duplicate student code "${code}" in file` })
    else seen.add(code)
    if (!name) errors.push({ row: rowNo, field: 'name', message: 'Name is required' })
    const roll = Number(r.roll ?? r.Roll)
    if (!Number.isInteger(roll) || roll < 1) errors.push({ row: rowNo, field: 'roll', message: 'Roll must be a positive integer' })
    // Section must come from the file: defaulting a blank section to 'A'
    // would silently enrol a Section B student into Section A.
    const section = String(r.section ?? r.Section ?? '').trim()
    if (!section) errors.push({ row: rowNo, field: 'section', message: 'Section is required (e.g. A or B)' })
    const genderRaw = String(r.gender ?? r.Gender ?? '').trim()
    const gender = genderRaw ? ['Male', 'Female', 'Other'].find((g) => g.toLowerCase() === genderRaw.toLowerCase()) : undefined
    if (genderRaw && !gender) errors.push({ row: rowNo, field: 'gender', message: `Gender "${genderRaw}" is not Male, Female or Other` })
    const dob = String(r.date_of_birth ?? r['Date of Birth'] ?? '').trim()
    if (isValidStudentCode(code) && name && Number.isInteger(roll) && roll >= 1 && section && (!genderRaw || gender)) {
      valid.push({ student_code: code, name, class_name: String(r.class_name ?? r.Class ?? ''), section, group: String(r.group ?? r.Group ?? 'General'), roll, gender, date_of_birth: dob || undefined })
    }
  })
  return { valid, errors }
}

export interface RollImportRow { student_code: string; roll: number; row: number }

/**
 * Parse a roll-update file (student_code, roll). Rows with a blank
 * student_code are ignored, so a template with pre-filled rolls can be
 * filled in only for the students being updated. Duplicate codes or
 * duplicate rolls in the file are errors.
 */
export function parseRollRows(data: Record<string, unknown>[]): { valid: RollImportRow[]; errors: ImportError[] } {
  const valid: RollImportRow[] = []
  const errors: ImportError[] = []
  const seenCodes = new Set<string>()
  const seenRolls = new Set<number>()
  data.forEach((r, i) => {
    const rowNo = i + 2
    const code = String(r.student_code ?? r['Student ID'] ?? '').trim().toUpperCase()
    if (!code) return
    const roll = Number(r.roll ?? r.Roll ?? r.roll_number)
    let ok = true
    if (!isValidStudentCode(code)) { errors.push({ row: rowNo, field: 'student_code', message: `Invalid student code "${code}" (expected MHS###)` }); ok = false }
    else if (seenCodes.has(code)) { errors.push({ row: rowNo, field: 'student_code', message: `Duplicate student code "${code}" in file` }); ok = false }
    else seenCodes.add(code)
    if (!Number.isInteger(roll) || roll < 1) { errors.push({ row: rowNo, field: 'roll', message: 'Roll must be a positive integer' }); ok = false }
    else if (seenRolls.has(roll)) { errors.push({ row: rowNo, field: 'roll', message: `Duplicate roll ${roll} in file` }); ok = false }
    else seenRolls.add(roll)
    if (ok) valid.push({ student_code: code, roll, row: rowNo })
  })
  return { valid, errors }
}

const MARK_COMPONENTS = ['cq', 'mcq', 'practical', 'written'] as const

/**
 * Parse a wide marks file: one row per student, one column per subject
 * component named `<SUBJECTCODE>_<component>` (e.g. BAN1_cq, BAN1_mcq,
 * ICT8_practical), plus student_code. Headers arrive lowercased from
 * readXlsxFile. "AB" in any cell of a subject (or in `<CODE>_absent`)
 * marks that subject absent. A subject left fully blank produces no
 * mark (it stays missing). Rows with a blank student_code are ignored,
 * so pre-filled template rows can be left unused. Values are validated
 * against the exam's real configured maxima.
 */
export function parseWideMarksRows(
  data: Record<string, unknown>[],
  subjects: MarksSubjectConfig[],
): { valid: WideMarksRow[]; errors: ImportError[] } {
  const valid: WideMarksRow[] = []
  const errors: ImportError[] = []
  const seen = new Set<string>()
  data.forEach((r, i) => {
    const rowNo = i + 2
    const code = String(r.student_code ?? r['Student ID'] ?? '').trim().toUpperCase()
    if (!code) return
    if (!isValidStudentCode(code)) { errors.push({ row: rowNo, field: 'student_code', message: `Invalid student code "${code}" (expected MHS###)` }); return }
    if (seen.has(code)) { errors.push({ row: rowNo, field: 'student_code', message: `Duplicate marks row for "${code}"` }); return }
    seen.add(code)
    const cells: WideMarkCell[] = []
    const blankSubjects: string[] = []
    let bad = false
    for (const s of subjects) {
      const prefix = s.code.toLowerCase()
      const absentFlag = String(r[`${prefix}_absent`] ?? '').trim().toUpperCase() === 'AB'
      const values: Record<string, number | null> = { cq: null, mcq: null, practical: null, written: null }
      let anyValue = false
      let absent = absentFlag
      for (const key of MARK_COMPONENTS) {
        const raw = r[`${prefix}_${key}`]
        if (raw === '' || raw === null || raw === undefined) continue
        if (String(raw).trim().toUpperCase() === 'AB') { absent = true; continue }
        const max = s.components[key] ?? 0
        const v = Number(raw)
        if (Number.isNaN(v) || v < 0 || v > max) {
          errors.push({
            row: rowNo, field: `${s.code}_${key}`,
            message: max > 0
              ? `${s.code} ${key.toUpperCase()}=${raw} is outside 0..${max} (the configured maximum)`
              : `${s.code} ${key.toUpperCase()}=${raw} but this component's maximum is 0 for the exam — put the mark in the component the Exam Subjects page configures`,
          })
          bad = true
          continue
        }
        values[key] = v
        anyValue = true
      }
      if (absent) {
        cells.push({ examSubjectId: s.examSubjectId, subjectCode: s.code, cq: null, mcq: null, practical: null, written: null, is_absent: true })
      } else if (anyValue) {
        cells.push({
          examSubjectId: s.examSubjectId, subjectCode: s.code,
          cq: values.cq, mcq: values.mcq, practical: values.practical, written: values.written,
          is_absent: false,
        })
      } else {
        blankSubjects.push(s.code)
      }
    }
    if (!bad) valid.push({ student_code: code, row: rowNo, cells, blankSubjects })
  })
  return { valid, errors }
}

// ExcelJS returns formula cells as { formula, result } objects and rich
// text as { richText: [...] }. Unwrap them to the plain value so parsers
// see numbers/strings, not objects (Number({formula,result}) is NaN).
function plainCellValue(v: unknown): unknown {
  if (v && typeof v === 'object') {
    const o = v as { formula?: string; sharedFormula?: string; result?: unknown; richText?: { text: string }[]; text?: string }
    if ('formula' in o || 'sharedFormula' in o) {
      const r = o.result as { error?: string } | undefined
      if (r && typeof r === 'object' && typeof r.error === 'string') return r.error
      return o.result ?? ''
    }
    if (Array.isArray(o.richText)) return o.richText.map((t) => t.text).join('')
    if (typeof o.text === 'string') return o.text
  }
  return v
}

export async function readXlsxFile(file: File): Promise<Record<string, unknown>[]> {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(await file.arrayBuffer())
  const ws = wb.worksheets[0]
  const rows: Record<string, unknown>[] = []
  const headers: string[] = []
  ws.eachRow((row, n) => {
    if (n === 1) { row.eachCell((c, col) => { headers[col - 1] = String(plainCellValue(c.value) ?? '').trim().toLowerCase().replace(/\s+/g, '_') }); return }
    const obj: Record<string, unknown> = {}
    row.eachCell((c, col) => { obj[headers[col - 1]] = plainCellValue(c.value) })
    if (Object.values(obj).some((v) => v !== null && v !== '')) rows.push(obj)
  })
  return rows
}
