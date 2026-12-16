import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { Card, CardHeader, Btn, BtnGhost, Select, Empty, Loading, Badge } from '../components/ui'
import { validateMark } from '../lib/validation'
import { useUnsavedGuard } from '../lib/unsaved'
import { buildSnapshot, cellKey, planAutoSave, type MarksSnapshot } from '../lib/marksAutosave'
import { restrictionsBySubject, subjectAppliesToSection } from '../lib/subjectSections'

interface Enrol { id: string; roll_number: number; students: { full_name: string; student_code: string } }
interface ExamSubject { id: string; exam_id: string; subject_id: string; components: Record<string, number>; pass_marks?: Record<string, number>; enforce_component_pass?: boolean; subjects: { name: string; full_marks: number } }
interface SubjectCol { examSubjectId: string; subjectId: string; name: string; fullMarks: number; components: Record<string, number>; visible: Component[]; passMarks?: Record<string, number>; enforceComponentPass?: boolean }
interface CellMark { cq: string; mcq: string; practical: string; written: string; absent: boolean; status: string; markId?: string }
interface StudentRow { enrollmentId: string; roll: number; name: string; code: string; cells: Record<string, CellMark> }

const COMPONENTS = ['cq', 'mcq', 'practical', 'written'] as const
type Component = (typeof COMPONENTS)[number]

/** Only components with a maximum above 0 get an input. If none has a
    maximum (a misconfigured exam subject), fall back to all four so the
    misconfiguration stays visible instead of an empty cell. */
function visibleFor(components: Record<string, number>): Component[] {
  const visible = COMPONENTS.filter((c) => (components[c] ?? 0) > 0)
  return visible.length ? visible : [...COMPONENTS]
}

