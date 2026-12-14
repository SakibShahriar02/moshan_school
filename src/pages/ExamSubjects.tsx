import { useEffect, useState } from 'react'
import { useUnsavedGuard } from '../lib/unsaved'
import { supabase } from '../lib/supabase'
import { Card, CardHeader, Btn, Input, Select, Empty, Loading } from '../components/ui'

interface Subject { id: string; name: string; code: string; full_marks: number; class_level: number | null }
interface ExamSubjectRow { id: string; exam_id: string; subject_id: string; components: Record<string, number>; pass_mark: number }
interface RowState { included: boolean; rowId: string | null; written: number; cq: number; mcq: number; practical: number; passMark: number; passMarkManual: boolean }

const COMPONENTS = ['written', 'cq', 'mcq', 'practical'] as const
type Component = (typeof COMPONENTS)[number]
/** The school's convention: the combined pass mark is 33% of the full marks, rounded (100 -> 33, 50 -> 17, 80 -> 26). */
const autoPass = (full: number) => Math.round((full * 33) / 100)
const sumMax = (r: Pick<RowState, 'written' | 'cq' | 'mcq' | 'practical'>) => r.written + r.cq + r.mcq + r.practical

const DEFAULT_ROW = (s: Subject): RowState => ({ included: false, rowId: null, written: s.full_marks, cq: 0, mcq: 0, practical: 0, passMark: autoPass(s.full_marks), passMarkManual: false })

