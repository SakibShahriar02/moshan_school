import { useEffect, useMemo, useState } from 'react'
import { ArrowUpCircle } from 'lucide-react'
import { supabase } from '../lib/supabase'
import { fetchTable } from '../lib/api'
import { Card, CardHeader, Btn, BtnGhost, Select, Badge, Empty, Loading } from '../components/ui'
import { defaultAction, planPromotion, type PromoteAction, type PromoteStudent, type RollMode } from '../lib/promote'

// Bulk promotion (user request, 2026-12-28): preview a whole class
// moving to the next academic year, choose Promote / Repeat / Skip per
// student (pass/fail shown from published results), then create the new
// enrolments in one apply. Old enrolments and results are never touched.

interface Year { id: string; name: string; is_current?: boolean }
interface Klass { id: string; name: string; level: number }
interface Section { id: string; class_id: string; name: string }
interface Group { id: string; name: string }
interface Enrolment { id: string; student_id: string; academic_year_id: string; class_id: string; section_id: string; group_id: string; roll_number: number }

export default function Promote() {
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [years, setYears] = useState<Year[]>([])
  const [classes, setClasses] = useState<Klass[]>([])
  const [sections, setSections] = useState<Section[]>([])
  const [groups, setGroups] = useState<Group[]>([])
  const [enrolments, setEnrolments] = useState<Enrolment[]>([])
  const [students, setStudents] = useState<Record<string, { full_name: string; student_code: string }>>({})

  const [srcYear, setSrcYear] = useState('')
  const [srcClass, setSrcClass] = useState('')
  const [srcSection, setSrcSection] = useState('') // '' = all sections
  const [dstYear, setDstYear] = useState('')
  const [groupId, setGroupId] = useState('') // '' = keep current group
  const [rollMode, setRollMode] = useState<RollMode>('keep')
  const [actions, setActions] = useState<Record<string, PromoteAction>>({})
  const [results, setResults] = useState<Record<string, { passed: boolean; merit: number | null; total: number }>>({})
  const [applying, setApplying] = useState(false)
  const [report, setReport] = useState<string | null>(null)

  async function load() {
    setLoading(true)
    try {
      const [y, c, sec, g, e, st] = await Promise.all([
        fetchTable<Year>('academic_years'),
        fetchTable<Klass>('classes'),
        fetchTable<Section>('sections'),
        fetchTable<Group>('groups'),
        fetchTable<Enrolment>('enrollments'),
        fetchTable<{ id: string; full_name: string; student_code: string }>('students'),
      ])
      setYears(y); setClasses([...c].sort((a, b) => a.level - b.level)); setSections(sec); setGroups(g); setEnrolments(e)
      setStudents(Object.fromEntries(st.map((x) => [x.id, x])))
      const cur = y.find((v) => v.is_current) ?? y[0]
      if (cur && !srcYear) setSrcYear(cur.id)
      const next = y.find((v) => v.id !== cur?.id)
      if (next && !dstYear) setDstYear(next.id)
    } catch (err) { setError(err instanceof Error ? err.message : 'Load failed') }
    finally { setLoading(false) }
  }
  useEffect(() => { load() }, [])

  const srcClassObj = classes.find((c) => c.id === srcClass)
  const promoteClass = srcClassObj ? classes.find((c) => c.level === srcClassObj.level + 1) : undefined
  const srcSections = sections.filter((s) => s.class_id === srcClass)

  const sourceEnrolments = useMemo(
    () => enrolments.filter((e) => e.academic_year_id === srcYear && e.class_id === srcClass && (!srcSection || e.section_id === srcSection)),
    [enrolments, srcYear, srcClass, srcSection],
  )

  // Published results for the source enrolments (latest exam wins per
  // student: annual/selection results are published last).
  useEffect(() => {
    if (!sourceEnrolments.length) { setResults({}); return }
    let live = true
    ;(async () => {
      const ids = sourceEnrolments.map((e) => e.id)
      const out: Record<string, { passed: boolean; merit: number | null; total: number }> = {}
      for (let i = 0; i < ids.length; i += 200) {
        const { data, error: err } = await supabase
          .from('results')
          .select('enrollment_id,passed,merit_position,total_marks,created_at')
          .in('enrollment_id', ids.slice(i, i + 200))
          .in('status', ['published', 'locked'])
          .order('created_at', { ascending: true })
        if (err) { if (live) setError(err.message); return }
        for (const r of (data ?? []) as { enrollment_id: string; passed: boolean; merit_position: number | null; total_marks: number }[]) {
          out[r.enrollment_id] = { passed: r.passed, merit: r.merit_position, total: r.total_marks }
        }
      }
      if (live) setResults(out)
    })()
    return () => { live = false }
  }, [sourceEnrolments])

  const promoteStudents: PromoteStudent[] = useMemo(() => sourceEnrolments.map((e) => {
    const st = students[e.student_id]
    const r = results[e.id]
    return {
      studentId: e.student_id,
      name: st?.full_name ?? '(unknown)',
      code: st?.student_code ?? '',
      sectionName: sections.find((s) => s.id === e.section_id)?.name ?? '',
      roll: e.roll_number,
      groupId: e.group_id,
      passed: r ? r.passed : null,
      merit: r?.merit ?? null,
      total: r?.total ?? null,
    }
  }).sort((a, b) => a.sectionName.localeCompare(b.sectionName) || a.roll - b.roll),
  [sourceEnrolments, students, sections, results])

  const plan = useMemo(() => {
    if (!srcClassObj || !dstYear) return []
    const sectionMap = (classId: string) => Object.fromEntries(
      sections.filter((s) => s.class_id === classId).map((s) => [s.name, s.id]),
    )
    const dstEnrolments = enrolments.filter((e) => e.academic_year_id === dstYear)
    const takenRolls: Record<string, Set<number>> = {}
    for (const e of dstEnrolments) {
      const k = `${e.class_id}|${e.section_id}`
      takenRolls[k] = takenRolls[k] ?? new Set()
      takenRolls[k].add(e.roll_number)
    }
    return planPromotion({
      students: promoteStudents,
      actions,
      promoteClassId: promoteClass?.id ?? '',
      repeatClassId: srcClass,
      promoteSections: promoteClass ? sectionMap(promoteClass.id) : {},
      repeatSections: sectionMap(srcClass),
      groupId,
      rollMode,
      alreadyEnrolled: new Set(dstEnrolments.map((e) => e.student_id)),
      takenRolls,
    })
  }, [promoteStudents, actions, srcClassObj, promoteClass, srcClass, sections, groupId, rollMode, enrolments, dstYear])

  const ready = plan.filter((p) => !p.conflict)
  const conflicts = plan.filter((p) => p.conflict)
  const planByStudent = Object.fromEntries(plan.map((p) => [p.studentId, p]))

  async function apply() {
    if (!ready.length || applying) return
    if (!confirm(`Create ${ready.length} new enrolment(s) in ${years.find((y) => y.id === dstYear)?.name}? Old enrolments and results stay untouched.`)) return
    setApplying(true); setReport(null)
    let created = 0
    const failures: string[] = []
    for (const p of ready) {
      const { error: err } = await supabase.from('enrollments').insert({
        student_id: p.studentId, academic_year_id: dstYear, class_id: p.targetClassId,
        section_id: p.targetSectionId, group_id: p.groupId, roll_number: p.roll,
      })
      if (err) failures.push(`${p.name} (${p.code}): ${err.message}`)
      else created++
    }
    setApplying(false)
    setReport(`Created ${created} enrolment(s).${conflicts.length ? ` Skipped ${conflicts.length} with conflicts (see preview).` : ''}${failures.length ? ` Failed: ${failures.join('; ')}` : ''}`)
    await load()
  }

  if (loading) return <Loading />
  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-navy-700">
          <ArrowUpCircle className="h-6 w-6 text-emerald-600" /> Promote to Next Year
        </h1>
        <p className="mt-1 text-sm text-gray-500">
          Preview a whole class moving to the next academic year. Pass/fail comes from published results;
          choose Promote, Repeat or Skip per student, then apply once. Old enrolments and results are never changed.
        </p>
      </div>
      {error && <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      {report && <p className="rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{report}</p>}

      <Card>
        <CardHeader title="From → To" sub="Create the new academic year first (Academic Years), then promote into it." />
        <div className="grid gap-4 px-5 py-4 sm:grid-cols-3 lg:grid-cols-6">
          <label className="text-sm">From year
            <Select className="mt-1 w-full" value={srcYear} onChange={(e) => setSrcYear(e.target.value)}>
              {years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
            </Select>
          </label>
          <label className="text-sm">From class
            <Select className="mt-1 w-full" value={srcClass} onChange={(e) => { setSrcClass(e.target.value); setSrcSection(''); setActions({}) }}>
              <option value="">Select class…</option>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
          </label>
          <label className="text-sm">Section
            <Select className="mt-1 w-full" value={srcSection} onChange={(e) => setSrcSection(e.target.value)}>
              <option value="">All sections</option>
              {srcSections.map((s) => <option key={s.id} value={s.id}>Section {s.name}</option>)}
            </Select>
          </label>
          <label className="text-sm">To year
            <Select className="mt-1 w-full" value={dstYear} onChange={(e) => setDstYear(e.target.value)}>
              <option value="">Select year…</option>
              {years.filter((y) => y.id !== srcYear).map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
            </Select>
          </label>
          <label className="text-sm">Group (promoted)
            <Select className="mt-1 w-full" value={groupId} onChange={(e) => setGroupId(e.target.value)}>
              <option value="">Keep current group</option>
              {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </Select>
          </label>
          <label className="text-sm">New roll
            <Select className="mt-1 w-full" value={rollMode} onChange={(e) => setRollMode(e.target.value as RollMode)}>
              <option value="keep">Keep old roll</option>
              <option value="merit">By merit position</option>
              <option value="serial">Serial by old roll</option>
            </Select>
          </label>
        </div>
        {srcClassObj && (
          <p className="px-5 pb-4 text-sm text-gray-600">
            Promote → <strong>{promoteClass ? promoteClass.name : 'no higher class exists'}</strong>
            {' · '}Repeat → <strong>{srcClassObj.name}</strong> (same class, new year)
            {' · '}Section name is kept (A → A, B → B).
          </p>
        )}
      </Card>

      {srcClass && !dstYear && <Empty text="Select the target year to preview. If it does not exist yet, create it in Academic Years first." />}
      {srcClass && dstYear && promoteStudents.length === 0 && <Empty text="No students enrolled in this class/section for the source year." />}

      {promoteStudents.length > 0 && dstYear && (
        <Card>
          <CardHeader
            title={`Preview — ${promoteStudents.length} students`}
            sub={`${ready.length} ready · ${conflicts.length} conflict(s) will be skipped · ${promoteStudents.length - plan.length} skipped by choice`}
            action={
              <div className="flex flex-wrap gap-2">
                <BtnGhost onClick={() => setActions(Object.fromEntries(promoteStudents.map((s) => [s.studentId, defaultAction(s)])))}>Pass ↑ / Fail repeat</BtnGhost>
                <BtnGhost onClick={() => setActions(Object.fromEntries(promoteStudents.map((s) => [s.studentId, 'promote' as PromoteAction])))}>Promote all</BtnGhost>
                <Btn onClick={apply} disabled={applying || !ready.length}>{applying ? 'Applying…' : `Apply ${ready.length} enrolments`}</Btn>
              </div>
            }
          />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-gray-100 text-left text-gray-500">
                  <th className="px-5 py-2 font-medium">Student</th>
                  <th className="px-3 py-2 font-medium">Section · Roll</th>
                  <th className="px-3 py-2 font-medium">Result</th>
                  <th className="px-3 py-2 font-medium">Action</th>
                  <th className="px-3 py-2 font-medium">New class · Roll</th>
                </tr>
              </thead>
              <tbody>
                {promoteStudents.map((s) => {
                  const action = actions[s.studentId] ?? defaultAction(s)
                  const p = planByStudent[s.studentId]
                  return (
                    <tr key={s.studentId} className="border-b border-gray-50">
                      <td className="px-5 py-2">{s.name} <span className="text-gray-400">{s.code}</span></td>
                      <td className="px-3 py-2">{s.sectionName} · {s.roll}</td>
                      <td className="px-3 py-2">
                        {s.passed === null
                          ? <Badge tone="amber">No published result</Badge>
                          : s.passed
                            ? <Badge tone="green">Pass{s.merit ? ` · Merit ${s.merit}` : ''} · {s.total}</Badge>
                            : <Badge tone="red">Fail{s.merit ? ` · Merit ${s.merit}` : ''} · {s.total}</Badge>}
                      </td>
                      <td className="px-3 py-2">
                        <Select
                          value={action}
                          onChange={(e) => setActions((a) => ({ ...a, [s.studentId]: e.target.value as PromoteAction }))}
                          className="py-1"
                        >
                          <option value="promote" disabled={!promoteClass}>Promote</option>
                          <option value="repeat">Repeat</option>
                          <option value="skip">Skip</option>
                        </Select>
                      </td>
                      <td className="px-3 py-2">
                        {action === 'skip'
                          ? <span className="text-gray-400">—</span>
                          : p?.conflict
                            ? <span className="text-red-600">{p.conflict}</span>
                            : <span>{action === 'promote' ? promoteClass?.name : srcClassObj?.name} {s.sectionName} · Roll {p?.roll}</span>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  )
}
