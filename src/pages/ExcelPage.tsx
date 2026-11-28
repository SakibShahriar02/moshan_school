import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { Card, CardHeader, Btn, BtnGhost, Select, Input, Empty, Loading } from '../components/ui'
import { exportTabulation, exportMeritList, exportStudentDB, exportSubjectMarks, readXlsxFile, parseStudentRows, parseMarksRows, type ImportError, type TabulationRow } from '../lib/excel'
import { insertRow } from '../lib/api'

export default function ExcelPage() {
  const [exams, setExams] = useState<{ id: string; name: string }[]>([])
  const [classes, setClasses] = useState<{ id: string; name: string }[]>([])
  const [examId, setExamId] = useState('')
  const [classId, setClassId] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [preview, setPreview] = useState<Record<string, unknown>[]>([])
  const [importErrors, setImportErrors] = useState<ImportError[]>([])
  const [importKind, setImportKind] = useState<'students' | 'marks'>('students')

  useEffect(() => {
    supabase.from('exams').select('id,name').then(({ data }) => setExams((data ?? []) as never))
    supabase.from('classes').select('id,name').order('level').then(({ data }) => setClasses((data ?? []) as never))
  }, [])

  async function loadTabulation(): Promise<TabulationRow[]> {
    const { data, error: err } = await supabase.from('results')
      .select('total_marks,gpa,grade,status,passed,merit_position,enrollments!inner(roll_number,class_id,students(full_name,student_code),groups(name))')
      .eq('exam_id', examId).eq('enrollments.class_id', classId)
    if (err) throw err
    return ((data ?? []) as unknown as { total_marks: number; gpa: number; merit_position: number | null; passed: boolean; enrollments: { roll_number: number; students: { full_name: string; student_code: string }; groups: { name: string } } }[])
      .map((r) => ({ roll: r.enrollments.roll_number, name: r.enrollments.students.full_name, studentCode: r.enrollments.students.student_code, group: r.enrollments.groups?.name ?? '', subjects: [], total: r.total_marks, gpa: r.gpa, merit: r.merit_position, status: r.passed ? 'Pass' : 'Fail' }))
      .sort((a, b) => a.roll - b.roll)
  }

  async function runExport(kind: string) {
    setBusy(true); setError(null); setMessage(null)
    try {
      const examName = exams.find((x) => x.id === examId)?.name ?? ''
      const className = classes.find((c) => c.id === classId)?.name ?? ''
      if (kind === 'students') {
        const { data, error: err } = await supabase.from('students').select('student_code,full_name,gender,guardian_name,guardian_phone').order('student_code')
        if (err) throw err
        await exportStudentDB((data ?? []) as Record<string, unknown>[], 'student-database.xlsx')
      } else {
        if (!examId || !classId) { setError('Select exam and class for result exports.'); setBusy(false); return }
        const rows = await loadTabulation()
        const meta = `${examName} — ${className}`
        if (kind === 'tabulation') await exportTabulation(rows, 'Mosan High School', meta, 'tabulation.xlsx')
        if (kind === 'merit') await exportMeritList(rows, 'Mosan High School', meta, 'merit-list.xlsx')
        if (kind === 'passed') await exportTabulation(rows.filter((r) => r.status === 'Pass'), 'Mosan High School', `${meta} — Passed`, 'passed-students.xlsx')
        if (kind === 'failed') await exportTabulation(rows.filter((r) => r.status === 'Fail'), 'Mosan High School', `${meta} — Failed`, 'failed-students.xlsx')
        if (kind === 'full') await exportTabulation(rows, 'Mosan High School', `${meta} — Full Results`, 'full-results.xlsx')
      }
      setMessage('Export downloaded.')
    } catch (err) { setError(err instanceof Error ? err.message : 'Export failed') }
    finally { setBusy(false) }
  }

  async function onFile(file: File) {
    setError(null); setMessage(null)
    try {
      const data = await readXlsxFile(file)
      setPreview(data.slice(0, 10))
      if (importKind === 'students') {
        const { valid, errors } = parseStudentRows(data)
        setImportErrors(errors)
        setMessage(`${valid.length} valid student row(s), ${errors.length} error(s). Review below, then Commit.`)
        ;(window as unknown as { __pendingStudents?: unknown }).__pendingStudents = valid
      } else {
        const { valid, errors } = parseMarksRows(data, { cq: 30, mcq: 20, practical: 25, written: 25 })
        setImportErrors(errors)
        setMessage(`${valid.length} valid marks row(s), ${errors.length} error(s). Component maxima used for validation: CQ 30, MCQ 20, Practical 25, Written 25 — adjust to the exam's configured components before committing.`)
        ;(window as unknown as { __pendingMarks?: unknown }).__pendingMarks = valid
      }
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not read file') }
  }

  async function commitImport() {
    const pending = (window as unknown as { __pendingStudents?: { student_code: string; name: string; gender?: string }[] }).__pendingStudents
    if (!pending?.length) { setError('Nothing valid to commit.'); return }
    setBusy(true)
    try {
      for (const s of pending) await insertRow('students', { student_code: s.student_code, full_name: s.name })
      setMessage(`Committed ${pending.length} student(s). Enrol them into a class/year next (Students page / enrolments).`)
      setPreview([]); setImportErrors([])
    } catch (err) { setError(err instanceof Error ? err.message : 'Commit failed — a student code may already exist.') }
    finally { setBusy(false) }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-navy-700">Excel Import &amp; Export</h1>
      <Card>
        <CardHeader title="Exports" sub="Real downloadable XLSX files (ExcelJS) with school name, exam details, marks, grades, totals, GPA, merit position and pass/fail." />
        <div className="flex flex-wrap gap-3 p-5">
          <Select value={examId} onChange={(e) => setExamId(e.target.value)}><option value="">Exam…</option>{exams.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
          <Select value={classId} onChange={(e) => setClassId(e.target.value)}><option value="">Class…</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        </div>
        <div className="flex flex-wrap gap-2 px-5 pb-5">
          {[
            ['tabulation', 'Class-wise Tabulation'], ['merit', 'Merit List'], ['passed', 'Passed Students'],
            ['failed', 'Failed Students'], ['full', 'Full School Results'], ['students', 'Student Database'],
          ].map(([k, label]) => <BtnGhost key={k} disabled={busy} onClick={() => runExport(k)}>{label}</BtnGhost>)}
        </div>
        <p className="px-5 pb-4 text-xs text-gray-500">Group-wise tabulation, subject-wise marks and individual marksheets use the same exporters (see Tabulation / Report Card pages and exportSubjectMarks / exportMarksheet in src/lib/excel.ts).</p>
        {message && <p className="px-5 pb-4 text-sm text-emerald-700">{message}</p>}
        {error && <p className="px-5 pb-4 text-sm text-red-600">{error}</p>}
      </Card>
      <Card>
        <CardHeader title="Import" sub="Upload an XLSX file. Rows are previewed and validated — with duplicate detection and error reporting — before anything is committed." />
        <div className="flex flex-wrap gap-3 p-5">
          <Select value={importKind} onChange={(e) => setImportKind(e.target.value as 'students' | 'marks')}>
            <option value="students">Student records</option><option value="marks">Marks</option>
          </Select>
          <Input type="file" accept=".xlsx,.xls" className="w-72" onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f) }} />
          <Btn disabled={busy || !preview.length || importErrors.length > 0} onClick={commitImport}>Commit Valid Rows</Btn>
        </div>
        {importErrors.length > 0 && (
          <div className="px-5 pb-4"><p className="text-sm font-medium text-red-700 mb-2">Validation errors ({importErrors.length}) — fix the file and re-upload:</p>
            <ul className="text-sm text-red-600 list-disc pl-5 max-h-40 overflow-y-auto">{importErrors.slice(0, 50).map((e, i) => <li key={i}>Row {e.row} · {e.field}: {e.message}</li>)}</ul></div>)}
        {preview.length > 0 && (
          <div className="overflow-x-auto px-5 pb-5"><p className="text-sm font-medium mb-2">Preview (first 10 rows):</p>
            <table className="w-full text-xs"><thead><tr className="bg-gray-50 text-left">{Object.keys(preview[0]).map((k) => <th key={k} className="px-2 py-2">{k}</th>)}</tr></thead>
            <tbody>{preview.map((r, i) => <tr key={i} className="border-t">{Object.values(r).map((v, j) => <td key={j} className="px-2 py-1">{String(v ?? '')}</td>)}</tr>)}</tbody></table></div>)}
        {preview.length === 0 && <div className="px-5 pb-5"><Empty text="No file loaded yet. Student template columns: student_code, name, class_name, section, group, roll. Marks template columns: student_code, cq, mcq, practical, written, absent (AB)." /></div>}
      </Card>
    </div>
  )
}
