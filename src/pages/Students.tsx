import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { fetchTable, insertRow, updateRow, deleteRow } from '../lib/api'
import { Card, CardHeader, Btn, BtnGhost, Input, Select, Empty, Loading } from '../components/ui'
import Drawer from '../components/Drawer'
import { isValidStudentCode } from '../lib/validation'

interface Student { id: string; student_code: string; full_name: string; gender?: string; guardian_name?: string; guardian_phone?: string }
interface Enrolment { id: string; student_id: string; academic_year_id: string; class_id: string; section_id: string; group_id: string; roll_number: number }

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

  const [filterYearId, setFilterYearId] = useState('')
  const [filterClassId, setFilterClassId] = useState('')
  const [filterSectionId, setFilterSectionId] = useState('')

  const [editingEnrolment, setEditingEnrolment] = useState<Enrolment | null>(null)
  const [editYearId, setEditYearId] = useState('')
  const [editClassId, setEditClassId] = useState('')
  const [editSectionId, setEditSectionId] = useState('')
  const [editGroupId, setEditGroupId] = useState('')
  const [editRoll, setEditRoll] = useState('')
  const [editError, setEditError] = useState<string | null>(null)

  const [drawer, setDrawer] = useState<'student' | 'enrol' | 'edit-enrol' | null>(null)
  // Snapshots of each drawer form as it opened, so closing with unsaved
  // typing asks before discarding (Drawer dirty prop).
  const [studentInitial, setStudentInitial] = useState({ code: '', name: '', gender: 'Male', guardian: '', phone: '' })
  const [enrolInitial, setEnrolInitial] = useState({ studentId: '', yearId: '', classId: '', sectionId: '', groupId: '', roll: '' })
  const [editEnrolInitial, setEditEnrolInitial] = useState({ yearId: '', classId: '', sectionId: '', groupId: '', roll: '' })
  const studentDirty = code !== studentInitial.code || name !== studentInitial.name || gender !== studentInitial.gender || guardian !== studentInitial.guardian || phone !== studentInitial.phone
  const enrolDirty = enrolStudentId !== enrolInitial.studentId || enrolYearId !== enrolInitial.yearId || enrolClassId !== enrolInitial.classId || enrolSectionId !== enrolInitial.sectionId || enrolGroupId !== enrolInitial.groupId || enrolRoll !== enrolInitial.roll
  const editEnrolDirty = editYearId !== editEnrolInitial.yearId || editClassId !== editEnrolInitial.classId || editSectionId !== editEnrolInitial.sectionId || editGroupId !== editEnrolInitial.groupId || editRoll !== editEnrolInitial.roll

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
      if (y.length && !filterYearId) setFilterYearId((y.find((v) => v.is_current) ?? y[0]).id)
    } catch (e) { setError(e instanceof Error ? e.message : 'Load failed') }
    finally { setLoading(false) }
  }
  useEffect(() => { load() }, [])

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
    const init = { code: nextCode(rows), name: '', gender: 'Male', guardian: '', phone: '' }
    setEditing(null); setCode(init.code); setName(init.name); setGender(init.gender); setGuardian(init.guardian); setPhone(init.phone); setError(null)
    setStudentInitial(init)
    setDrawer('student')
  }
  function openEditStudent(r: Student) {
    const init = { code: r.student_code, name: r.full_name, gender: r.gender ?? 'Male', guardian: r.guardian_name ?? '', phone: r.guardian_phone ?? '' }
    setEditing(r); setCode(init.code); setName(init.name); setGender(init.gender); setGuardian(init.guardian); setPhone(init.phone); setError(null)
    setStudentInitial(init)
    setDrawer('student')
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
      setDrawer(null)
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
    setEnrolInitial({ studentId: '', yearId: enrolYearId, classId: '', sectionId: '', groupId: '', roll: '' })
    setDrawer('enrol')
  }

  async function enrol(e: React.FormEvent) {
    e.preventDefault(); setEnrolError(null); setEnrolMsg(null)
    if (!enrolStudentId || !enrolYearId || !enrolClassId || !enrolSectionId || !enrolGroupId) { setEnrolError('Choose student, academic year, class, section and group.'); return }
    const roll = Number(enrolRoll)
    if (!Number.isInteger(roll) || roll < 1) { setEnrolError('Roll must be a positive number.'); return }
    try {
      await insertRow('enrollments', { student_id: enrolStudentId, academic_year_id: enrolYearId, class_id: enrolClassId, section_id: enrolSectionId, group_id: enrolGroupId, roll_number: roll })
      setEnrolStudentId(''); setEnrolRoll('')
      setDrawer(null)
      await load()
    } catch (err) { setEnrolError(err instanceof Error ? err.message : 'Enrolment failed — the student or roll may already be enrolled here.') }
  }
  async function removeEnrolment(id: string) {
    if (!confirm('Remove this enrolment? Marks and results linked to it will also be removed.')) return
    await deleteRow('enrollments', id); await load()
  }

  // --- Edit enrolment (section / roll / group / class / year) ---
  function openEditEnrolment(e: Enrolment) {
    setEditingEnrolment(e)
    setEditYearId(e.academic_year_id); setEditClassId(e.class_id); setEditSectionId(e.section_id); setEditGroupId(e.group_id); setEditRoll(String(e.roll_number)); setEditError(null)
    setEditEnrolInitial({ yearId: e.academic_year_id, classId: e.class_id, sectionId: e.section_id, groupId: e.group_id, roll: String(e.roll_number) })
    setDrawer('edit-enrol')
  }

  const editTakenRolls = editingEnrolment
    ? enrolments
        .filter((x) => x.id !== editingEnrolment.id && x.academic_year_id === editYearId && x.class_id === editClassId && x.section_id === editSectionId)
        .map((x) => x.roll_number)
        .sort((a, b) => a - b)
    : []

  // When the placement changes, keep the roll if it is free there; otherwise
  // suggest the next free roll so the user is not left with a clash.
  function changeEditPlacement(yearId: string, classId: string, sectionId: string) {
    if (!editingEnrolment || !yearId || !classId || !sectionId) return
    const taken = new Set(enrolments.filter((x) => x.id !== editingEnrolment.id && x.academic_year_id === yearId && x.class_id === classId && x.section_id === sectionId).map((x) => x.roll_number))
    const cur = Number(editRoll)
    if (!Number.isInteger(cur) || cur < 1 || taken.has(cur)) {
      setEditRoll(String(taken.size ? Math.max(...taken) + 1 : 1))
    }
  }

  async function saveEnrolment(e: React.FormEvent) {
    e.preventDefault(); setEditError(null)
    if (!editingEnrolment) return
    if (!editYearId || !editClassId || !editSectionId || !editGroupId) { setEditError('Choose academic year, class, section and group.'); return }
    const roll = Number(editRoll)
    if (!Number.isInteger(roll) || roll < 1) { setEditError('Roll must be a positive number.'); return }
    const clashYear = enrolments.find((x) => x.id !== editingEnrolment.id && x.student_id === editingEnrolment.student_id && x.academic_year_id === editYearId)
    if (clashYear) { setEditError('This student already has an enrolment in that year.'); return }
    const clashRoll = enrolments.find((x) => x.id !== editingEnrolment.id && x.academic_year_id === editYearId && x.class_id === editClassId && x.section_id === editSectionId && x.roll_number === roll)
    if (clashRoll) {
      const holder = rows.find((r) => r.id === clashRoll.student_id)
      setEditError(`Roll ${roll} is already taken in this section${holder ? ` by ${holder.full_name}` : ''}. Choose another roll.`)
      return
    }
    try {
      await updateRow('enrollments', editingEnrolment.id, { academic_year_id: editYearId, class_id: editClassId, section_id: editSectionId, group_id: editGroupId, roll_number: roll })
      setEditingEnrolment(null)
      setDrawer(null)
      await load()
    } catch (err) { setEditError(err instanceof Error ? err.message : 'Save failed — the roll may already be taken in this section.') }
  }

  const classLevel = (id: string) => classes.find((c) => c.id === id)?.level ?? 99
  const sectionNameOf = (id: string) => sections.find((s) => s.id === id)?.name ?? ''
  const visibleEnrolments = enrolments
    .filter((e) => (!filterYearId || e.academic_year_id === filterYearId) && (!filterClassId || e.class_id === filterClassId) && (!filterSectionId || e.section_id === filterSectionId))
    .slice()
    .sort((a, b) => classLevel(a.class_id) - classLevel(b.class_id) || sectionNameOf(a.section_id).localeCompare(sectionNameOf(b.section_id)) || a.roll_number - b.roll_number)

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
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <Input placeholder="Search name or ID…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} className="w-full sm:w-56" />
              <Btn onClick={openAddStudent} className="w-full justify-center sm:w-auto">+ Add Student</Btn>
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
          <CardHeader title={`Enrolments (${enrolments.length})`} sub="Put a student into a class, section and group for an academic year. A student can only be enrolled once per year — enrol them again next year. Use Edit on a row to change the student's section or roll." action={<Btn onClick={openEnrol} className="w-full justify-center sm:w-auto">+ Enrol Student</Btn>} />
          <div className="flex flex-col gap-2 px-5 pt-4 sm:flex-row">
            <Select value={filterYearId} onChange={(e) => setFilterYearId(e.target.value)} className="w-full sm:w-48">
              <option value="">All years</option>
              {years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
            </Select>
            <Select value={filterClassId} onChange={(e) => { setFilterClassId(e.target.value); setFilterSectionId('') }} className="w-full sm:w-48">
              <option value="">All classes</option>
              {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select>
            <Select value={filterSectionId} onChange={(e) => setFilterSectionId(e.target.value)} className="w-full sm:w-48">
              <option value="">All sections</option>
              {sections.filter((s) => !filterClassId || s.class_id === filterClassId).map((s) => <option key={s.id} value={s.id}>{classes.find((c) => c.id === s.class_id)?.name ?? ''} · Section {s.name}</option>)}
            </Select>
          </div>
          {loading ? <Loading /> : enrolments.length === 0 ? <Empty text="No enrolments yet — enrol a student." /> : visibleEnrolments.length === 0 ? <Empty text="No enrolments match these filters." /> : (
            <div className="overflow-x-auto"><table className="w-full text-sm">
              <thead><tr className="border-b bg-gray-50 text-left text-gray-500"><th className="px-5 py-3">Student</th><th className="px-5 py-3">Year</th><th className="px-5 py-3">Class</th><th className="px-5 py-3">Section</th><th className="px-5 py-3">Group</th><th className="px-5 py-3">Roll</th><th className="px-5 py-3 text-right">Actions</th></tr></thead>
              <tbody>{visibleEnrolments.map((e) => (
                <tr key={e.id} className="border-b hover:bg-gray-50">
                  <td className="px-5 py-3">{rows.find((r) => r.id === e.student_id)?.full_name ?? '—'} <span className="text-xs text-gray-400">{rows.find((r) => r.id === e.student_id)?.student_code ?? ''}</span></td>
                  <td className="px-5 py-3">{years.find((y) => y.id === e.academic_year_id)?.name ?? '—'}</td>
                  <td className="px-5 py-3">{classes.find((c) => c.id === e.class_id)?.name ?? '—'}</td>
                  <td className="px-5 py-3">{sections.find((s) => s.id === e.section_id)?.name ?? '—'}</td>
                  <td className="px-5 py-3">{groups.find((g) => g.id === e.group_id)?.name ?? '—'}</td>
                  <td className="px-5 py-3">{e.roll_number}</td>
                  <td className="px-5 py-3 text-right space-x-2">
                    <button className="text-emerald-700 hover:underline" onClick={() => openEditEnrolment(e)}>Edit</button>
                    <button className="text-red-600 hover:underline" onClick={() => removeEnrolment(e.id)}>Remove</button>
                  </td>
                </tr>))}</tbody>
            </table></div>)}
        </Card>
      )}

      <Drawer title={editing ? 'Edit Student' : 'Add Student'} sub="Student code is filled in automatically with the next free MHS number — change it if needed." onClose={() => setDrawer(null)} open={drawer === 'student'} dirty={studentDirty}>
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
              <BtnGhost type="button" onClick={() => setDrawer(null)}>Cancel</BtnGhost>
            </div>
          </form>
      </Drawer>

      <Drawer title="Enrol Student" sub="Roll is filled with the next free roll for that class and section; change it if needed." onClose={() => setDrawer(null)} open={drawer === 'enrol'} dirty={enrolDirty}>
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
              <BtnGhost type="button" onClick={() => setDrawer(null)}>Cancel</BtnGhost>
            </div>
          </form>
      </Drawer>

      <Drawer title="Edit Enrolment" sub="Change the student's class, section, group or roll. Marks and results already entered stay with this enrolment." onClose={() => setDrawer(null)} open={drawer === 'edit-enrol'} dirty={editEnrolDirty}>
          <form onSubmit={saveEnrolment} className="space-y-4">
            <div><label className="mb-1 block text-sm font-medium text-gray-700">Student</label>
              <Input value={editingEnrolment ? `${rows.find((r) => r.id === editingEnrolment.student_id)?.full_name ?? ''} (${rows.find((r) => r.id === editingEnrolment.student_id)?.student_code ?? ''})` : ''} readOnly /></div>
            <div><label className="mb-1 block text-sm font-medium text-gray-700">Academic year</label>
              <Select value={editYearId} onChange={(e) => { setEditYearId(e.target.value); changeEditPlacement(e.target.value, editClassId, editSectionId) }} className="w-full">
                <option value="">Year…</option>
                {years.map((y) => <option key={y.id} value={y.id}>{y.name}</option>)}
              </Select></div>
            <div><label className="mb-1 block text-sm font-medium text-gray-700">Class</label>
              <Select value={editClassId} onChange={(e) => { setEditClassId(e.target.value); setEditSectionId('') }} className="w-full">
                <option value="">Class…</option>
                {classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select></div>
            <div><label className="mb-1 block text-sm font-medium text-gray-700">Section</label>
              <Select value={editSectionId} onChange={(e) => { setEditSectionId(e.target.value); changeEditPlacement(editYearId, editClassId, e.target.value) }} className="w-full">
                <option value="">Section…</option>
                {sections.filter((s) => !editClassId || s.class_id === editClassId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </Select></div>
            <div><label className="mb-1 block text-sm font-medium text-gray-700">Group</label>
              <Select value={editGroupId} onChange={(e) => setEditGroupId(e.target.value)} className="w-full">
                <option value="">Group…</option>
                {groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </Select></div>
            <div><label className="mb-1 block text-sm font-medium text-gray-700">Roll</label>
              <Input type="number" min={1} value={editRoll} onChange={(e) => setEditRoll(e.target.value)} />
              {editYearId && editClassId && editSectionId && (
                <p className="mt-1 text-xs text-gray-500">{editTakenRolls.length ? `Rolls taken in this section: ${editTakenRolls.join(', ')}` : 'No other students in this section yet.'}</p>
              )}</div>
            {editError && <p className="text-sm text-red-600">{editError}</p>}
            <div className="flex gap-2 pt-2">
              <Btn type="submit" className="flex-1 justify-center">Save Changes</Btn>
              <BtnGhost type="button" onClick={() => setDrawer(null)}>Cancel</BtnGhost>
            </div>
          </form>
      </Drawer>
    </div>
  )
}
