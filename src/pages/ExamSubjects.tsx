import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { Card, CardHeader, Btn, Input, Select, Empty, Loading } from '../components/ui'

interface Subject { id: string; name: string; code: string; full_marks: number; class_level: number | null }
interface ExamSubjectRow { id: string; exam_id: string; subject_id: string; components: Record<string, number>; pass_mark: number; pass_marks?: Record<string, number> }
interface RowState { included: boolean; rowId: string | null; written: number; cq: number; mcq: number; practical: number; passMark: number; passWritten: number; passCq: number; passMcq: number; passPractical: number }

const COMPONENTS = ['written', 'cq', 'mcq', 'practical'] as const
type Component = (typeof COMPONENTS)[number]
const PASS_KEY: Record<Component, 'passWritten' | 'passCq' | 'passMcq' | 'passPractical'> = { written: 'passWritten', cq: 'passCq', mcq: 'passMcq', practical: 'passPractical' }
/** The school's convention: a component's pass mark is 33% of its maximum, rounded (70 -> 23, 30 -> 10, 10 -> 3, 100 -> 33). */
const autoPass = (max: number) => Math.round((max * 33) / 100)

const DEFAULT_ROW = (s: Subject): RowState => ({ included: false, rowId: null, written: s.full_marks, cq: 0, mcq: 0, practical: 0, passMark: autoPass(s.full_marks), passWritten: autoPass(s.full_marks), passCq: 0, passMcq: 0, passPractical: 0 })

