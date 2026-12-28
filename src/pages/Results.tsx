import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { callPublishResults } from '../lib/api'
import { Card, CardHeader, Btn, BtnGhost, Select, Empty, Loading, Badge } from '../components/ui'

const FLOW = ['draft', 'submitted', 'approved', 'published', 'locked'] as const

export default function Results() {
  const [exams, setExams] = useState<{ id: string; name: string; academic_year_id: string }[]>([])
  const [examId, setExamId] = useState('')
  const [results, setResults] = useState<{ id: string; total_marks: number; gpa: number; grade: string; status: string; passed: boolean; merit_position: number | null; enrollments: { roll_number: number; students: { full_name: string; student_code: string }; classes: { name: string; level: number }; sections: { name: string } } }[]>([])
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    supabase.from('exams').select('id,name,academic_year_id').then(({ data }) => setExams((data ?? []) as never))
  }, [])

  async function load() {
    if (!examId) return
    setLoading(true)
    // Page through: an unpaged select silently stops at 1000 rows, which
    // would hide the unranked tail of a whole-school exam and present the
    // truncated count as the total.
    const all: unknown[] = []
    let err: { message: string } | null = null
    for (let from = 0; ; from += 1000) {
      const { data, error: pageErr } = await supabase.from('results')
        .select('id,total_marks,gpa,grade,status,passed,merit_position,enrollments(roll_number,students(full_name,student_code),classes(name,level),sections(name))')
        .eq('exam_id', examId)
        .order('merit_position', { ascending: true, nullsFirst: false })
        .order('total_marks', { ascending: false })
        .order('id')
        .range(from, from + 999)
      if (pageErr) { err = pageErr; break }
      all.push(...(data ?? []))
      if (!data || data.length < 1000) break
    }
    if (err) setError(err.message)
    else {
      setError(null)
      // Display order: class, then section, then merit. Merit is
      // section-wise (0024), so ordering by merit alone interleaves
      // the sections (A1, B1, A2, B2…) and reads as if the ranks were
      // class-wide. Grouping matches Print all and the Merit List.
      // Unranked results sit last in their section; total, then roll,
      // break ties inside a shared rank.
      const sorted = (all as typeof results).sort((a, b) => {
        const byClass = (a.enrollments.classes.level ?? 0) - (b.enrollments.classes.level ?? 0)
        if (byClass !== 0) return byClass
        const bySection = a.enrollments.sections.name.localeCompare(b.enrollments.sections.name)
        if (bySection !== 0) return bySection
        const ma = a.merit_position ?? Number.MAX_SAFE_INTEGER
        const mb = b.merit_position ?? Number.MAX_SAFE_INTEGER
        if (ma !== mb) return ma - mb
        if (a.total_marks !== b.total_marks) return b.total_marks - a.total_marks
        return a.enrollments.roll_number - b.enrollments.roll_number
      })
      setResults(sorted)
    }
    setLoading(false)
  }
  useEffect(() => { load() }, [examId])

  async function advance(id: string, next: string) {
    // Publishing is the server RPC's job (it recomputes totals, GPA and
    // merit and rewrites subject rows). A bare status update to
    // 'published' would re-publish stale values after an unlock, so it
    // is refused here as well as hidden in the table below.
    if (next === 'published') { setError('Use Calculate & Publish to publish — it recomputes totals, GPA and merit on the server.'); return }
    setBusy(true); setError(null)
    const { error: err } = await supabase.from('results').update({ status: next }).eq('id', id)
    if (err) setError(err.message)
    else { setMessage(`Result moved to ${next}.`); await load() }
    setBusy(false)
  }
  async function publish() {
    if (!examId) return
    if (!confirm('Publish results? The server will verify every required mark is complete, compute GPA server-side and rank merit positions. Incomplete results will block publishing.')) return
    setBusy(true); setError(null); setMessage(null)
    try {
      const data = await callPublishResults(examId)
      setMessage(`Published ${String((data as { published?: number })?.published ?? '')} result(s) for this exam.`)
      await load()
    } catch (err) {
      // Supabase returns RPC errors as plain objects, not Error instances,
      // so `err instanceof Error` is false and the real message was hidden
      // behind the generic text. Read .message off whatever was thrown.
      const msg = err instanceof Error ? err.message : (err as { message?: string } | null)?.message
      setError(msg ?? 'Publish failed — check that all marks are entered and submitted.')
    }
    finally { setBusy(false) }
  }
  async function unlock(id: string) {
    if (!confirm('Unlock this published result for correction? The unlock is recorded in the audit log.')) return
    setBusy(true)
    // Clear the merit rank with the unlock: an unpublished result under
    // correction must not keep showing its old rank anywhere.
    const { error: err } = await supabase.from('results').update({ status: 'approved', merit_position: null }).eq('id', id)
    if (err) setError(err.message); else await load()
    setBusy(false)
  }

  const nextOf = (s: string) => {
    const i = FLOW.indexOf(s as (typeof FLOW)[number])
    const next = i >= 0 && i < FLOW.length - 1 ? FLOW[i + 1] : null
    // 'published' is reachable only through Calculate & Publish (the
    // server RPC), never through a bare status move.
    return next === 'published' ? null : next
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-navy-700">Result Processing</h1>
      <Card>
        <CardHeader title="Workflow" sub="Draft → Submitted → Approved → Published → Locked. Published results cannot be edited without an authorized unlock; every change is written to the audit log." />
        <div className="flex flex-wrap gap-2 p-5">
          {FLOW.map((s, i) => (
            <span key={s} className="flex items-center gap-2">
              <Badge tone={s === 'published' ? 'green' : s === 'locked' ? 'blue' : 'gray'}>{s}</Badge>
              {i < FLOW.length - 1 && <span className="text-gray-400">→</span>}
            </span>))}
        </div>
        <div className="flex flex-wrap gap-3 px-5 pb-5">
          <Select value={examId} onChange={(e) => setExamId(e.target.value)}><option value="">Select exam…</option>{exams.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
          <Btn onClick={publish} disabled={!examId || busy}>{busy ? 'Working…' : 'Calculate & Publish (server-side)'}</Btn>
          <BtnGhost onClick={load}>Refresh</BtnGhost>
        </div>
        {message && <p className="px-5 pb-4 text-sm text-emerald-700">{message}</p>}
        {error && <p className="px-5 pb-4 text-sm text-red-600">{error}</p>}
      </Card>
      <Card>
        <CardHeader title={`Results (${results.length})`} />
        {loading ? <Loading /> : results.length === 0 ? <Empty text="No results for this exam yet. Publish from above once all marks are submitted." /> : (
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="border-b bg-gray-50 text-left text-gray-500"><th className="px-5 py-3">Merit</th><th className="px-5 py-3">Class</th><th className="px-5 py-3">Section</th><th className="px-5 py-3">Roll</th><th className="px-5 py-3">Student</th><th className="px-5 py-3">Total</th><th className="px-5 py-3">GPA</th><th className="px-5 py-3">Grade</th><th className="px-5 py-3">Result</th><th className="px-5 py-3">Status</th><th className="px-5 py-3 text-right">Actions</th></tr></thead>
            <tbody>{results.map((r) => (
              <tr key={r.id} className="border-b hover:bg-gray-50">
                {/* Merit ranks everyone (0023): passed first, then failed. */}
                <td className="px-5 py-3">{r.merit_position ?? '—'}</td>
                <td className="px-5 py-3">{r.enrollments.classes.name}</td>
                <td className="px-5 py-3">{r.enrollments.sections.name}</td>
                <td className="px-5 py-3">{r.enrollments.roll_number}</td>
                <td className="px-5 py-3">{r.enrollments.students.full_name}<span className="block text-xs text-gray-400">{r.enrollments.students.student_code}</span></td>
                <td className="px-5 py-3">{r.total_marks}</td>
                <td className="px-5 py-3">{r.gpa.toFixed(2)}</td>
                <td className="px-5 py-3">{r.grade}</td>
                <td className="px-5 py-3"><Badge tone={r.passed ? 'green' : 'red'}>{r.passed ? 'Pass' : 'Fail'}</Badge></td>
                <td className="px-5 py-3 capitalize">{r.status}</td>
                <td className="px-5 py-3 text-right space-x-2">
                  {nextOf(r.status) && r.status !== 'published' && r.status !== 'locked' && (
                    <button className="text-emerald-700 hover:underline" disabled={busy} onClick={() => advance(r.id, nextOf(r.status)!)}>Move to {nextOf(r.status)}</button>)}
                  {(r.status === 'published' || r.status === 'locked') && (
                    <button className="text-amber-700 hover:underline" disabled={busy} onClick={() => unlock(r.id)}>Unlock</button>)}
                </td>
              </tr>))}</tbody>
          </table></div>)}
      </Card>
    </div>
  )
}
