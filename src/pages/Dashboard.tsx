import { useEffect, useMemo, useState } from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts'
import { supabase } from '../lib/supabase'
import { Card, CardHeader, Stat, Loading, Empty } from '../components/ui'

const PIE_COLORS = ['#059669', '#dc2626', '#f59e0b', '#0f2a44']

export default function Dashboard() {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [students, setStudents] = useState<{ id: string }[]>([])
  const [enrollments, setEnrollments] = useState<{ class_id: string; group_id: string; classes?: { name: string }; groups?: { name: string } }[]>([])
  const [results, setResults] = useState<{ gpa: number; passed: boolean; status: string }[]>([])
  const [pendingMarks, setPendingMarks] = useState(0)
  const [exams, setExams] = useState<{ name: string; status: string }[]>([])

  useEffect(() => {
    ;(async () => {
      try {
        const [s, e, r, m, x] = await Promise.all([
          supabase.from('students').select('id'),
          supabase.from('enrollments').select('class_id, group_id, classes(name), groups(name)'),
          supabase.from('results').select('gpa, passed, status'),
          supabase.from('marks').select('id', { count: 'exact', head: true }).eq('status', 'draft'),
          supabase.from('exams').select('name, status'),
        ])
        if (s.error) throw s.error
        setStudents((s.data ?? []) as never)
        setEnrollments((e.data ?? []) as never)
        setResults((r.data ?? []) as never)
        setPendingMarks(m.count ?? 0)
        setExams((x.data ?? []) as never)
      } catch (err) { setError(err instanceof Error ? err.message : 'Failed to load dashboard') }
      finally { setLoading(false) }
    })()
  }, [])

  const classCounts = useMemo(() => {
    const m = new Map<string, number>()
    enrollments.forEach((en) => { const k = en.classes?.name ?? 'Unknown'; m.set(k, (m.get(k) ?? 0) + 1) })
    return [...m.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => a.name.localeCompare(b.name))
  }, [enrollments])
  const groupCounts = useMemo(() => {
    const m = new Map<string, number>()
    enrollments.forEach((en) => { const k = en.groups?.name ?? 'Unknown'; m.set(k, (m.get(k) ?? 0) + 1) })
    return [...m.entries()].map(([name, value]) => ({ name, value }))
  }, [enrollments])
  const gpaDist = useMemo(() => {
    const buckets = [
      { range: '5.00', count: 0 }, { range: '4.00–4.99', count: 0 },
      { range: '3.00–3.99', count: 0 }, { range: '2.00–2.99', count: 0 },
      { range: '1.00–1.99', count: 0 }, { range: '0 (Fail)', count: 0 },
    ]
    results.filter((r) => r.status === 'published' || r.status === 'locked').forEach((r) => {
      if (!r.passed || r.gpa === 0) buckets[5].count++
      else if (r.gpa >= 5) buckets[0].count++
      else if (r.gpa >= 4) buckets[1].count++
      else if (r.gpa >= 3) buckets[2].count++
      else if (r.gpa >= 2) buckets[3].count++
      else buckets[4].count++
    })
    return buckets
  }, [results])
  const published = results.filter((r) => r.status === 'published' || r.status === 'locked')
  const passRate = published.length ? Math.round((published.filter((r) => r.passed).length / published.length) * 100) : 0

  if (loading) return <Loading />
  if (error) return <Card className="p-6 text-sm text-red-600">Could not load dashboard: {error}. Check that migrations have been run (see README).</Card>

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-navy-700">Dashboard</h1>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Total Students" value={students.length} sub={`${enrollments.length} active enrolments`} />
        <Stat label="Pending Marks (draft)" value={pendingMarks} sub="Awaiting submission" />
        <Stat label="Pass Rate" value={published.length ? `${passRate}%` : '—'} sub={`${published.filter((r) => r.passed).length} passed of ${published.length} published`} />
        <Stat label="Examinations" value={exams.length} sub={exams.map((e) => `${e.name}: ${e.status}`).join(' · ') || 'No exams yet'} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card><CardHeader title="Class-wise Students" sub="Live enrolment counts" />
          <div className="p-5">{classCounts.length ? <div className="h-64"><ResponsiveContainer width="100%" height="100%"><BarChart data={classCounts}><XAxis dataKey="name" /><YAxis allowDecimals={false} /><Tooltip /><Bar dataKey="count" fill="#059669" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div> : <Empty text="No enrolments yet. Import students from the Excel page." />}</div>
        </Card>
        <Card><CardHeader title="Group-wise Students" sub="Live enrolment counts" />
          <div className="p-5">{groupCounts.length ? <div className="h-64"><ResponsiveContainer width="100%" height="100%"><PieChart><Pie data={groupCounts} dataKey="value" nameKey="name" outerRadius={90} label>{groupCounts.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}</Pie><Tooltip /></PieChart></ResponsiveContainer></div> : <Empty text="No enrolments yet." />}</div>
        </Card>
        <Card><CardHeader title="GPA Distribution" sub="Published / locked results only" />
          <div className="p-5">{published.length ? <div className="h-64"><ResponsiveContainer width="100%" height="100%"><BarChart data={gpaDist}><XAxis dataKey="range" /><YAxis allowDecimals={false} /><Tooltip /><Bar dataKey="count" fill="#0f2a44" radius={[4, 4, 0, 0]} /></BarChart></ResponsiveContainer></div> : <Empty text="No published results yet." />}</div>
        </Card>
        <Card><CardHeader title="Examination Progress" sub="Current academic year" />
          <div className="p-5 space-y-2">{exams.length ? exams.map((e) => (
            <div key={e.name} className="flex justify-between rounded-lg bg-gray-50 px-4 py-3 text-sm"><span>{e.name}</span><span className="capitalize font-medium">{e.status}</span></div>
          )) : <Empty text="No examinations configured yet." />}</div>
        </Card>
      </div>
    </div>
  )
}