export default function MarksEntry() {
  const { user, role } = useAuth()
  // Submitting a mark approves it automatically — there is no separate
  // approval step (migration 0009), so the grid shows no per-cell
  // Approve/Unapprove at all.
  const [years, setYears] = useState<{ id: string; name: string }[]>([])
  const [exams, setExams] = useState<{ id: string; name: string; academic_year_id: string }[]>([])
  const [classes, setClasses] = useState<{ id: string; name: string; level?: number }[]>([])
  const [sections, setSections] = useState<{ id: string; name: string; class_id: string }[]>([])
  const [subjects, setSubjects] = useState<{ id: string; name: string; class_level?: number }[]>([])
  const [yearId, setYearId] = useState('')
  const [examId, setExamId] = useState('')
  const [classId, setClassId] = useState('')
  const [sectionId, setSectionId] = useState('')
  const [columns, setColumns] = useState<SubjectCol[]>([])
  const [rows, setRows] = useState<StudentRow[]>([])
  const [unconfigured, setUnconfigured] = useState<string[]>([])
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const gridRef = useRef<HTMLTableElement>(null)
  // Auto-save: changed cells save themselves as drafts shortly after typing
  // stops (approved marks keep their status — auto-save never un-approves).
  // Submit remains the deliberate approval step.
  const [saveState, setSaveState] = useState<'saved' | 'pending' | 'saving' | 'error'>('saved')
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null)
  const [autoError, setAutoError] = useState<string | null>(null)
  const [dirtyInfo, setDirtyInfo] = useState({ dirty: 0, invalid: 0 })
  const snapshotRef = useRef<MarksSnapshot>(new Map())
  const rowsRef = useRef<StudentRow[]>([])
  const columnsRef = useRef<SubjectCol[]>([])
  const inFlightRef = useRef(false)
  const flushAgainRef = useRef(false)
  const submittingRef = useRef(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const retryRef = useRef(0)
  const flushRef = useRef<() => Promise<void>>(async () => {})
  rowsRef.current = rows
  columnsRef.current = columns

  useEffect(() => {
    ;(async () => {
      const [y, e, c, s, sub] = await Promise.all([
        supabase.from('academic_years').select('id,name').order('name'),
        supabase.from('exams').select('id,name,academic_year_id'),
        supabase.from('classes').select('id,name,level').order('level'),
        supabase.from('sections').select('id,name,class_id'),
        supabase.from('subjects').select('id,name,class_level'),
      ])
      setYears((y.data ?? []) as never); setExams((e.data ?? []) as never)
      setClasses((c.data ?? []) as never); setSections((s.data ?? []) as never)
      setSubjects((sub.data ?? []) as never)
      if (y.data?.length) setYearId(y.data[0].id)
    })()
  }, [])

  // Subjects for the chosen class only: subjects are stored with the
  // starting class level of their band (6 for Classes 6–8, 9 for 9–10), so
  // the band is the greatest subject level at or below the class level.
  // With no class chosen yet, all subjects show as before.
  const classSubjects = useMemo(() => {
    if (!classId) return subjects
    const level = classes.find((c) => c.id === classId)?.level
    if (level === undefined) return subjects
    const bands = [...new Set(subjects.map((s) => s.class_level ?? 0))].filter((l) => l > 0 && l <= level)
    if (!bands.length) return subjects
    const band = Math.max(...bands)
    return subjects.filter((s) => (s.class_level ?? 0) === band)
  }, [classId, classes, subjects])

  const className = classes.find((c) => c.id === classId)?.name ?? ''
  const sectionName = sections.find((s) => s.id === sectionId)?.name ?? ''

  async function loadStudents(opts?: { skipFlush?: boolean }) {
    if (!yearId || !examId || !classId || !sectionId) { setError('Select academic year, exam, class and section first.'); return }
    // Save any pending edits of the current grid before replacing it.
    if (!opts?.skipFlush) {
      await flushRef.current()
      const remaining = planAutoSave(rowsRef.current, columnsRef.current, snapshotRef.current, cellError)
      if (remaining.dirtyCount > 0 && !window.confirm('Some changes could not be saved yet (fix the highlighted cells first). Reload anyway and lose them?')) return
    }
    setLoading(true); setError(null); setMessage(null)
    try {
      const { data: es, error: esErr } = await supabase.from('exam_subjects').select('id,exam_id,subject_id,components,pass_marks,enforce_component_pass,subjects(name,full_marks)').eq('exam_id', examId)
      if (esErr) throw esErr
      const all = (es ?? []) as unknown as ExamSubject[]
      if (!all.length) { setError('No subjects are configured for the selected exam yet. Add them on the Exam Subjects page.'); setColumns([]); setRows([]); setUnconfigured([]); snapshotRef.current = new Map(); setLoading(false); return }
      // Section-scoped subjects (0020): a subject restricted to other
      // sections (e.g. Home Economics in Section B) does not appear in
      // this section's grid and is not required here.
      const { data: ssRows } = await supabase.from('subject_sections').select('subject_id,section_id')
      const restrictions = restrictionsBySubject(ssRows ?? [])
      const appliesHere = (subjectId: string) => subjectAppliesToSection(restrictions, subjectId, sectionId)
      const bandIds = new Set(classSubjects.map((s) => s.id))
      let cols: SubjectCol[] = all
        .filter((x) => bandIds.has(x.subject_id) && appliesHere(x.subject_id))
        .map((x) => ({
          examSubjectId: x.id, subjectId: x.subject_id, name: x.subjects.name, fullMarks: x.subjects.full_marks,
          components: x.components, visible: visibleFor(x.components),
          passMarks: x.pass_marks, enforceComponentPass: x.enforce_component_pass,
        }))
        .sort((a, b) => a.name.localeCompare(b.name))
      const missing = classSubjects.filter((s) => appliesHere(s.id) && !all.some((x) => x.subject_id === s.id)).map((s) => s.name)
      setUnconfigured(missing)
      if (!cols.length) { setError('None of this class’s subjects are configured for the selected exam yet. Add them on the Exam Subjects page.'); setColumns([]); setRows([]); snapshotRef.current = new Map(); setLoading(false); return }
      // Teachers only see the subjects they are assigned to (the same rule
      // the marks RLS policy enforces) — otherwise the whole save would fail
      // on the subjects they are not assigned to.
      if (role === 'teacher' && user) {
        const { data: asg } = await supabase.from('teacher_assignments').select('subject_id').eq('teacher_id', user.id).eq('academic_year_id', yearId).eq('class_id', classId).or(`section_id.is.null,section_id.eq.${sectionId}`)
        const allowedIds = new Set((asg ?? []).map((a: { subject_id: string }) => a.subject_id))
        cols = cols.filter((c) => allowedIds.has(c.subjectId))
        if (!cols.length) { setError('You are not assigned to any subject in this class. Ask an admin to assign you on the Teachers page.'); setColumns([]); setRows([]); snapshotRef.current = new Map(); setLoading(false); return }
      }
      const { data: enr, error: enrErr } = await supabase.from('enrollments')
        .select('id,roll_number,students(full_name,student_code)')
        .eq('academic_year_id', yearId).eq('class_id', classId).eq('section_id', sectionId).order('roll_number')
      if (enrErr) throw enrErr
      const { data: mk } = await supabase.from('marks').select('*').in('exam_subject_id', cols.map((c) => c.examSubjectId))
      const byKey = new Map((mk ?? []).map((m: { enrollment_id: string; exam_subject_id: string }) => [`${m.enrollment_id}:${m.exam_subject_id}`, m]))
      const loadedRows = ((enr ?? []) as unknown as Enrol[]).map((e) => {
        const cells: Record<string, CellMark> = {}
        cols.forEach((c) => {
          const m = byKey.get(`${e.id}:${c.examSubjectId}`) as { id?: string; cq?: number; mcq?: number; practical?: number; written?: number; is_absent?: boolean; status?: string } | undefined
          cells[c.examSubjectId] = {
            cq: m?.cq != null ? String(m.cq) : '', mcq: m?.mcq != null ? String(m.mcq) : '',
            practical: m?.practical != null ? String(m.practical) : '', written: m?.written != null ? String(m.written) : '',
            absent: !!m?.is_absent, status: m?.status ?? 'missing', markId: m?.id,
          }
        })
        return { enrollmentId: e.id, roll: e.roll_number, name: e.students.full_name, code: e.students.student_code, cells }
      })
      // Columns and rows land together: setting columns first would
      // render the old rows against new subject columns (e.g. AGR8
      // after a section switch), and cells for the new columns do
      // not exist yet.
      setColumns(cols)
      setRows(loadedRows)
      snapshotRef.current = buildSnapshot(loadedRows)
      setSaveState('saved'); setAutoError(null); setDirtyInfo({ dirty: 0, invalid: 0 }); retryRef.current = 0
    } catch (err) { setError(err instanceof Error ? err.message : 'Load failed') }
    finally { setLoading(false) }
  }

  function setCell(rowIdx: number, examSubjectId: string, field: Component | 'absent', value: string | boolean) {
    // Typing AB in a mark box marks that subject absent (and clears its marks).
    if (field !== 'absent' && typeof value === 'string' && value.trim().toUpperCase() === 'AB') {
      setRows((rs) => rs.map((r, j) => j === rowIdx ? { ...r, cells: { ...r.cells, [examSubjectId]: { ...r.cells[examSubjectId], cq: '', mcq: '', practical: '', written: '', absent: true } } } : r))
      return
    }
    setRows((rs) => rs.map((r, j) => j === rowIdx ? { ...r, cells: { ...r.cells, [examSubjectId]: { ...r.cells[examSubjectId], [field]: value } } } : r))
  }

  // Fallback for a column a loaded row has no cell for (can only
  // happen mid-reload); renders as an empty, missing cell.
  const EMPTY_CELL: CellMark = { cq: '', mcq: '', practical: '', written: '', absent: false, status: 'missing' }

  function cellError(cell: CellMark, col: SubjectCol): string | null {
    if (cell.absent) return null
    for (const c of col.visible) {
      const v = cell[c] === '' ? null : Number(cell[c])
      const err = validateMark(v, col.components[c] ?? 0, false)
      if (err) return `${c.toUpperCase()}: ${err}`
    }
    return null
  }
  function cellTotal(cell: CellMark, col: SubjectCol): number | 'AB' {
    if (cell.absent) return 'AB'
    return col.visible.reduce((a, c) => a + (cell[c] === '' ? 0 : Number(cell[c]) || 0), 0)
  }
  function studentTotal(row: StudentRow): number | 'AB' {
    if (columns.length && columns.every((c) => row.cells[c.examSubjectId]?.absent)) return 'AB'
    return columns.reduce((a, c) => { const t = cellTotal(row.cells[c.examSubjectId] ?? EMPTY_CELL, c); return a + (t === 'AB' ? 0 : t) }, 0)
  }

  const pendingCells = rows.reduce((a, r) => a + columns.filter((c) => { const s = r.cells[c.examSubjectId]?.status; return s !== 'submitted' && s !== 'approved' }).length, 0)
  // Breakdown of the loaded cells by status, so "N pending" is never a mystery:
  // pending = missing (no marks entered) + draft (saved, not submitted).
  const statusCounts = useMemo(() => {
    const counts = { missing: 0, draft: 0, submitted: 0, approved: 0 }
    rows.forEach((r) => columns.forEach((c) => { const s = r.cells[c.examSubjectId]?.status; if (s && s in counts) counts[s as keyof typeof counts] += 1 }))
    return counts
  }, [rows, columns])

  // --- Auto-save ---------------------------------------------------------
  // Writes only the cells that changed since the last save, preserving each
  // cell's status (approved stays approved). Cells with validation errors
  // are skipped and stay unsaved until fixed. The snapshot records the
  // values actually sent, so typing during a save stays dirty and is
  // picked up by the next save.
  async function flushAutoSave() {
    if (submittingRef.current) return
    if (inFlightRef.current) { flushAgainRef.current = true; return }
    const plan = planAutoSave(rowsRef.current, columnsRef.current, snapshotRef.current, cellError)
    setDirtyInfo({ dirty: plan.dirtyCount, invalid: plan.invalid.length })
    if (!plan.saves.length) { setSaveState(plan.dirtyCount ? 'pending' : 'saved'); return }
    inFlightRef.current = true
    setSaveState('saving')
    try {
      const { data, error: upErr } = await supabase.from('marks')
        .upsert(plan.saves.map((s) => s.payload), { onConflict: 'enrollment_id,exam_subject_id' })
        .select('id,enrollment_id,exam_subject_id,status')
      if (upErr) throw upErr
      const returned = new Map(((data ?? []) as { id: string; enrollment_id: string; exam_subject_id: string; status: string }[]).map((d) => [cellKey(d.enrollment_id, d.exam_subject_id), d]))
      plan.saves.forEach((s) => {
        snapshotRef.current.set(s.key, { values: s.values, status: returned.get(s.key)?.status ?? s.status })
      })
      // Reflect the saved statuses/ids without touching typed values.
      setRows((rs) => rs.map((r) => {
        let changed = false
        const cells = { ...r.cells }
        plan.saves.forEach((s) => {
          if (s.enrollmentId !== r.enrollmentId) return
          const cur = cells[s.examSubjectId]
          const d = returned.get(s.key)
          if (cur && (cur.status !== s.status || (d && cur.markId !== d.id))) {
            cells[s.examSubjectId] = { ...cur, status: d?.status ?? s.status, markId: d?.id ?? cur.markId }
            changed = true
          }
        })
        return changed ? { ...r, cells } : r
      }))
      setAutoError(null); retryRef.current = 0
      setLastSavedAt(new Date().toLocaleTimeString())
      const after = planAutoSave(rowsRef.current, columnsRef.current, snapshotRef.current, cellError)
      setDirtyInfo({ dirty: after.dirtyCount, invalid: after.invalid.length })
      setSaveState(after.dirtyCount ? 'pending' : 'saved')
    } catch (err) {
      const msg = err instanceof Error ? err.message : (err as { message?: string } | null)?.message
      setAutoError(msg ?? 'Auto-save failed')
      setSaveState('error')
      if (retryRef.current < 3) {
        retryRef.current += 1
        setTimeout(() => { void flushRef.current() }, 6000)
      }
    } finally {
      inFlightRef.current = false
      if (flushAgainRef.current) { flushAgainRef.current = false; void flushRef.current() }
    }
  }
  flushRef.current = flushAutoSave

  // Debounce: save ~1.2s after the last change to the grid.
  useEffect(() => {
    if (!rows.length || !columns.length) return
    const plan = planAutoSave(rows, columns, snapshotRef.current, cellError)
    setDirtyInfo({ dirty: plan.dirtyCount, invalid: plan.invalid.length })
    if (!plan.saves.length) {
      if (!plan.dirtyCount) setSaveState('saved')
      return
    }
    retryRef.current = 0
    setSaveState('pending')
    const t = setTimeout(() => { void flushRef.current() }, 1200)
    timerRef.current = t
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, columns])

  // Save pending edits if the page is left (the app stays alive, so the
  // request completes), and warn before leaving only when auto-save
  // cannot finish the job (invalid cells, a failed save, or mid-save).
  useEffect(() => () => { void flushRef.current() }, [])
  useUnsavedGuard('marks', dirtyInfo.invalid > 0 || saveState === 'error' || saveState === 'saving')

  // Submitting approves the marks straight away — there is no separate
  // approval step (migration 0009 lets teachers move a draft to approved).
  // It stays a deliberate button; auto-save only ever writes drafts (or
  // preserves an approved mark's status when an admin corrects it).
  async function submitAll() {
    const bad: string[] = []
    rows.forEach((r) => columns.forEach((c) => {
      const err = cellError(r.cells[c.examSubjectId] ?? EMPTY_CELL, c)
      if (err) bad.push(`${r.name} — ${c.name}: ${err}`)
    }))
    if (bad.length) { setError(`Fix validation errors first: ${bad[0]}`); return }
    const missing: string[] = []
    rows.forEach((r) => columns.forEach((c) => {
      const cell = r.cells[c.examSubjectId] ?? EMPTY_CELL
      if (!cell.absent && c.visible.every((v) => cell[v] === '')) missing.push(`${r.name} — ${c.name}`)
    }))
    if (missing.length) { setError(`Cannot submit: ${missing.length} mark(s) have no marks entered (missing ≠ absent ≠ zero), e.g. ${missing[0]}. Enter marks or tick AB.`); return }
    // Stop auto-save first so a pending draft save cannot land after the
    // submit and un-approve marks; wait out a save already in flight.
    if (timerRef.current) clearTimeout(timerRef.current)
    submittingRef.current = true
    for (let i = 0; i < 100 && inFlightRef.current; i++) await new Promise((r) => setTimeout(r, 50))
    setSaving(true); setError(null)
    try {
      const payload = rows.flatMap((r) => columns.map((c) => {
        const cell = r.cells[c.examSubjectId] ?? EMPTY_CELL
        return {
          enrollment_id: r.enrollmentId, exam_subject_id: c.examSubjectId,
          cq: cell.absent ? null : cell.cq === '' ? null : Number(cell.cq),
          mcq: cell.absent ? null : cell.mcq === '' ? null : Number(cell.mcq),
          practical: cell.absent ? null : cell.practical === '' ? null : Number(cell.practical),
          written: cell.absent ? null : cell.written === '' ? null : Number(cell.written),
          is_absent: cell.absent, status: 'approved',
        }
      }))
      const { error: upErr } = await supabase.from('marks').upsert(payload, { onConflict: 'enrollment_id,exam_subject_id' })
      if (upErr) throw upErr
      setMessage(`Submitted and approved ${payload.length} mark(s).`)
      await loadStudents({ skipFlush: true })
    } catch (err) {
      // Supabase returns errors as plain objects, not Error instances, so
      // `err instanceof Error` is false and the real message was hidden
      // behind the generic 'Save failed'. Read .message off whatever was thrown.
      const msg = err instanceof Error ? err.message : (err as { message?: string } | null)?.message
      setError(msg ?? 'Save failed')
    }
    finally { setSaving(false); submittingRef.current = false }
  }

  /** Bulk paste from Excel: one column per subject, one row per student.
      A pasted "AB" marks that subject absent. */
  function onPaste(e: React.ClipboardEvent, rowIdx: number) {
    const text = e.clipboardData.getData('text')
    if (!text.includes('\t') && !text.includes('\n')) return
    e.preventDefault()
    const lines = text.trim().split(/\r?\n/)
    setRows((rs) => {
      const next = [...rs]
      lines.forEach((line, k) => {
        const values = line.split('\t')
        const target = next[rowIdx + k]
        if (!target) return
        const cells = { ...target.cells }
        columns.forEach((c, j) => {
          const v = values[j]?.trim()
          if (v === undefined || v === '') return
          if (v.toUpperCase() === 'AB') {
            cells[c.examSubjectId] = { ...cells[c.examSubjectId], cq: '', mcq: '', practical: '', written: '', absent: true }
          } else {
            const first = c.visible[0]
            cells[c.examSubjectId] = { ...cells[c.examSubjectId], [first]: v }
          }
        })
        next[rowIdx + k] = { ...target, cells }
      })
      return next
    })
    setMessage('Pasted values applied — they save automatically. Review, then Submit.')
  }

  const colsPerRow = columns.reduce((a, c) => a + c.visible.length, 0)
  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>, rowIdx: number, flatColIdx: number) {
    const inputs = gridRef.current?.querySelectorAll<HTMLInputElement>('input[data-cell]')
    if (!inputs) return
    const idx = rowIdx * colsPerRow + flatColIdx
    if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); inputs[idx + colsPerRow]?.focus() }
    if (e.key === 'ArrowUp') { e.preventDefault(); inputs[idx - colsPerRow]?.focus() }
    if (e.key === 'ArrowRight') { inputs[idx + 1]?.focus() }
    if (e.key === 'ArrowLeft') { inputs[idx - 1]?.focus() }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-navy-700">Marks Entry</h1>
      <Card>
        <CardHeader title="Filters" sub="Pick year, exam, class and section, then Load Students — enter every subject's marks in one grid." />
        <div className="flex flex-wrap gap-3 p-5">
          <Select value={yearId} onChange={(e) => setYearId(e.target.value)}><option value="">Year…</option>{years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}</Select>
          <Select value={examId} onChange={(e) => setExamId(e.target.value)}><option value="">Exam…</option>{exams.filter((x) => !yearId || x.academic_year_id === yearId).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
          <Select value={classId} onChange={(e) => { setClassId(e.target.value); setSectionId('') }}><option value="">Class…</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
          <Select value={sectionId} onChange={(e) => setSectionId(e.target.value)}><option value="">Section…</option>{sections.filter((s) => !classId || s.class_id === classId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
          <Btn onClick={() => loadStudents()} disabled={loading}>{loading ? 'Loading…' : 'Load Students'}</Btn>
        </div>
        {unconfigured.length > 0 && <p className="px-5 pb-4 text-sm text-amber-700">Not configured for this exam: {unconfigured.join(', ')} — add them on the Exam Subjects page to enter their marks here.</p>}
        {error && <p className="px-5 pb-4 text-sm text-red-600">{error}</p>}
        {message && <p className="px-5 pb-4 text-sm text-emerald-700">{message}</p>}
      </Card>
      {rows.length > 0 && columns.length > 0 && (
        <Card>
          <CardHeader title={`${className} ${sectionName} — ${rows.length} students · ${columns.length} subjects`} action={<Badge tone={pendingCells ? 'amber' : 'green'}>{pendingCells} pending</Badge>} />
          <div className="flex flex-wrap items-center gap-2 border-b px-5 py-3 text-xs text-gray-600">
            <span className="font-medium text-gray-700">Status:</span>
            <Badge tone="gray">Missing {statusCounts.missing}</Badge>
            <Badge tone="amber">Draft {statusCounts.draft}</Badge>
            <Badge tone="blue">Submitted {statusCounts.submitted}</Badge>
            <Badge tone="green">Approved {statusCounts.approved}</Badge>
            <span className="text-gray-500">Pending = missing + draft, counted per student × subject. Submitting approves the marks automatically.</span>
          </div>
          <div className="overflow-x-auto">
            <table ref={gridRef} className="w-full text-sm">
              <thead><tr className="border-b bg-gray-50 text-left text-gray-500">
                <th className="px-4 py-3">Roll</th><th className="sticky left-0 bg-gray-50 px-4 py-3 shadow-[1px_0_0_0_#e5e7eb]">Student</th>
                {columns.map((c) => (
                  <th key={c.examSubjectId} className="px-2 py-3 text-center">
                    <span className="block text-gray-700">{c.name}</span>
                    <span className="block text-[11px] font-normal">{c.visible.map((v) => `${v.toUpperCase()} max ${c.components[v]}`).join(' · ')}{c.enforceComponentPass ? ` · ${c.visible.map((v) => `pass ${v.toUpperCase()} ${c.passMarks?.[v] ?? 0}`).join(' · ')}` : ''}</span>
                  </th>
                ))}
                <th className="px-4 py-3 text-center">Total</th>
              </tr></thead>
              <tbody>{rows.map((r, i) => (
                <tr key={r.enrollmentId} className="border-b hover:bg-gray-50">
                  <td className="px-4 py-2 font-medium">{r.roll}</td>
                  <td className="sticky left-0 bg-white px-4 py-2 shadow-[1px_0_0_0_#e5e7eb]">{r.name}<span className="block text-xs text-gray-400">{r.code}</span></td>
                  {columns.map((c, colIdx) => {
                    const cell = r.cells[c.examSubjectId] ?? EMPTY_CELL
                    const err = cellError(cell, c)
                    const total = cellTotal(cell, c)
                    // Approved marks are locked for teachers; head teachers
                    // approve but do not edit values (migration 0004).
                    const locked = (role === 'teacher' && cell.status === 'approved') || (role === 'head_teacher' && (cell.status === 'approved' || cell.status === 'submitted'))
                    const flatIdx = columns.slice(0, colIdx).reduce((a, cc) => a + cc.visible.length, 0)
                    return (
                      <td key={c.examSubjectId} className="px-1 py-2 text-center align-top">
                        <div className="flex justify-center gap-1">
                          {c.visible.map((v, j) => (
                            <span key={v} className="inline-flex flex-col items-center">
                              {c.visible.length > 1 && <span className="text-[10px] text-gray-400">{v.toUpperCase()}</span>}
                              <input data-cell value={cell[v]} disabled={cell.absent || locked} inputMode="decimal"
                                onChange={(e) => setCell(i, c.examSubjectId, v, e.target.value)}
                                onPaste={(e) => onPaste(e, i)}
                                onKeyDown={(e) => onKeyDown(e, i, flatIdx + j)}
                                className="w-16 rounded border border-gray-300 px-1 py-1 text-center focus:border-emerald-500 focus:outline-none disabled:bg-gray-100" />
                            </span>
                          ))}
                        </div>
                        <div className="mt-1 flex items-center justify-center gap-1.5 text-[11px] leading-none">
                          {err
                            ? <span className="text-red-600">{err}</span>
                            : <>
                                {total !== 'AB' && total > 0 && <span className="font-medium text-gray-700">{total}</span>}
                                <label className="inline-flex cursor-pointer items-center gap-0.5 text-gray-500"><input type="checkbox" checked={cell.absent} disabled={locked} onChange={(e) => setCell(i, c.examSubjectId, 'absent', e.target.checked)} /> AB</label>
                              </>}
                        </div>
                      </td>
                    )
                  })}
                  <td className="px-4 py-2 text-center font-medium">{studentTotal(r)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <div className="flex flex-wrap gap-3 p-5">
            <Btn onClick={() => { void flushRef.current() }} disabled={saving || saveState === 'saving'}>{saveState === 'saving' ? 'Saving…' : 'Save Draft'}</Btn>
            <Btn onClick={submitAll} disabled={saving} className="bg-navy-700 hover:bg-navy-600">Submit</Btn>
            <BtnGhost onClick={() => loadStudents()}>Reload</BtnGhost>
            <span className={`self-center text-xs ${autoError ? 'text-red-600' : dirtyInfo.invalid > 0 ? 'text-amber-700' : 'text-gray-500'}`}>
              {saveState === 'saving' ? 'Saving…'
                : autoError ? `Auto-save failed: ${autoError} — your typing is still on screen and will retry.`
                : dirtyInfo.invalid > 0 ? `${dirtyInfo.invalid} cell(s) can't save yet — fix the highlighted errors. Everything else saves automatically.`
                : dirtyInfo.dirty > 0 ? 'Unsaved changes…'
                : lastSavedAt ? `All changes saved · ${lastSavedAt}`
                : 'Changes save automatically as drafts.'}
            </span>
            <span className="text-xs text-gray-500 self-center">Tip: paste a block copied from Excel (one column per subject, one row per student) into any cell. Arrow keys / Enter move between cells. Type AB in a cell, or tick AB under it, to mark absent. Missing ≠ Absent (AB) ≠ 0.</span>
          </div>
        </Card>)}
      {rows.length === 0 && !loading && <Card><Empty text="No students loaded yet — set the filters and click Load Students." /></Card>}
    </div>
  )
}
