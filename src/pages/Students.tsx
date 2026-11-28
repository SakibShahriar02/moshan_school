import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { fetchTable, insertRow, updateRow, deleteRow } from '../lib/api'
import { Card, CardHeader, Btn, BtnGhost, Input, Select, Empty, Loading } from '../components/ui'
import { isValidStudentCode } from '../lib/validation'

interface Student { id: string; student_code: string; full_name: string; gender?: string; guardian_name?: string; guardian_phone?: string }
interface Enrolment { id: string; student_id: string; academic_year_id: string; class_id: string; section_id: string; group_id: string; roll_number: number }

/** Slide-over drawer (right side panel) used for Add / Edit / Enrol forms. */
function Drawer({ title, sub, onClose, open, children }: { title: string; sub?: string; onClose: () => void; open: boolean; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true">
      <div className={`absolute inset-0 bg-black/40 transition-opacity duration-300 ${open ? 'opacity-100' : 'opacity-0'}`} onClick={onClose} />
      <div className={`absolute inset-y-0 right-0 flex w-full max-w-md flex-col bg-white shadow-xl transition-transform duration-300 ${open ? 'translate-x-0' : 'translate-x-full'}`}>
        <div className="flex items-start justify-between border-b border-gray-100 px-5 py-4">
          <div>
            <h2 className="text-lg font-semibold text-navy-700">{title}</h2>
            {sub && <p className="text-sm text-gray-500">{sub}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg px-2 py-1 text-xl leading-none text-gray-400 hover:bg-gray-100 hover:text-gray-700">×</button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>
  )
}

export default function Students() {
  const [tab, setTab] = useState<'students' | 'enrolment'>('students')
  const [rows, setRows] = useState<Student[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [gender, setGender] = useState('Male')
  const [guardian, setGuardian] = useState('')
  const [phone, setPhone] = useState('')
  const [editing, setEditing] = useState<Student | null>(null)
  const PAGE_SIZE = 20

  const [years, setYears] = useState<{ id: string; name: string; is_current?: boolean }[]>([])
  const [classes, setClasses] = useState<{ id: string; name: string; level: number }[]>([])
  const [sections, setSections] = useState<{ id: string; class_id: string; name: string }[]>([])
  const [groups, setGroups] = useState<{ id: string; name: string }[]>([])
  const [enrolments, setEnrolments] = useState<Enrolment[]>([])
  const [enrolStudentId, setEnrolStudentId] = useState('')
  const [enrolYearId, setEnrolYearId] = useState('')
  const [enrolClassId, setEnrolClassId] = useState('')
  const [enrolSectionId, setEnrolSectionId] = useState('')
  const [enrolGroupId, setEnrolGroupId] = useState('')
  const [enrolRoll, setEnrolRoll] = useState('')
  const [enrolMsg, setEnrolMsg] = useState<string | null>(null)
  const [enrolError, setEnrolError] = useState<string | null>(null)

  const [drawer, setDrawer] = useState<'student' | 'enrol' | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)

  async function load() {
    setLoading(true)
    try {
      const [s, y, c, sec, g, e] = await Promise.all([
        fetchTable<Student>('students'),
        fetchTable<{ id: string; name: string; is_current?: boolean }>('academic_years'),
        fetchTable<{ id: string; name: string; level: number }>('classes'),
        fetchTable<{ id: string; class_id: string; name: string }>('sections'),
        fetchTable<{ id: string; name: string }>('groups'),
        fetchTable<Enrolment>('enrollments'),
      ])
      setRows(s); setYears(y); setClasses(c); setSections(sec); setGroups(g); setEnrolments(e)
      if (y.length && !enrolYearId) setEnrolYearId((y.find((v) => v.is_current) ?? y[0]).id)
    } catch (e) { setError(e instanceof Error ? e.message : 'Load failed') }
    finally { setLoading(false) }
  }
  useEffect(() => { load() }, [])

  function openDrawer(d: 'student' | 'enrol') {
    setDrawer(d)
    setTimeout(() => setDrawerOpen(true), 20)
  }
  function closeDrawer() {
    setDrawerOpen(false)
    setTimeout(() => setDrawer(null), 300)
  }
  // Close the drawer with Escape, and stop the page scrolling behind it.
  useEffect(() => {
    if (!drawer) return
    document.body.style.overflow = 'hidden'
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeDrawer() }
    window.addEventListener('keydown', onKey)
    return () => { document.body.style.overflow = ''; window.removeEventListener('keydown', onKey) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawer])

  /** Next free student code: one past the highest MHS number in use (MHS001, MHS002, …). */
  function nextCode(list: Student[]): string {
    let max = 0
    list.forEach((r) => {
      const m = /^MHS(\d+)$/i.exec(r.student_code ?? '')
      if (m) max = Math.max(max, parseInt(m[1], 10))
    })
    return `MHS${String(max + 1).padStart(3, '0')}`
  }
  // Auto-fill the code field with the next free code whenever the Add drawer
  // opens and the field is empty. The field stays editable — change it if needed.
  useEffect(() => {
    if (drawer === 'student' && !editing && code === '' && !loading) setCode(nextCode(rows))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, editing, loading, drawer])

  const filtered = rows.filter((r) => (r.full_name + r.student_code).toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => a.student_code.localeCompare(b.student_code))
  const pageRows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  function openAddStudent() {
    setEditing(null); setCode(nextCode(rows)); setName(''); setGender('Male'); setGuardian(''); setPhone(''); setError(null)
    openDrawer('student')
  }
  function openEditStudent(r: Student) {
    setEditing(r); setCode(r.student_code); setName(r.full_name); setGender(r.gender ?? 'Male'); setGuardian(r.guardian_name ?? ''); setPhone(r.guardian_phone ?? ''); setError(null)
    openDrawer('student')
  }

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!isValidStudentCode(code)) { setError('Student code must look like MHS001'); return }
    if (!name.trim()) { setError('Name is required'); return }
    setError(null)
    try {
      if (editing) await updateRow('students', editing.id, { student_code: code.toUpperCase(), full_name: name, gender, guardian_name: guardian, guardian_phone: phone || null })
      else await insertRow('students', { student_code: code.toUpperCase(), full_name: name, gender, guardian_name: guardian, guardian_phone: phone || null })
      setCode(''); setName(''); setGuardian(''); setPhone(''); setEditing(null)
      closeDrawer()
      await load()
    } catch (err) { setError(err instanceof Error ? err.message : 'Save failed') }
  }
  async function remove(id: string) {
    if (!confirm('Delete this student? Enrolments will also be removed.')) return
    await deleteRow('students', id); await load()
  }

  // --- Enrolment ---
  const enrolledIdsForYear = new Set(enrolments.filter((e) => e.academic_year_id === enrolYearId).map((e) => e.student_id))
  const unenrolled = rows.filter((r) => !enrolledIdsForYear.has(r.id))
  const nextRoll = (() => {
    if (!enrolYearId || !enrolClassId || !enrolSectionId) return ''
    let max = 0
    enrolments.forEach((e) => {
      if (e.academic_year_id === enrolYearId && e.class_id === enrolClassId && e.section_id === enrolSectionId) max = Math.max(max, e.roll_number)
    })
    return String(max + 1)
  })()
  // Auto-fill the roll with the next free roll for the chosen year/class/section.
  // Re-runs when the selection or the enrolment list changes (e.g. after an enrol).
  useEffect(() => {
    if (nextRoll) setEnrolRoll(nextRoll)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nextRoll])

  function openEnrol() {
    setEnrolStudentId(''); setEnrolClassId(''); setEnrolSectionId(''); setEnrolGroupId(''); setEnrolRoll(''); setEnrolMsg(null); setEnrolError(null)
    openDrawer('enrol')
  }

  async function enrol(e: React.FormEvent) {
    e.preventDefault(); setEnrolError(null); setEnrolMsg(null)
    if (!enrolStudentId || !enrolYearId || !enrolClassId || !enrolSectionId || !enrolGroupId) { setEnrolError('Choose student, academic year, class, section and group.'); return }
    const roll = Number(enrolRoll)
    if (!Number.isInteger(roll) || roll < 1) { setEnrolError('Roll must be a positive number.'); return }
    try {
      await insertRow('enrollments', { student_id: enrolStudentId, academic_year_id: enrolYearId, class_id: enrolClassId, section_id: enrolSectionId, group_id: enrolGroupId, roll_number: roll })
      setEnrolStudentId(''); setEnrolRoll('')
      closeDrawer()
      await load()
    } catch (err) { setEnrolError(err instanceof Error ? err.message : 'Enrolment failed — the student or roll may already be enrolled here.') }
  }
  async function removeEnrolment(id: string) {
    if (!confirm('Remove this enrolment? Marks and results linked to it will also be removed.')) return
    await deleteRow('enrollments', id); await load()
  }

  const tabBtn = (active: boolean) =>
    `rounded-lg px-4 py-2 text-sm font-medium ${active ? 'bg-emerald-600 text-white' : 'bg-white text-gray-700 border border-gray-300 hover:bg-gray-50'}`

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-navy-700">Student Management</h1>
      <div className="flex gap-2">
        <button type="button" className={tabBtn(tab === 'students')} onClick={() => setTab('students')}>Students ({rows.length})</button>
        <button type="button" className={tabBtn(tab === 'enrolment')} onClick={() => setTab('enrolment')}>Enrolment ({enrolments.length})</button>
      </div>

      {tab === 'students' && (
        <Card>
          <CardHeader title={`Students (${filtered.length})`} action={
            <div className="flex gap-2">
              <Input placeholder="Search name or ID…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} className="w-56" />
              <Btn onClick={openAddStudent}>+ Add Student</Btn>
            </div>
          } />
          {loading ? <Loading /> : pageRows.length === 0 ? <Empty text="No students yet. Add one or import via Excel." /> : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b bg-gray-50 text-left text-gray-500"><th className="px-5 py-3">Student ID</th><th className="px-5 py-3">Name</th><th className="px-5 py-3">Gender</th><th className="px-5 py-3">Guardian</th><th className="px-5 py-3">Phone</th><th className="px-5 py-3 text-right">Actions</th></tr></thead>
                <tbody>{pageRows.map((r) => (
                  <tr key={r.id} className="border-b hover:bg-gray-50">
                    <td className="px-5 py-3 font-medium">{r.student_code}</td>
                    <td className="px-5 py-3">{r.full_name}</td>
                    <td className="px-5 py-3">{r.gender ?? '—'}</td>
                    <td className="px-5 py-3">{r.guardian_name ?? '—'}</td>
                    <td className="px-5 py-3">{r.guardian_phone ?? '—'}</td>
                    <td className="px-5 py-3 text-right space-x-2">
                      <button className="text-emerald-700 hover:underline" onClick={() => openEditStudent(r)}>Edit</button>
                      <button className="text-red-600 hover:underline" onClick={() => remove(r.id)}>Delete</button>
                    </td>
                  </tr>))}</tbody>
              </table>
              <div className="flex items-center justify-between px-5 py-3 text-sm">
                <span>Page {page} of {Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))}</span>
                <div className="space-x-2">
                  <BtnGhost disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</BtnGhost>
                  <BtnGhost disabled={page >= Math.ceil(filtered.length / PAGE_SIZE)} onClick={() => setPage(page + 1)}>Next</BtnGhost>
                </div>
              </div>
            </div>)}
        </Card>
      )}

      {tab === 'enrolment' && (
        <Card>
          <CardHeader title={`Enrolments (${enrolments.length})`} sub="Put a student into a class, section and group for an academic year. A student can only be enrolled once per year — enrol them again next year." action={<Btn onClick={openEnrol}>+ Enrol Student</Btn>} />
          {loading ? <Loading /> : enrolments.length === 0 ? <Empty text="No enrolments yet — enrol a student." /> : (
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead><tr className="border-b bg-gray-50 text-left text-gray-500"><th className="px-5 py-3">Student</th><th className="px-5 py-3">Year</th><th className="px-5 py-3">Class</th><th className="px-5 py-3">Section</th><th className="px-5 py-3">Group</th><th className="px-5 py-3">Roll</th><th className="px-5 py-3 text-right">Actions</th></tr></thead>
              <tbody>{enrolments.map((e) => (
                <tr key={e.id} className="border-b hover:bg-gray-50">
                  <td className="px-5 py-3">{rows.find((r) => r.id === e.student_id)?.full_name ?? '—'} <span className="text-xs text-gray-400">{rows.find((r) => r.id === e.student_id)?.student_code ?? ''}</span></td>
                  <td className="px-5 py-3">{years.find((y) => y.id === e.academic_year_id)?.name ?? '—'}</td>
                  <td className="px-5 py-3">{classes.find((c) => c.id === e.class_id)?.name ?? '—'}</td>
                  <td className="px-5 py-3">{sections.find((s) => s.id === e.section_id)?.name ?? '—'}</td>
                  <td className="px-5 py-3">{groups.find((g) => g.id === e.group_id)?.name ?? '—'}</td>
                  <td className="px-5 py-3">{e.roll_number}</td>
                  <td className="px-5 py-3 text-right"><button className="text-red-600 hover:underline" onClick={() => removeEnrolment(e.id)}>Remove</button></td>
                </tr>))}</tbody>
            </table></div>)}
        </Card>
      )}

      {drawer === 'student' && (
        <Drawer title={editing ? 'Edit Student' : 'Add Student'} sub="Student code is filled in automatically with the next free MHS number — change it if needed." onClose={closeDrawer} open={drawerOpen}>
          <form onSubmit={save} className="space-y-4">
            <div><label className="mb-1 block text-sm font-medium text-gray-700">Student ID</label>
              <Input value={code} onChange={(e) => setCode(e.target.value)} /></div>
            <div><label className="mb-1 block text-sm font-medium text-gray-700">Full name</label>
              <Input value={name} onChange={(e) => setName(e.target.value)} /></div>
            <div><label className="mb-1 block text-sm font-medium text-gray-700">Gender</label>
              <Select value={gender} onChange={(e) => setGender(e.target.value)} className="w-full"><option>Male</option><option>Female</option><option>Other</option></Select></div>
            <div><label className="mb-1 block text-sm font-medium text-gray-700">Guardian name</label>
              <Input value={guardian} onChange={(e) => setGuardian(e.target.value)} /></div>
            <div><label className="mb-1 block text-sm font-medium text-gray-700">Guardian phone</label>
              <Input value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
            {error && <p className="text-sm text-red-600">{error}</p>}
            <div className="flex gap-2 pt-2">
              <Btn type="submit" className="flex-1 justify-center">{editing ? 'Update' : 'Add Student'}</Btn>
              <BtnGhost type="button" onClick={closeDrawer}>Cancel</BtnGhost>
            </div>
          </form>
        </Drawer>
      )}

      {drawer === 'enrol' && (
        <Drawer title="Enrol Student" sub="Roll is filled with the next free roll for that class and section; change it if needed." onClose={closeDrawer} open={drawerOpen}>
          <form onSubmit={enrol} className="space-y-4">
            <div><label className="mb-1 block text-sm font-medium text-gray-700">Student</label>
              <Select value={enrolStudentId} onChange={(e) => setEnrolStudentId(e.target.value)} className="w-full">
                <option value="">Student…</option>
                {unenrolled.map((s) => <option key={s.id} value={s.id}>{s.full_name} ({s.student_code})</option>)}
              </Select></div>
            <div><label className="mb-1 block text-sm font-medium text-gray-700">Academic year</label>
              <Select value={enrolYearId} onChange={(e) => setEnrolYearId(e.target.value)} className="w-full">
                <option value="">Year…</option>
                {years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
              </Select></div>
            <div><label className="mb-1 block text-sm font-medium text-gray-700">Class</label>
              <Select value={enrolClassId} onChange={(e) => { setEnrolClassId(e.target.value); setEnrolSectionId('') }} className="w-full">
                <option value="">Class…</option>
                {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select></div>
            <div><label className="mb-1 block text-sm font-medium text-gray-700">Section</label>
              <Select value={enrolSectionId} onChange={(e) => setEnrolSectionId(e.target.value)} className="w-full">
                <option value="">Section…</option>
                {sections.filter((s) => !enrolClassId || s.class_id === enrolClassId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select></div>
            <div><label className="mb-1 block text-sm font-medium text-gray-700">Group</label>
              <Select value={enrolGroupId} onChange={(e) => setEnrolGroupId(e.target.value)} className="w-full">
                <option value="">Group…</option>
                {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </Select></div>
            <div><label className="mb-1 block text-sm font-medium text-gray-700">Roll</label>
              <Input type="number" min={1} value={enrolRoll} onChange={(e) => setEnrolRoll(e.target.value)} /></div>
            {enrolMsg && <p className="text-sm text-emerald-700">{enrolMsg}</p>}
            {enrolError && <p className="text-sm text-red-600">{enrolError}</p>}
            {unenrolled.length === 0 && rows.length > 0 && <p className="text-sm text-gray-500">Every student is already enrolled for the selected year.</p>}
            <div className="flex gap-2 pt-2">
              <Btn type="submit" className="flex-1 justify-center">Enrol</Btn>
              <BtnGhost type="button" onClick={closeDrawer}>Cancel</BtnGhost>
            </div>
          </form>
        </Drawer>
      )}
    </div>
  )
}
