import { useEffect, useMemo, useState } from 'react'
import { fetchTable, insertRow, deleteRow } from '../lib/api'
import { supabase } from '../lib/supabase'
import { Card, CardHeader, Btn, BtnGhost, Input, Select, Empty, Loading } from '../components/ui'
import Drawer from '../components/Drawer'

interface Profile { id: string; full_name: string; email: string; phone?: string | null }
interface Assignment { id: string; teacher_id: string; class_id: string; section_id: string | null; subject_id: string; academic_year_id: string; classes?: { name: string }; subjects?: { name: string } }

export default function Teachers() {
  const [teachers, setTeachers] = useState<Profile[]>([])
  const [classes, setClasses] = useState<{ id: string; name: string; level?: number }[]>([])
  const [subjects, setSubjects] = useState<{ id: string; name: string; class_level?: number }[]>([])
  const [years, setYears] = useState<{ id: string; name: string; is_current?: boolean }[]>([])
  const [sections, setSections] = useState<{ id: string; name: string; class_id: string }[]>([])
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [teacherId, setTeacherId] = useState('')
  const [classId, setClassId] = useState('')
  const [assignYearId, setAssignYearId] = useState('')
  const [assignSectionId, setAssignSectionId] = useState('')
  const [assignSubjectIds, setAssignSubjectIds] = useState<string[]>([])
  const [assigning, setAssigning] = useState(false)
  // Subjects that belong to the chosen class: subjects are stored with the
  // starting class level of their band (6 for Classes 6–8, 9 for 9–10), so
  // the band is the greatest subject level at or below the class level.
  const assignableSubjects = useMemo(() => {
    if (!classId) return []
    const level = classes.find((c) => c.id === classId)?.level
    if (level === undefined) return subjects
    const bands = [...new Set(subjects.map((s) => s.class_level ?? 0))].filter((l) => l > 0 && l <= level)
    if (!bands.length) return subjects
    const band = Math.max(...bands)
    return subjects.filter((s) => (s.class_level ?? 0) === band)
  }, [classId, classes, subjects])
  const [newName, setNewName] = useState('')
  const [newEmail, setNewEmail] = useState('')
  const [newPhone, setNewPhone] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [adding, setAdding] = useState(false)
  const [addedMsg, setAddedMsg] = useState<string | null>(null)
  const [drawer, setDrawer] = useState<'teacher' | 'assign' | 'edit' | null>(null)
  const [editing, setEditing] = useState<Profile | null>(null)
  const [editName, setEditName] = useState('')
  const [editEmail, setEditEmail] = useState('')
  const [editPhone, setEditPhone] = useState('')
  const [editPassword, setEditPassword] = useState('')
  const [notice, setNotice] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function load() {
    setLoading(true)
    try {
      const [p, c, s, a, r, y, sec] = await Promise.all([
        fetchTable<Profile>('profiles'),
        fetchTable<{ id: string; name: string; level?: number }>('classes'),
        fetchTable<{ id: string; name: string; class_level?: number }>('subjects'),
        fetchTable<Assignment>('teacher_assignments'),
        fetchTable<{ user_id: string; role: string }>('user_roles'),
        fetchTable<{ id: string; name: string; is_current?: boolean }>('academic_years'),
        fetchTable<{ id: string; name: string; class_id: string }>('sections'),
      ])
      // Only profiles with the teacher role (admins and head teachers are not teachers).
      const teacherIds = new Set(r.filter((x) => x.role === 'teacher').map((x) => x.user_id))
      setTeachers(p.filter((x) => teacherIds.has(x.id))); setClasses(c); setSubjects(s); setAssignments(a); setYears(y); setSections(sec)
      if (y.length && !assignYearId) setAssignYearId((y.find((v) => v.is_current) ?? y[0]).id)
    } catch (e) { setError(e instanceof Error ? e.message : 'Load failed') }
    finally { setLoading(false) }
  }
  useEffect(() => { load() }, [])

  // Snapshots of each drawer form as it opened, so closing with unsaved
  // typing asks before discarding (Drawer dirty prop).
  const [editInitial, setEditInitial] = useState({ name: '', email: '', phone: '' })
  const [assignInitial, setAssignInitial] = useState({ teacherId: '', classId: '', yearId: '', sectionId: '', subjectIds: '' })
  const addDirty = !!(newName || newEmail || newPhone || newPassword)
  const editDirty = editName !== editInitial.name || editEmail !== editInitial.email || editPhone !== editInitial.phone || !!editPassword
  const assignDirty = teacherId !== assignInitial.teacherId || classId !== assignInitial.classId || assignYearId !== assignInitial.yearId || assignSectionId !== assignInitial.sectionId || [...assignSubjectIds].sort().join(',') !== assignInitial.subjectIds

  function openAddTeacher() { setNewName(''); setNewEmail(''); setNewPhone(''); setNewPassword(''); setError(null); setAddedMsg(null); setDrawer('teacher') }
  function openAssign() { const yearId = years.length ? (years.find((v) => v.is_current) ?? years[0]).id : ''; setTeacherId(''); setClassId(''); setAssignSubjectIds([]); setAssignSectionId(''); setAssignYearId(yearId); setError(null); setNotice(null); setAssignInitial({ teacherId: '', classId: '', yearId, sectionId: '', subjectIds: '' }); setDrawer('assign') }
  function openEditTeacher(t: Profile) { setEditing(t); setEditName(t.full_name); setEditEmail(t.email); setEditPhone(t.phone ?? ''); setEditPassword(''); setError(null); setNotice(null); setEditInitial({ name: t.full_name, email: t.email, phone: t.phone ?? '' }); setDrawer('edit') }

  async function saveEdit(e: React.FormEvent) {
    e.preventDefault(); setError(null); setNotice(null)
    if (!editing) return
    if (!editName.trim()) { setError('Full name is required.'); return }
    if (!editEmail.trim()) { setError('Email is required.'); return }
    if (editPassword && editPassword.length < 8) { setError('New password must be at least 8 characters.'); return }
    setSaving(true)
    try {
      const { data, error: fnErr } = await supabase.functions.invoke('manage-teacher', {
        body: { action: 'update', user_id: editing.id, full_name: editName.trim(), email: editEmail.trim(), phone: editPhone.trim() || null, password: editPassword || null },
      })
      if (fnErr) throw new Error(fnErr.message)
      if (data && data.ok === false) throw new Error(data.error || 'Failed to update teacher.')
      if (data?.email_pending) setNotice(`Email change requested for ${editEmail.trim()}. A confirmation link was sent to the new address — the teacher must click it before the new email works for sign-in. Until then the old email still signs in.`)
      else if (editPassword) setNotice('Password updated — the teacher can sign in with the new password now.')
      setDrawer(null); setEditing(null); await load()
    } catch (err) { setError(err instanceof Error ? err.message : 'Failed to update teacher.') }
    finally { setSaving(false) }
  }

  async function deleteTeacher(t: Profile) {
    if (!confirm(`Delete teacher ${t.full_name} (${t.email})? Their sign-in account, profile and class assignments will be removed. Marks they already entered stay recorded.`)) return
    setError(null)
    try {
      const { data, error: fnErr } = await supabase.functions.invoke('manage-teacher', {
        body: { action: 'delete', user_id: t.id },
      })
      if (fnErr) throw new Error(fnErr.message)
      if (data && data.ok === false) throw new Error(data.error || 'Failed to delete teacher.')
      await load()
    } catch (err) { setError(err instanceof Error ? err.message : 'Failed to delete teacher.') }
  }

  async function addTeacher(e: React.FormEvent) {
    e.preventDefault(); setError(null); setAddedMsg(null)
    if (!newName.trim() || !newEmail.trim() || !newPassword) { setError('Full name, email and a temporary password are required.'); return }
    setAdding(true)
    try {
      const { data, error: fnErr } = await supabase.functions.invoke('create-teacher', {
        body: { full_name: newName.trim(), email: newEmail.trim(), password: newPassword, phone: newPhone.trim() || null },
      })
      if (fnErr) throw new Error(fnErr.message)
      if (data && data.ok === false) throw new Error(data.error || 'Failed to add teacher.')
      setAddedMsg(`Teacher added: ${newName.trim()} (${newEmail.trim()}). They can sign in with this email and the temporary password — ask them to change it after first sign-in.`)
      setNewName(''); setNewEmail(''); setNewPhone(''); setNewPassword('')
      await load()
    } catch (err) { setError(err instanceof Error ? err.message : 'Failed to add teacher.') }
    finally { setAdding(false) }
  }

  async function assign(e: React.FormEvent) {
    e.preventDefault()
    if (!teacherId || !classId || !assignYearId || !assignSubjectIds.length) { setError('Choose academic year, teacher, class and at least one subject.'); return }
    setAssigning(true); setError(null)
    try {
      // academic_year_id is NOT NULL in the database — without it the insert
      // fails and the teacher ends up with no assignment, so their marks
      // are then refused by RLS ("teacher write own marks" checks for a
      // matching assignment). section_id null means "all sections".
      // Skip subjects this teacher already has for this year/class/section
      // (the database unique key treats NULL sections as distinct, so it
      // would otherwise allow the same assignment twice).
      const already = new Set(assignments
        .filter((a) => a.teacher_id === teacherId && a.academic_year_id === assignYearId && a.class_id === classId && (a.section_id ?? null) === (assignSectionId || null))
        .map((a) => a.subject_id))
      const toAdd = assignSubjectIds.filter((id) => !already.has(id))
      const skipped = assignSubjectIds.length - toAdd.length
      for (const sid of toAdd) {
        await insertRow('teacher_assignments', { teacher_id: teacherId, class_id: classId, section_id: assignSectionId || null, subject_id: sid, academic_year_id: assignYearId })
      }
      const teacherName = teachers.find((t) => t.id === teacherId)?.full_name ?? 'Teacher'
      setNotice(`Assigned ${toAdd.length} subject${toAdd.length === 1 ? '' : 's'} to ${teacherName}${skipped ? ` (${skipped} already assigned, skipped)` : ''}.`)
      setError(null); setDrawer(null); await load()
    }
    catch (err) { setError(err instanceof Error ? err.message : 'Assignment failed.') }
    finally { setAssigning(false) }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-navy-700">Teacher Management</h1>
      <Card>
        <CardHeader title={`Teachers (${teachers.length})`} sub="Teachers sign in with their email and temporary password. Assign them to classes and subjects below." action={<Btn onClick={openAddTeacher} className="w-full justify-center sm:w-auto">+ Add Teacher</Btn>} />
        {loading ? <Loading /> : teachers.length === 0 ? <Empty text="No teachers yet." /> : (
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="border-b bg-gray-50 text-left text-gray-500"><th className="px-5 py-3">Name</th><th className="px-5 py-3">Email</th><th className="px-5 py-3">Phone</th><th className="px-5 py-3 text-right">Actions</th></tr></thead>
            <tbody>{teachers.map((t) => (
              <tr key={t.id} className="border-b hover:bg-gray-50">
                <td className="px-5 py-3">{t.full_name}</td>
                <td className="px-5 py-3">{t.email}</td>
                <td className="px-5 py-3">{t.phone ?? '—'}</td>
                <td className="px-5 py-3 text-right space-x-2">
                  <button className="text-emerald-700 hover:underline" onClick={() => openEditTeacher(t)}>Edit</button>
                  <button className="text-red-600 hover:underline" onClick={() => deleteTeacher(t)}>Delete</button>
                </td>
              </tr>))}</tbody>
          </table></div>)}
        {error && <p className="px-5 pb-4 text-sm text-red-600">{error}</p>}
        {notice && <p className="px-5 pb-4 text-sm text-emerald-700">{notice}</p>}
      </Card>
      <Card>
        <CardHeader title={`Assignments (${assignments.length})`} sub="Teachers can only see and enter marks for their assigned classes and subjects (enforced by RLS)." action={<Btn onClick={openAssign} className="w-full justify-center sm:w-auto">+ Assign Teacher</Btn>} />
        {loading ? <Loading /> : assignments.length === 0 ? <Empty text="No teacher assignments yet." /> : (
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="border-b bg-gray-50 text-left text-gray-500"><th className="px-5 py-3">Teacher</th><th className="px-5 py-3">Year</th><th className="px-5 py-3">Class</th><th className="px-5 py-3">Section</th><th className="px-5 py-3">Subject</th><th className="px-5 py-3 text-right">Actions</th></tr></thead>
            <tbody>{assignments.map((a) => (
              <tr key={a.id} className="border-b hover:bg-gray-50">
                <td className="px-5 py-3">{teachers.find((t) => t.id === a.teacher_id)?.full_name ?? a.teacher_id.slice(0, 8)}</td>
                <td className="px-5 py-3">{years.find((y) => y.id === a.academic_year_id)?.name ?? '—'}</td>
                <td className="px-5 py-3">{classes.find((c) => c.id === a.class_id)?.name ?? '—'}</td>
                <td className="px-5 py-3">{a.section_id ? sections.find((s) => s.id === a.section_id)?.name ?? '—' : 'All'}</td>
                <td className="px-5 py-3">{subjects.find((s) => s.id === a.subject_id)?.name ?? '—'}</td>
                <td className="px-5 py-3 text-right"><button className="text-red-600 hover:underline" onClick={async () => { if (confirm('Remove this assignment?')) { await deleteRow('teacher_assignments', a.id); await load() } }}>Remove</button></td>
              </tr>))}</tbody>
          </table></div>)}
      </Card>

      <Drawer title="Add Teacher" sub="Creates the teacher's sign-in account and teacher role. They sign in with this email and the temporary password." open={drawer === 'teacher'} onClose={() => setDrawer(null)} dirty={addDirty}>
        <form onSubmit={addTeacher} className="space-y-4">
          <div><label className="mb-1 block text-sm font-medium text-gray-700">Full name</label>
            <Input value={newName} onChange={(e) => setNewName(e.target.value)} /></div>
          <div><label className="mb-1 block text-sm font-medium text-gray-700">Email</label>
            <Input type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} /></div>
          <div><label className="mb-1 block text-sm font-medium text-gray-700">Phone (optional)</label>
            <Input value={newPhone} onChange={(e) => setNewPhone(e.target.value)} /></div>
          <div><label className="mb-1 block text-sm font-medium text-gray-700">Temporary password (min 8 characters)</label>
            <Input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} /></div>
          {addedMsg && <p className="text-sm text-emerald-700">{addedMsg}</p>}
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex gap-2 pt-2">
            <Btn type="submit" disabled={adding} className="flex-1 justify-center">{adding ? 'Adding…' : 'Add Teacher'}</Btn>
            <BtnGhost type="button" onClick={() => setDrawer(null)}>Cancel</BtnGhost>
          </div>
        </form>
      </Drawer>

      <Drawer title="Edit Teacher" sub="Changing the email sends a confirmation link to the new address — it only takes effect after the teacher clicks it. A new password takes effect immediately." open={drawer === 'edit'} onClose={() => setDrawer(null)} dirty={editDirty}>
        <form onSubmit={saveEdit} className="space-y-4">
          <div><label className="mb-1 block text-sm font-medium text-gray-700">Full name</label>
            <Input value={editName} onChange={(e) => setEditName(e.target.value)} /></div>
          <div><label className="mb-1 block text-sm font-medium text-gray-700">Email (sign-in)</label>
            <Input type="email" value={editEmail} onChange={(e) => setEditEmail(e.target.value)} /></div>
          <div><label className="mb-1 block text-sm font-medium text-gray-700">Phone</label>
            <Input value={editPhone} onChange={(e) => setEditPhone(e.target.value)} /></div>
          <div><label className="mb-1 block text-sm font-medium text-gray-700">New password (leave blank to keep the current password, min 8 characters)</label>
            <Input type="password" value={editPassword} onChange={(e) => setEditPassword(e.target.value)} autoComplete="new-password" /></div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex gap-2 pt-2">
            <Btn type="submit" disabled={saving} className="flex-1 justify-center">{saving ? 'Saving…' : 'Update'}</Btn>
            <BtnGhost type="button" onClick={() => setDrawer(null)}>Cancel</BtnGhost>
          </div>
        </form>
      </Drawer>

      <Drawer title="Assign Teacher" sub="Teachers can only see and enter marks for their assigned classes and subjects. Tick several subjects to assign them all at once." open={drawer === 'assign'} onClose={() => setDrawer(null)} dirty={assignDirty}>
        <form onSubmit={assign} className="space-y-4">
          <div><label className="mb-1 block text-sm font-medium text-gray-700">Academic year</label>
            <Select value={assignYearId} onChange={(e) => setAssignYearId(e.target.value)} className="w-full">
              <option value="">Year…</option>{years.map((y) => <option key={y.id} value={y.id}>{y.name}{y.is_current ? ' (current)' : ''}</option>)}
            </Select></div>
          <div><label className="mb-1 block text-sm font-medium text-gray-700">Teacher</label>
            <Select value={teacherId} onChange={(e) => setTeacherId(e.target.value)} className="w-full">
              <option value="">Teacher…</option>{teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name} ({t.email})</option>)}
            </Select></div>
          <div><label className="mb-1 block text-sm font-medium text-gray-700">Class</label>
            <Select value={classId} onChange={(e) => { setClassId(e.target.value); setAssignSectionId(''); setAssignSubjectIds([]) }} className="w-full">
              <option value="">Class…</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select></div>
          <div><label className="mb-1 block text-sm font-medium text-gray-700">Section (optional — blank means all sections)</label>
            <Select value={assignSectionId} onChange={(e) => setAssignSectionId(e.target.value)} className="w-full">
              <option value="">All sections</option>{sections.filter((s) => !classId || s.class_id === classId).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </Select></div>
          <div>
            <div className="mb-1 flex items-baseline justify-between">
              <label className="block text-sm font-medium text-gray-700">Subjects for {classId ? classes.find((c) => c.id === classId)?.name ?? 'this class' : 'the class'} — tick one or more</label>
              {assignableSubjects.length > 0 && (
                <span className="space-x-2 text-xs">
                  <button type="button" className="text-emerald-700 hover:underline" onClick={() => setAssignSubjectIds(assignableSubjects.map((s) => s.id))}>Select all</button>
                  <button type="button" className="text-gray-500 hover:underline" onClick={() => setAssignSubjectIds([])}>Clear</button>
                </span>)}
            </div>
            {!classId ? (
              <p className="text-sm text-gray-500">Choose a class first — its subjects will appear here.</p>
            ) : assignableSubjects.length === 0 ? (
              <p className="text-sm text-gray-500">No subjects configured for this class yet — add them on the Subjects page first.</p>
            ) : (
              <div className="max-h-48 overflow-y-auto rounded border border-gray-300">
                {assignableSubjects.map((s) => (
                  <label key={s.id} className="flex cursor-pointer items-center gap-2 border-b border-gray-100 px-3 py-2 text-sm last:border-b-0 hover:bg-gray-50">
                    <input type="checkbox" checked={assignSubjectIds.includes(s.id)} onChange={(e) => setAssignSubjectIds((ids) => e.target.checked ? [...ids, s.id] : ids.filter((x) => x !== s.id))} />
                    <span>{s.name}</span> 
                  </label>))}
              </div>
            )}
            {assignSubjectIds.length > 0 && <p className="mt-1 text-xs text-gray-500">{assignSubjectIds.length} subject{assignSubjectIds.length === 1 ? '' : 's'} selected</p>}
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex gap-2 pt-2">
            <Btn type="submit" disabled={assigning} className="flex-1 justify-center">{assigning ? 'Assigning…' : `Assign${assignSubjectIds.length ? ` (${assignSubjectIds.length})` : ''}`}</Btn>
            <BtnGhost type="button" onClick={() => setDrawer(null)}>Cancel</BtnGhost>
          </div>
        </form>
      </Drawer>
    </div>
  )
}