/** Configure which subjects belong to each exam, their component maxima (CQ / MCQ / Practical / Written), and the subject's one combined pass mark. There is no separate pass mark per component: a student passes the subject when the combined total reaches the combined pass mark. Marks Entry refuses a subject that has no row here. */
export default function ExamSubjects() {
  const [exams, setExams] = useState<{ id: string; name: string }[]>([])
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [examId, setExamId] = useState('')
  const [rows, setRows] = useState<Record<string, RowState>>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Serialized copy of the rows as last loaded/saved, so leaving (or
  // switching exam) with unsaved edits warns first.
  const [savedSnapshot, setSavedSnapshot] = useState('')
  const serializeRows = (rs: Record<string, RowState>) => JSON.stringify(subjects.map((s) => {
    const r = rs[s.id]
    return r ? [s.id, r.included, r.written, r.cq, r.mcq, r.practical, r.passMark, r.passMarkManual] : [s.id]
  }))
  const dirty = !!examId && savedSnapshot !== '' && serializeRows(rows) !== savedSnapshot
  useUnsavedGuard('exam-subjects', dirty)

  useEffect(() => {
    ;(async () => {
      const [e, s] = await Promise.all([
        supabase.from('exams').select('id,name').order('name'),
        supabase.from('subjects').select('id,name,code,full_marks,class_level').order('code'),
      ])
      setExams((e.data ?? []) as never)
      setSubjects((s.data ?? []) as never)
      if (e.data?.length) setExamId(e.data[0].id)
      setLoading(false)
    })()
  }, [])

  useEffect(() => {
    if (!examId || subjects.length === 0) return
    ;(async () => {
      setLoading(true); setError(null); setMessage(null)
      const { data, error: err } = await supabase.from('exam_subjects').select('*').eq('exam_id', examId)
      if (err) { setError(err.message); setLoading(false); return }
      const bySubject = new Map(((data ?? []) as ExamSubjectRow[]).map((r) => [r.subject_id, r]))
      const next: Record<string, RowState> = {}
      subjects.forEach((s) => {
        const existing = bySubject.get(s.id)
        if (!existing) { next[s.id] = DEFAULT_ROW(s); return }
        const written = existing.components.written ?? 0
        const cq = existing.components.cq ?? 0
        const mcq = existing.components.mcq ?? 0
        const practical = existing.components.practical ?? 0
        next[s.id] = {
          included: true, rowId: existing.id, written, cq, mcq, practical,
          passMark: existing.pass_mark,
          // A stored pass mark that matches 33% of the configured maxima is
          // still automatic (it follows future changes); one that differs
          // was set by hand and stays.
          passMarkManual: existing.pass_mark !== autoPass(written + cq + mcq + practical),
        }
      })
      setRows(next)
      setSavedSnapshot(JSON.stringify(subjects.map((s) => {
        const r = next[s.id]
        return r ? [s.id, r.included, r.written, r.cq, r.mcq, r.practical, r.passMark, r.passMarkManual] : [s.id]
      })))
      setLoading(false)
    })()
  }, [examId, subjects])

  function setRow(id: string, patch: Partial<RowState>) {
    setRows((rs) => ({ ...rs, [id]: { ...rs[id], ...patch } }))
  }

  /** Changing a component's maximum re-derives the combined pass mark (33%
      of the total maxima) — unless the pass mark was set by hand, in which
      case the hand-set value is kept. Typing the pass mark back to its auto
      value makes it automatic again, so an auto value can never get stuck
      at a stale number. */
  function setMax(id: string, c: Component, value: number) {
    setRows((rs) => {
      const r = rs[id]
      const next = { ...r, [c]: value }
      if (!r.passMarkManual) next.passMark = autoPass(sumMax(next))
      return { ...rs, [id]: next }
    })
  }

  /** Typing the combined pass mark by hand keeps it; typing it back to 33%
      of the total maxima makes it automatic again. */
  function setPassMark(id: string, value: number) {
    setRows((rs) => {
      const r = rs[id]
      return { ...rs, [id]: { ...r, passMark: value, passMarkManual: value !== autoPass(sumMax(r)) } }
    })
  }

  async function save() {
    setError(null); setMessage(null)
    const included = subjects.filter((s) => rows[s.id]?.included)
    const bad = included.find((s) => sumMax(rows[s.id]) !== s.full_marks)
    if (bad) { setError(`Components for ${bad.name} must add up to its full marks (${bad.full_marks}). Fix the numbers first.`); return }
    for (const s of included) {
      const r = rows[s.id]
      if (r.passMark < 0 || r.passMark > s.full_marks) { setError(`Combined pass mark for ${s.name} (${r.passMark}) must be between 0 and its full marks (${s.full_marks}).`); return }
    }
    setSaving(true)
    try {
      const upserts = included.map((s) => {
        const r = rows[s.id]
        return { exam_id: examId, subject_id: s.id, components: { written: r.written, cq: r.cq, mcq: r.mcq, practical: r.practical }, pass_mark: r.passMark }
      })
      if (upserts.length) {
        const { error: upErr } = await supabase.from('exam_subjects').upsert(upserts, { onConflict: 'exam_id,subject_id' })
        if (upErr) throw upErr
      }
      const toDelete = subjects.filter((s) => !rows[s.id]?.included && rows[s.id]?.rowId).map((s) => rows[s.id].rowId as string)
      if (toDelete.length) {
        const { error: delErr } = await supabase.from('exam_subjects').delete().in('id', toDelete)
        if (delErr) throw delErr
      }
      setSavedSnapshot(serializeRows(rows))
      setMessage(`Saved: ${included.length} subject(s) configured for this exam.`)
    } catch (err) { setError(err instanceof Error ? err.message : 'Save failed') }
    finally { setSaving(false) }
  }

  if (loading && subjects.length === 0) return <Loading />
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-navy-700">Exam Subjects</h1>
      <Card>
        <CardHeader title="Configure subjects for an exam" sub="Marks Entry only accepts a subject that is configured here. Component maxima must add up to the subject's full marks — the workbook uses combined totals, so the whole mark goes in Written unless the school splits it into CQ / MCQ / Practical. Each subject has ONE combined pass mark: a student passes the subject when the combined total (all components added together) reaches it. There is no separate pass mark for Written, CQ, MCQ or Practical — a weak component only lowers the combined total. The combined pass mark fills in as 33% of the full marks (33 for a 100-mark subject, 17 for a 50-mark one) and stays changeable: typing a different value keeps it, and typing the 33% value back makes it follow the maxima again. For a combined subject like Bangla 1st + 2nd paper, the two papers' pass marks are added together (33 + 33 = 66 out of 200)." />
        <div className="flex flex-wrap gap-3 p-5">
          <Select value={examId} onChange={(e) => { if (dirty && !window.confirm('You have unsaved changes to this exam’s configuration. Switch exam without saving?')) return; setExamId(e.target.value) }}>
            <option value="">Exam…</option>
            {exams.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </Select>
          <Btn onClick={save} disabled={saving || !examId}>{saving ? 'Saving…' : 'Save Configuration'}</Btn>
          {dirty && <span className="self-center text-sm text-amber-600">Unsaved changes</span>}
        </div>
        {message && <p className="px-5 pb-4 text-sm text-emerald-700">{message}</p>}
        {error && <p className="px-5 pb-4 text-sm text-red-600">{error}</p>}
      </Card>
      <Card>
        <CardHeader title={examId ? `Subjects (${subjects.filter((s) => rows[s.id]?.included).length} of ${subjects.length} included)` : 'Subjects'} />
        {loading ? <Loading /> : !examId ? <Empty text="Choose an exam above." /> : subjects.length === 0 ? <Empty text="No subjects yet — add them on the Subjects page first." /> : (
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="border-b bg-gray-50 text-left text-gray-500">
              <th className="px-4 py-3">Included</th><th className="px-4 py-3">Subject</th><th className="px-4 py-3">Full marks</th>
              {COMPONENTS.map((c) => (
                <th key={c} className="px-2 py-3">{c === 'written' ? 'Written' : c.toUpperCase()}<span className="block text-[11px] font-normal normal-case text-gray-400">maximum</span></th>
              ))}
              <th className="px-2 py-3">Combined pass<span className="block text-[11px] font-normal normal-case text-gray-400">pass mark</span></th>
            </tr></thead>
            <tbody>{subjects.map((s) => {
              const r = rows[s.id] ?? DEFAULT_ROW(s)
              const sum = sumMax(r)
              const passBad = r.passMark < 0 || r.passMark > s.full_marks
              return (
                <tr key={s.id} className="border-b hover:bg-gray-50">
                  <td className="px-4 py-2 text-center"><input type="checkbox" checked={r.included} onChange={(e) => setRow(s.id, { included: e.target.checked })} /></td>
                  <td className="px-4 py-2">{s.name} <span className="text-xs text-gray-400">({s.code}{s.class_level ? ` · Class ${s.class_level}` : ''})</span>{r.included && sum !== s.full_marks && <span className="block text-xs text-red-600">Components add to {sum}, must be {s.full_marks}</span>}{r.included && passBad && <span className="block text-xs text-red-600">Combined pass mark ({r.passMark}) must be between 0 and {s.full_marks}</span>}</td>
                  <td className="px-4 py-2">{s.full_marks}</td>
                  {COMPONENTS.map((c) => (
                    <td key={c} className="px-1 py-2">
                      <input type="number" min={0} value={r[c]} disabled={!r.included}
                        onChange={(e) => setMax(s.id, c, Number(e.target.value))}
                        title={`${c === 'written' ? 'Written' : c.toUpperCase()} maximum`}
                        className="w-20 rounded border border-gray-300 px-2 py-1 text-center disabled:bg-gray-100" />
                    </td>))}
                  <td className="px-1 py-2">
                    <input type="number" min={0} value={r.passMark} disabled={!r.included}
                      onChange={(e) => setPassMark(s.id, Number(e.target.value))}
                      title="Combined pass mark for the subject's total"
                      className="w-20 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-center disabled:bg-gray-100" />
                  </td>
                </tr>)
            })}</tbody>
          </table></div>)}
      </Card>
    </div>
  )
}