/** Configure which subjects belong to each exam, their component maxima (CQ / MCQ / Practical / Written), each component's own pass mark, and the pass mark for the subject's combined total. Marks Entry refuses a subject that has no row here. */
export default function ExamSubjects() {
  const [exams, setExams] = useState<{ id: string; name: string }[]>([])
  const [subjects, setSubjects] = useState<Subject[]>([])
  const [examId, setExamId] = useState('')
  const [rows, setRows] = useState<Record<string, RowState>>({})
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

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
        next[s.id] = existing
          ? { included: true, rowId: existing.id, written: existing.components.written ?? 0, cq: existing.components.cq ?? 0, mcq: existing.components.mcq ?? 0, practical: existing.components.practical ?? 0, passMark: existing.pass_mark,
              passWritten: existing.pass_marks?.written ?? autoPass(existing.components.written ?? 0),
              passCq: existing.pass_marks?.cq ?? autoPass(existing.components.cq ?? 0),
              passMcq: existing.pass_marks?.mcq ?? autoPass(existing.components.mcq ?? 0),
              passPractical: existing.pass_marks?.practical ?? autoPass(existing.components.practical ?? 0) }
          : DEFAULT_ROW(s)
      })
      setRows(next)
      setLoading(false)
    })()
  }, [examId, subjects])

  function setRow(id: string, patch: Partial<RowState>) {
    setRows((rs) => ({ ...rs, [id]: { ...rs[id], ...patch } }))
  }

  /** Changing a component's maximum re-derives its pass mark (33% of the
      maximum) — unless the pass mark was set by hand to something else, in
      which case the hand-set value is kept. The Total pass follows the sum
      of the maxima the same way (33% of the total), unless it was set by
      hand. */
  function setMax(id: string, c: Component, value: number) {
    setRows((rs) => {
      const r = rs[id]
      const pk = PASS_KEY[c]
      const nextPass = (r[pk] === autoPass(r[c]) || r[pk] === 0) ? autoPass(value) : r[pk]
      const oldSum = r.written + r.cq + r.mcq + r.practical
      const newSum = oldSum - r[c] + value
      const nextTotal = (r.passMark === autoPass(oldSum) || r.passMark === 0) ? autoPass(newSum) : r.passMark
      return { ...rs, [id]: { ...r, [c]: value, [pk]: nextPass, passMark: nextTotal } }
    })
  }

  async function save() {
    setError(null); setMessage(null)
    const included = subjects.filter((s) => rows[s.id]?.included)
    const bad = included.find((s) => {
      const r = rows[s.id]
      return r.written + r.cq + r.mcq + r.practical !== s.full_marks
    })
    if (bad) { setError(`Components for ${bad.name} must add up to its full marks (${bad.full_marks}). Fix the numbers first.`); return }
    for (const s of included) {
      const r = rows[s.id]
      for (const c of COMPONENTS) {
        const p = r[PASS_KEY[c]]
        if (p < 0 || p > r[c]) { setError(`Pass mark for ${s.name} ${c === 'written' ? 'Written' : c.toUpperCase()} (${p}) must be between 0 and its maximum (${r[c]}).`); return }
      }
    }
    setSaving(true)
    try {
      const upserts = included.map((s) => {
        const r = rows[s.id]
        return { exam_id: examId, subject_id: s.id, components: { written: r.written, cq: r.cq, mcq: r.mcq, practical: r.practical }, pass_mark: r.passMark, pass_marks: { written: r.passWritten, cq: r.passCq, mcq: r.passMcq, practical: r.passPractical } }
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
      setMessage(`Saved: ${included.length} subject(s) configured for this exam.`)
    } catch (err) { setError(err instanceof Error ? err.message : 'Save failed') }
    finally { setSaving(false) }
  }

  if (loading && subjects.length === 0) return <Loading />
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-navy-700">Exam Subjects</h1>
      <Card>
        <CardHeader title="Configure subjects for an exam" sub="Marks Entry only accepts a subject that is configured here. Component maxima must add up to the subject's full marks — the workbook uses combined totals, so the whole mark goes in Written unless the school splits it into CQ / MCQ / Practical. Under each component the first number is its maximum and the second (amber) is that component's own pass mark — e.g. Written 70 → pass 23, MCQ 30 → pass 10, Practical 10 → pass 3. Changing a maximum fills in 33% of it as the pass mark until you type a different one. The Total pass column is the pass mark for the subject's combined total — it fills in as 33% of the full marks (33 for a 100-mark subject, 17 for a 50-mark one) and stays changeable, just like each component's pass mark." />
        <div className="flex flex-wrap gap-3 p-5">
          <Select value={examId} onChange={(e) => setExamId(e.target.value)}>
            <option value="">Exam…</option>
            {exams.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </Select>
          <Btn onClick={save} disabled={saving || !examId}>{saving ? 'Saving…' : 'Save Configuration'}</Btn>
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
                <th key={c} className="px-2 py-3">{c === 'written' ? 'Written' : c.toUpperCase()}<span className="block text-[11px] font-normal normal-case text-gray-400">max / pass</span></th>
              ))}
              <th className="px-2 py-3">Total pass</th>
            </tr></thead>
            <tbody>{subjects.map((s) => {
              const r = rows[s.id] ?? DEFAULT_ROW(s)
              const sum = r.written + r.cq + r.mcq + r.practical
              const passOver = COMPONENTS.find((c) => r[PASS_KEY[c]] < 0 || r[PASS_KEY[c]] > r[c])
              return (
                <tr key={s.id} className="border-b hover:bg-gray-50">
                  <td className="px-4 py-2 text-center"><input type="checkbox" checked={r.included} onChange={(e) => setRow(s.id, { included: e.target.checked })} /></td>
                  <td className="px-4 py-2">{s.name} <span className="text-xs text-gray-400">({s.code}{s.class_level ? ` · Class ${s.class_level}` : ''})</span>{r.included && sum !== s.full_marks && <span className="block text-xs text-red-600">Components add to {sum}, must be {s.full_marks}</span>}{r.included && passOver && <span className="block text-xs text-red-600">Pass for {passOver === 'written' ? 'Written' : passOver.toUpperCase()} ({r[PASS_KEY[passOver]]}) must be between 0 and its max ({r[passOver]})</span>}</td>
                  <td className="px-4 py-2">{s.full_marks}</td>
                  {COMPONENTS.map((c) => (
                    <td key={c} className="px-1 py-2">
                      <input type="number" min={0} value={r[c]} disabled={!r.included}
                        onChange={(e) => setMax(s.id, c, Number(e.target.value))}
                        title={`${c === 'written' ? 'Written' : c.toUpperCase()} maximum`}
                        className="w-20 rounded border border-gray-300 px-2 py-1 text-center disabled:bg-gray-100" />
                      <input type="number" min={0} value={r[PASS_KEY[c]]} disabled={!r.included}
                        onChange={(e) => setRow(s.id, { [PASS_KEY[c]]: Number(e.target.value) } as Partial<RowState>)}
                        title={`${c === 'written' ? 'Written' : c.toUpperCase()} pass mark`}
                        className="mt-1 w-20 rounded border border-amber-300 bg-amber-50 px-2 py-1 text-center disabled:bg-gray-100" />
                    </td>))}
                  <td className="px-1 py-2">
                    <input type="number" min={0} value={r.passMark} disabled={!r.included}
                      onChange={(e) => setRow(s.id, { passMark: Number(e.target.value) })}
                      title="Pass mark for the subject's combined total"
                      className="w-20 rounded border border-gray-300 px-2 py-1 text-center disabled:bg-gray-100" />
                  </td>
                </tr>)
            })}</tbody>
          </table></div>)}
      </Card>
    </div>
  )
}
