import { useEffect, useMemo, useRef, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../contexts/AuthContext'
import { Card, CardHeader, Btn, BtnGhost, Select, Empty, Loading, Badge } from '../components/ui'
import { validateMark } from '../lib/validation'

interface Enrol { id: string; roll_number: number; students: { full_name: string; student_code: string } }
interface ExamSubject { id: string; exam_id: string; subject_id: string; components: Record<string, number>; subjects: { name: string; full_marks: number } }
interface MarkRow { enrollmentId: string; roll: number; name: string; code: string; cq: string; mcq: string; practical: string; written: string; absent: boolean; status: string; markId?: string }

const COMPONENTS = ['cq', 'mcq', 'practical', 'written'] as const

export default function MarksEntry() {
  const { role } = useAuth()
  // Only admins and head teachers approve marks; teachers submit them.
  // (Enforced in the database too, by migration 0004.)
  const canApprove = role === 'admin' || role === 'head_teacher'
  const [years, setYears] = useState<{ id: string; name: string }[]>([])
  const [exams, setExams] = useState<{ id: string; name: string; academic_year_id: string }[]>([])
  const [classes, setClasses] = useState<{ id: string; name: string; level?: number }[]>([])
  const [sections, setSections] = useState<{ id: string; name: string; class_id: string }[]>([])
  const [subjects, setSubjects] = useState<{ id: string; name: string; class_level?: number }[]>([])
  const [yearId, setYearId] = useState('')
  const [examId, setExamId] = useState('')
  const [classId, setClassId] = useState('')
  const [sectionId, setSectionId] = useState('')
  const [subjectId, setSubjectId] = useState('')
  const [examSubjects, setExamSubjects] = useState<ExamSubject[]>([])
  const [rows, setRows] = useState<MarkRow[]>([])
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const gridRef = useRef<HTMLTableElement>(null)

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

  const examSubject = useMemo(() => examSubjects.find((es) => es.exam_id === examId && es.subject_id === subjectId), [examSubjects, examId, subjectId])
  const maxima = examSubject?.components ?? { cq: 0, mcq: 0, practical: 0, written: 0 }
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

  // Only components with a maximum above 0 get a column. If none has a
  // maximum (a misconfigured exam subject), fall back to all four so the
  // misconfiguration stays visible instead of an empty grid.
  const visibleComponents = useMemo((): (typeof COMPONENTS)[number][] => {
    const visible = COMPONENTS.filter((c) => (maxima[c] ?? 0) > 0)
    return visible.length ? visible : [...COMPONENTS]
  }, [maxima])

  async function loadStudents() {
    if (!yearId || !examId || !classId || !sectionId || !subjectId) { setError('Select academic year, exam, class, section and subject first.'); return }
    setLoading(true); setError(null); setMessage(null)
    try {
      const { data: es, error: esErr } = await supabase.from('exam_subjects').select('id,exam_id,subject_id,components,subjects(name,full_marks)').eq('exam_id', examId)
      if (esErr) throw esErr
      setExamSubjects((es ?? []) as unknown as ExamSubject[])
      const chosen = (es ?? []).find((x: { subject_id: string }) => x.subject_id === subjectId)
      if (!chosen) { setError('This subject is not configured for the selected exam yet. Add an exam_subject row (see README) or pick another subject.'); setRows([]); setLoading(false); return }
      const { data: enr, error: enrErr } = await supabase.from('enrollments')
        .select('id,roll_number,students(full_name,student_code)')
        .eq('academic_year_id', yearId).eq('class_id', classId).eq('section_id', sectionId).order('roll_number')
      if (enrErr) throw enrErr
      const { data: mk } = await supabase.from('marks').select('*').eq('exam_subject_id', chosen.id)
      const byEnr = new Map((mk ?? []).map((m: { enrollment_id: string }) => [m.enrollment_id, m]))
      setRows(((enr ?? []) as unknown as Enrol[]).map((e) => {
        const m = byEnr.get(e.id) as { id?: string; cq?: number; mcq?: number; practical?: number; written?: number; is_absent?: boolean; status?: string } | undefined
        return {
          enrollmentId: e.id, roll: e.roll_number, name: e.students.full_name, code: e.students.student_code,
          cq: m?.cq != null ? String(m.cq) : '', mcq: m?.mcq != null ? String(m.mcq) : '',
          practical: m?.practical != null ? String(m.practical) : '', written: m?.written != null ? String(m.written) : '',
          absent: !!m?.is_absent, status: m?.status ?? 'missing', markId: m?.id,
        }
      }))
    } catch (err) { setError(err instanceof Error ? err.message : 'Load failed') }
    finally { setLoading(false) }
  }

  function setCell(i: number, field: 'cq' | 'mcq' | 'practical' | 'written' | 'absent', value: string | boolean) {
    setRows((rs) => rs.map((r, j) => j === i ? { ...r, [field]: value } : r))
  }
  function rowError(r: MarkRow): string | null {
    if (r.absent) return null
    for (const c of visibleComponents) {
      const v = r[c] === '' ? null : Number(r[c])
      const err = validateMark(v, maxima[c] ?? 0, false)
      if (err) return `${c.toUpperCase()}: ${err}`
    }
    return null
  }
  const pendingCount = rows.filter((r) => r.status !== 'submitted' && r.status !== 'approved').length
  // Breakdown of the loaded rows by status, so "N pending" is never a mystery:
  // pending = missing (no marks entered) + draft (saved, not submitted).
  const statusCounts = useMemo(() => {
    const counts = { missing: 0, draft: 0, submitted: 0, approved: 0 }
    rows.forEach((r) => { if (r.status in counts) counts[r.status as keyof typeof counts] += 1 })
    return counts
  }, [rows])

  async function saveAll(status: 'draft' | 'submitted') {
    if (!examSubject) return
    const bad = rows.map(rowError).filter(Boolean)
    if (bad.length) { setError(`Fix validation errors first: ${bad[0]}`); return }
    if (status === 'submitted') {
      const missing = rows.filter((r) => !r.absent && visibleComponents.every((c) => r[c] === ''))
      if (missing.length) { setError(`Cannot submit: ${missing.length} student(s) have no marks entered (missing ≠ absent ≠ zero). Enter marks or tick AB.`); return }
    }
    setSaving(true); setError(null)
    try {
      const payload = rows.map((r) => ({
        enrollment_id: r.enrollmentId, exam_subject_id: examSubject.id,
        cq: r.absent ? null : r.cq === '' ? null : Number(r.cq),
        mcq: r.absent ? null : r.mcq === '' ? null : Number(r.mcq),
        practical: r.absent ? null : r.practical === '' ? null : Number(r.practical),
        written: r.absent ? null : r.written === '' ? null : Number(r.written),
        is_absent: r.absent, status,
      }))
      const { error: upErr } = await supabase.from('marks').upsert(payload, { onConflict: 'enrollment_id,exam_subject_id' })
      if (upErr) throw upErr
      setMessage(status === 'submitted' ? `Submitted ${payload.length} mark(s) for approval.` : `Draft saved (${payload.length} rows).`)
      await loadStudents()
    } catch (err) {
      // Supabase returns errors as plain objects, not Error instances, so
      // `err instanceof Error` is false and the real message was hidden
      // behind the generic 'Save failed'. Read .message off whatever was thrown.
      const msg = err instanceof Error ? err.message : (err as { message?: string } | null)?.message
      setError(msg ?? 'Save failed')
    }
    finally { setSaving(false) }
  }

  /** Approve (or send back) one submitted mark. Admins and head teachers only. */
  async function setMarkStatus(r: MarkRow, next: 'approved' | 'submitted') {
    if (!r.markId) return
    setSaving(true); setError(null); setMessage(null)
    try {
      const { error: upErr } = await supabase.from('marks').update({ status: next }).eq('id', r.markId)
      if (upErr) throw upErr
      setMessage(next === 'approved' ? `Approved marks for ${r.name}.` : `Sent ${r.name}'s marks back to submitted.`)
      await loadStudents()
    } catch (err) { setError(err instanceof Error ? err.message : 'Update failed') }
    finally { setSaving(false) }
  }

  /** Bulk paste from Excel: tab/newline separated numbers, one student per row, CQ/MCQ/Practical/Written columns. */
  function onPaste(e: React.ClipboardEvent, rowIdx: number) {
    const text = e.clipboardData.getData('text')
    if (!text.includes('\t') && !text.includes('\n')) return
    e.preventDefault()
    const lines = text.trim().split(/\r?\n/)
    setRows((rs) => {
      const next = [...rs]
      lines.forEach((line, k) => {
        const cells = line.split('\t')
        const target = next[rowIdx + k]
        if (!target) return
        visibleComponents.forEach((c, j) => { if (cells[j] !== undefined && cells[j] !== '') target[c] = cells[j].trim() })
      })
      return next
    })
    setMessage('Pasted values applied — review, then Save Draft.')
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>, rowIdx: number, colIdx: number) {
    const inputs = gridRef.current?.querySelectorAll<HTMLInputElement>('input[data-cell]')
    if (!inputs) return
    const cols = visibleComponents.length
    const idx = rowIdx * cols + colIdx
    if (e.key === 'Enter' || e.key === 'ArrowDown') { e.preventDefault(); inputs[idx + cols]?.focus() }
    if (e.key === 'ArrowUp') { e.preventDefault(); inputs[idx - cols]?.focus() }
    if (e.key === 'ArrowRight') { inputs[idx + 1]?.focus() }
    if (e.key === 'ArrowLeft') { inputs[idx - 1]?.focus() }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-navy-700">Marks Entry</h1>
      <Card>
        <CardHeader title="Filters" sub="Students load automatically in roll-number order once all filters are set." />
        <div className="flex flex-wrap gap-3 p-5">
          <Select value={yearId} onChange={(e) => setYearId(e.target.value)}><option value="">Year…</option>{years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}</Select>
          <Select value={examId} onChange={(e) => setExamId(e.target.value)}><option value="">Exam…</option>{exams.filter((x) => !yearId || x.academic_year_id === yearId).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
          <Select value={classId} onChange={(e) => { setClassId(e.target.value); setSectionId(''); setSubjectId('') }}><option value="">Class…</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
          <Select value={sectionId} onChange={(e) => setSectionId(e.target.value)}><option value="">Section…</option>{sections.filter((s) => !classId || s.class_id === classId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
          <Select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}><option value="">Subject…</option>{classSubjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
          <Btn onClick={loadStudents} disabled={loading}>{loading ? 'Loading…' : 'Load Students'}</Btn>
        </div>
        {examSubject && <p className="px-5 pb-4 text-sm text-gray-500">Component maxima — {visibleComponents.map((c) => `${c.toUpperCase()} ${maxima[c]}`).join(' · ')} · Full marks {examSubject.subjects.full_marks}. Marks above a maximum are rejected on the frontend and by the database trigger.</p>}
        {error && <p className="px-5 pb-4 text-sm text-red-600">{error}</p>}
        {message && <p className="px-5 pb-4 text-sm text-emerald-700">{message}</p>}
      </Card>
      {rows.length > 0 && (
        <Card>
          <CardHeader title={`${examSubject?.subjects.name ?? 'Subject'} — ${rows.length} students`} action={<Badge tone={pendingCount ? 'amber' : 'green'}>{pendingCount} pending</Badge>} />
          <div className="flex flex-wrap items-center gap-2 border-b px-5 py-3 text-xs text-gray-600">
            <span className="font-medium text-gray-700">Status:</span>
            <Badge tone="gray">Missing {statusCounts.missing}</Badge>
            <Badge tone="amber">Draft {statusCounts.draft}</Badge>
            <Badge tone="blue">Submitted {statusCounts.submitted}</Badge>
            <Badge tone="green">Approved {statusCounts.approved}</Badge>
            <span className="text-gray-500">Pending = missing + draft. {canApprove ? 'Approve a submitted mark with the button in its row.' : 'An admin or head teacher approves submitted marks here.'}</span>
          </div>
          <div className="overflow-x-auto">
            <table ref={gridRef} className="w-full text-sm">
              <thead><tr className="border-b bg-gray-50 text-left text-gray-500">
                <th className="px-4 py-3">Roll</th><th className="sticky left-0 bg-gray-50 px-4 py-3 shadow-[1px_0_0_0_#e5e7eb]">Student</th>
                {visibleComponents.map((c) => <th key={c} className="px-2 py-3">{c.toUpperCase()} (max {maxima[c]})</th>)}
                <th className="px-4 py-3">Total</th><th className="px-4 py-3">Absent</th><th className="px-4 py-3">Status</th><th className="px-4 py-3">Error</th>{canApprove && <th className="px-4 py-3 text-right">Actions</th>}
              </tr></thead>
              <tbody>{rows.map((r, i) => {
                const total = r.absent ? 'AB' : visibleComponents.reduce((a, c) => a + (r[c] === '' ? 0 : Number(r[c]) || 0), 0)
                const err = rowError(r)
                return (
                  <tr key={r.enrollmentId} className="border-b hover:bg-gray-50">
                    <td className="px-4 py-2 font-medium">{r.roll}</td>
                    <td className="sticky left-0 bg-white px-4 py-2 shadow-[1px_0_0_0_#e5e7eb]">{r.name}<span className="block text-xs text-gray-400">{r.code}</span></td>
                    {visibleComponents.map((c, j) => (
                      <td key={c} className="px-1 py-2">
                        <input data-cell value={r[c]} disabled={r.absent} inputMode="decimal"
                          onChange={(e) => setCell(i, c, e.target.value)}
                          onPaste={(e) => onPaste(e, i)}
                          onKeyDown={(e) => onKeyDown(e, i, j)}
                          className="w-20 rounded border border-gray-300 px-2 py-1 text-center focus:border-emerald-500 focus:outline-none disabled:bg-gray-100" />
                      </td>))}
                    <td className="px-4 py-2 font-medium">{total}</td>
                    <td className="px-4 py-2 text-center"><input type="checkbox" checked={r.absent} onChange={(e) => setCell(i, 'absent', e.target.checked)} /></td>
                    <td className="px-4 py-2"><Badge tone={r.status === 'submitted' ? 'blue' : r.status === 'approved' ? 'green' : r.status === 'missing' ? 'gray' : 'amber'}>{r.status}</Badge></td>
                    <td className="px-4 py-2 text-xs text-red-600">{err ?? ''}</td>
                    {canApprove && (
                      <td className="px-4 py-2 text-right">
                        {r.markId && r.status === 'submitted' && (
                          <button className="text-emerald-700 hover:underline" disabled={saving} onClick={() => setMarkStatus(r, 'approved')}>Approve</button>)}
                        {r.markId && r.status === 'approved' && (
                          <button className="text-amber-700 hover:underline" disabled={saving} onClick={() => setMarkStatus(r, 'submitted')}>Unapprove</button>)}
                      </td>)}
                  </tr>)
              })}</tbody>
            </table>
          </div>
          <div className="flex flex-wrap gap-3 p-5">
            <Btn onClick={() => saveAll('draft')} disabled={saving}>{saving ? 'Saving…' : 'Save Draft'}</Btn>
            <Btn onClick={() => saveAll('submitted')} disabled={saving} className="bg-navy-700 hover:bg-navy-600">Submit for Approval</Btn>
            <BtnGhost onClick={loadStudents}>Reload</BtnGhost>
            <span className="text-xs text-gray-500 self-center">Tip: paste a block copied from Excel ({visibleComponents.map((c) => c.toUpperCase()).join(' / ')} columns, in that order) into any cell. Arrow keys / Enter move between cells. Missing ≠ Absent (AB) ≠ 0.</span>
          </div>
        </Card>)}
      {rows.length === 0 && !loading && <Card><Empty text="No students loaded yet — set the filters and click Load Students." /></Card>}
    </div>
  )
}
