import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { useSchoolName } from '../lib/useSchoolName'
import { Card, CardHeader, Btn, Select, Empty, Loading, Badge } from '../components/ui'
import { exportTabulation, type TabulationRow } from '../lib/excel'
import { loadTabulationRows } from '../lib/tabulation'

export default function Tabulation() {
  const schoolName = useSchoolName()
  const [exams, setExams] = useState<{ id: string; name: string }[]>([])
  const [classes, setClasses] = useState<{ id: string; name: string }[]>([])
  const [examId, setExamId] = useState('')
  const [classId, setClassId] = useState('')
  const [rows, setRows] = useState<TabulationRow[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    supabase.from('exams').select('id,name').then(({ data }) => setExams((data ?? []) as never))
    supabase.from('classes').select('id,name').order('level').then(({ data }) => setClasses((data ?? []) as never))
  }, [])

  async function load() {
    if (!examId || !classId) { setError('Select exam and class.'); return }
    setLoading(true); setError(null)
    try {
      setRows(await loadTabulationRows(examId, classId))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load tabulation')
    } finally { setLoading(false) }
  }

  const subjects = rows[0]?.subjects.map((s) => s.name) ?? []

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-navy-700">Tabulation Sheets</h1>
      <Card>
        <CardHeader title="Class-wise Tabulation" sub="Subject-wise marks are joined from result_subjects once results are published; totals, GPA, merit and pass/fail come from the results table. A subject a section does not take (Agriculture for Section A, Home Economics for Section B) stays blank for the other section." />
        <div className="flex flex-wrap gap-3 p-5">
          <Select value={examId} onChange={(e) => setExamId(e.target.value)}><option value="">Exam…</option>{exams.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select>
          <Select value={classId} onChange={(e) => setClassId(e.target.value)}><option value="">Class…</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
          <Btn onClick={load} disabled={loading}>{loading ? 'Loading…' : 'Load Tabulation'}</Btn>
          {rows.length > 0 && <Btn onClick={() => exportTabulation(rows, schoolName, `${exams.find((x) => x.id === examId)?.name ?? ''} — ${classes.find((c) => c.id === classId)?.name ?? ''}`, 'tabulation.xlsx')} className="bg-navy-700 hover:bg-navy-600">Export XLSX</Btn>}
        </div>
        {error && <p className="px-5 pb-4 text-sm text-red-600">{error}</p>}
      </Card>
      <Card>
        <CardHeader title={`Tabulation (${rows.length})`} />
        {loading ? <Loading /> : rows.length === 0 ? <Empty text="No published results for this exam/class yet." /> : (
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="border-b bg-gray-50 text-left text-gray-500"><th className="px-5 py-3">Roll</th><th className="px-5 py-3">Section</th><th className="px-5 py-3">Student</th><th className="px-5 py-3">Group</th>{subjects.map((s) => <th key={s} className="px-5 py-3">{s}</th>)}<th className="px-5 py-3">Total</th><th className="px-5 py-3">GPA</th><th className="px-5 py-3">Merit</th><th className="px-5 py-3">Result</th><th className="px-5 py-3">Status</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.studentCode} className="border-b hover:bg-gray-50">
                <td className="px-5 py-3">{r.roll}</td>
                <td className="px-5 py-3">{r.section}</td>
                <td className="px-5 py-3">{r.name}<span className="block text-xs text-gray-400">{r.studentCode}</span></td>
                <td className="px-5 py-3">{r.group}</td>
                {r.subjects.map((s) => (
                  <td key={s.name} className="px-5 py-3">{s.absent ? 'AB' : s.obtained ?? '—'}{s.grade ? <span className="block text-xs text-gray-400">{s.grade}</span> : null}</td>
                ))}
                <td className="px-5 py-3">{r.total}</td>
                <td className="px-5 py-3">{r.gpa?.toFixed(2) ?? '—'}</td>
                <td className="px-5 py-3">{r.merit ?? '—'}</td>
                <td className="px-5 py-3"><Badge tone={r.status === 'Pass' ? 'green' : 'red'}>{r.status}</Badge></td>
                {/* Workflow status (published/locked), not the Pass/Fail
                    outcome already shown in the Result column. */}
                <td className="px-5 py-3 capitalize">{r.resultStatus || '—'}</td>
              </tr>))}</tbody>
          </table></div>)}
      </Card>
    </div>
  )
}
