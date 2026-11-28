import { useEffect, useState } from 'react'
import { fetchTable, insertRow, deleteRow } from '../lib/api'
import { supabase } from '../lib/supabase'
import { Card, CardHeader, Btn, Input, Select, Empty, Loading } from '../components/ui'

interface Profile { id: string; full_name: string; email: string }
interface Assignment { id: string; teacher_id: string; class_id: string; subject_id: string; classes?: { name: string }; subjects?: { name: string } }

export default function Teachers() {
  const [teachers, setTeachers] = useState<Profile[]>([])
  const [classes, setClasses] = useState<{ id: string; name: string }[]>([])
  const [subjects, setSubjects] = useState<{ id: string; name: string }[]>([])
  const [assignments, setAssignments] = useState<Assignment[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [teacherId, setTeacherId] = useState('')
  const [classId, setClassId] = useState('')
  const [subjectId, setSubjectId] = useState('')
  const [newName, setNewName] = useState('')
  const [newEmail, setNewEmail] = useState('')
  const [newPhone, setNewPhone] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [adding, setAdding] = useState(false)
  const [addedMsg, setAddedMsg] = useState<string | null>(null)

  async function load() {
    setLoading(true)
    try {
      const [p, c, s, a] = await Promise.all([
        fetchTable<Profile>('profiles'),
        fetchTable<{ id: string; name: string }>('classes'),
        fetchTable<{ id: string; name: string }>('subjects'),
        fetchTable<Assignment>('teacher_assignments'),
      ])
      setTeachers(p); setClasses(c); setSubjects(s); setAssignments(a)
    } catch (e) { setError(e instanceof Error ? e.message : 'Load failed') }
    finally { setLoading(false) }
  }
  useEffect(() => { load() }, [])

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
    if (!teacherId || !classId || !subjectId) { setError('Choose teacher, class and subject.'); return }
    try { await insertRow('teacher_assignments', { teacher_id: teacherId, class_id: classId, subject_id: subjectId }); setError(null); await load() }
    catch (err) { setError(err instanceof Error ? err.message : 'Assignment failed — the teacher may already be assigned.') }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-navy-700">Teacher Management</h1>
      <Card><CardHeader title="Add Teacher" sub="Creates the teacher's sign-in account and teacher role. They sign in with this email and the temporary password." />
        <form onSubmit={addTeacher} className="flex flex-wrap gap-3 p-5">
          <Input placeholder="Full name" value={newName} onChange={(e) => setNewName(e.target.value)} className="w-48" />
          <Input placeholder="Email" type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} className="w-56" />
          <Input placeholder="Phone (optional)" value={newPhone} onChange={(e) => setNewPhone(e.target.value)} className="w-40" />
          <Input placeholder="Temporary password (min 8 characters)" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className="w-56" />
          <Btn type="submit" disabled={adding}>{adding ? 'Adding…' : 'Add Teacher'}</Btn>
        </form>
        {addedMsg && <p className="px-5 pb-4 text-sm text-emerald-700">{addedMsg}</p>}
        {error && <p className="px-5 pb-4 text-sm text-red-600">{error}</p>}
      </Card>
      <Card><CardHeader title="Assign Teacher to Class & Subject" sub="Teachers can only see and enter marks for their assigned classes and subjects (enforced by RLS)." />
        <form onSubmit={assign} className="flex flex-wrap gap-3 p-5">
          <Select value={teacherId} onChange={(e) => setTeacherId(e.target.value)}><option value="">Teacher…</option>{teachers.map((t) => <option key={t.id} value={t.id}>{t.full_name} ({t.email})</option>)}</Select>
          <Select value={classId} onChange={(e) => setClassId(e.target.value)}><option value="">Class…</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
          <Select value={subjectId} onChange={(e) => setSubjectId(e.target.value)}><option value="">Subject…</option>{subjects.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>
          <Btn type="submit">Assign</Btn>
        </form>
        {error && <p className="px-5 pb-4 text-sm text-red-600">{error}</p>}
      </Card>
      <Card><CardHeader title={`Assignments (${assignments.length})`} />
        {loading ? <Loading /> : assignments.length === 0 ? <Empty text="No teacher assignments yet." /> : (
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="border-b bg-gray-50 text-left text-gray-500"><th className="px-5 py-3">Teacher</th><th className="px-5 py-3">Class</th><th className="px-5 py-3">Subject</th><th className="px-5 py-3 text-right">Actions</th></tr></thead>
            <tbody>{assignments.map((a) => (
              <tr key={a.id} className="border-b hover:bg-gray-50">
                <td className="px-5 py-3">{teachers.find((t) => t.id === a.teacher_id)?.full_name ?? a.teacher_id.slice(0, 8)}</td>
                <td className="px-5 py-3">{classes.find((c) => c.id === a.class_id)?.name ?? '—'}</td>
                <td className="px-5 py-3">{subjects.find((s) => s.id === a.subject_id)?.name ?? '—'}</td>
                <td className="px-5 py-3 text-right"><button className="text-red-600 hover:underline" onClick={async () => { if (confirm('Remove this assignment?')) { await deleteRow('teacher_assignments', a.id); await load() } }}>Remove</button></td>
              </tr>))}</tbody>
          </table></div>)}
      </Card>
    </div>
  )
}
