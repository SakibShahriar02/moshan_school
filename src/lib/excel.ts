import ExcelJS from 'exceljs'
import { isValidStudentCode } from './validation'

export interface TabulationRow {
  roll: number; name: string; studentCode: string; group: string
  subjects: { name: string; obtained: number | null; grade: string; absent: boolean }[]
  total: number; gpa: number | null; merit: number | null; status: string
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

export async function exportTabulation(rows: TabulationRow[], school: string, meta: string, filename: string) {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Tabulation')
  const subjects = rows[0]?.subjects.map((s) => s.name) ?? []
  titleBlock(ws, school, 'Tabulation Sheet', meta)
  const header = ['Roll', 'Student ID', 'Name', 'Group', ...subjects.flatMap((s) => [s, `${s} Grade`]), 'Total', 'GPA', 'Merit', 'Result']
  const hr = ws.addRow([]); ws.addRow(header); styleHeader(ws.getRow(5))
  void hr
  rows.forEach((r) => {
    ws.addRow([r.roll, r.studentCode, r.name, r.group,
      ...r.subjects.flatMap((s) => [s.absent ? 'AB' : s.obtained ?? '', s.grade]),
      r.total, r.gpa ?? '', r.merit ?? '', r.status])
  })
  ws.columns.forEach((c) => { c.width = 14 })
  ws.getColumn(3).width = 24
  await download(wb, filename)
}

export async function exportMeritList(rows: TabulationRow[], school: string, meta: string, filename: string) {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Merit List')
  titleBlock(ws, school, 'Merit List', meta)
  ws.addRow([])
  const hr = ws.addRow(['Merit', 'Roll', 'Student ID', 'Name', 'Group', 'Total', 'GPA', 'Result'])
  styleHeader(hr)
  rows.filter((r) => r.merit !== null).sort((a, b) => (a.merit ?? 0) - (b.merit ?? 0))
    .forEach((r) => ws.addRow([r.merit, r.roll, r.studentCode, r.name, r.group, r.total, r.gpa ?? '', r.status]))
  ws.columns.forEach((c) => { c.width = 16 }); ws.getColumn(4).width = 26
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
  ws.addRow([]); ws.addRow(['Student', row.name]); ws.addRow(['Student ID', row.studentCode]); ws.addRow(['Roll', row.roll])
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
export interface MarksImportRow { student_code: string; cq?: number | null; mcq?: number | null; practical?: number | null; written?: number | null; absent?: boolean }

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
    if (isValidStudentCode(code) && name && Number.isInteger(roll) && roll >= 1) {
      valid.push({ student_code: code, name, class_name: String(r.class_name ?? r.Class ?? ''), section: String(r.section ?? r.Section ?? 'A'), group: String(r.group ?? r.Group ?? 'General'), roll })
    }
  })
  return { valid, errors }
}

export function parseMarksRows(data: Record<string, unknown>[], maxima: Record<string, number>): { valid: MarksImportRow[]; errors: ImportError[] } {
  const valid: MarksImportRow[] = []
  const errors: ImportError[] = []
  const seen = new Set<string>()
  data.forEach((r, i) => {
    const rowNo = i + 2
    const code = String(r.student_code ?? r['Student ID'] ?? '').trim().toUpperCase()
    if (!isValidStudentCode(code)) { errors.push({ row: rowNo, field: 'student_code', message: `Invalid student code "${code}"` }); return }
    if (seen.has(code)) { errors.push({ row: rowNo, field: 'student_code', message: `Duplicate marks row for "${code}"` }); return }
    seen.add(code)
    const row: MarksImportRow = { student_code: code, absent: String(r.absent ?? '').toUpperCase() === 'AB' }
    let bad = false
    for (const [key, max] of Object.entries(maxima)) {
      const raw = r[key]
      if (raw === '' || raw === null || raw === undefined) { row[key as keyof MarksImportRow] = null as never; continue }
      const v = Number(raw)
      if (Number.isNaN(v) || v < 0 || v > max) { errors.push({ row: rowNo, field: key, message: `${key}=${raw} outside 0..${max}` }); bad = true }
      else row[key as keyof MarksImportRow] = v as never
    }
    if (!bad) valid.push(row)
  })
  return { valid, errors }
}

export async function readXlsxFile(file: File): Promise<Record<string, unknown>[]> {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(await file.arrayBuffer())
  const ws = wb.worksheets[0]
  const rows: Record<string, unknown>[] = []
  const headers: string[] = []
  ws.eachRow((row, n) => {
    if (n === 1) { row.eachCell((c, col) => { headers[col - 1] = String(c.value ?? '').trim().toLowerCase().replace(/\s+/g, '_') }); return }
    const obj: Record<string, unknown> = {}
    row.eachCell((c, col) => { obj[headers[col - 1]] = c.value })
    if (Object.values(obj).some((v) => v !== null && v !== '')) rows.push(obj)
  })
  return rows
}
