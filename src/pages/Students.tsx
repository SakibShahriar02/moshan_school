import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { fetchTable, insertRow, updateRow, deleteRow } from '../lib/api'
import { Card, CardHeader, Btn, BtnGhost, Input, Select, Empty, Loading, Badge } from '../components/ui'
import { isValidStudentCode } from '../lib/validation'

interface Student { id: string; student_code: string; full_name: string; gender?: string; guardian_name?: string; guardian_phone?: string }

export default function Students() {
  const [rows, setRows] = useState<Student[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [code, setCode] = useState('')
  const [name, setName] = useState('')
  const [gender, setGender] = useState('Male')
  const [guardian, setGuardian] = useState('')
  const [editing, setEditing] = useState<Student | null>(null)
  const PAGE_SIZE = 20

  async function load() {
    setLoading(true)
    try { setRows(await fetchTable<Student>('students')) }
    catch (e) { setError(e instanceof Error ? e.message : 'Load failed') }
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
  // Auto-fill the code field with the next free code whenever the form is
  // empty and we are not editing. The field stays editable — change it if needed.
  useEffect(() => {
    if (!editing && code === '' && !loading) setCode(nextCode(rows))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, editing, loading])

  const filtered = rows.filter((r) => (r.full_name + r.student_code).toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => a.student_code.localeCompare(b.student_code))
  const pageRows = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!isValidStudentCode(code)) { setError('Student code must look like MHS001'); return }
    if (!name.trim()) { setError('Name is required'); return }
    setError(null)
    try {
      if (editing) await updateRow('students', editing.id, { student_code: code.toUpperCase(), full_name: name, gender, guardian_name: guardian })
      else await insertRow('students', { student_code: code.toUpperCase(), full_name: name, gender, guardian_name: guardian })
      setCode(''); setName(''); setGuardian(''); setEditing(null); await load()
    } catch (err) { setError(err instanceof Error ? err.message : 'Save failed') }
  }
  async function remove(id: string) {
    if (!confirm('Delete this student? Enrolments will also be removed.')) return
    await deleteRow('students', id); await load()
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-navy-700">Student Management</h1>
      <Card>
        <CardHeader title={editing ? 'Edit Student' : 'Add Student'} sub="Student code is filled in automatically with the next free MHS number — change it if needed. Student identity is separate from yearly enrolment records." />
        <form onSubmit={save} className="grid gap-3 p-5 sm:grid-cols-5">
          <Input placeholder="MHS001" value={code} onChange={(e) => setCode(e.target.value)} />
          <Input placeholder="Full name" value={name} onChange={(e) => setName(e.target.value)} />
          <Select value={gender} onChange={(e) => setGender(e.target.value)}><option>Male</option><option>Female</option><option>Other</option></Select>
          <Input placeholder="Guardian name" value={guardian} onChange={(e) => setGuardian(e.target.value)} />
          <div className="flex gap-2"><Btn type="submit">{editing ? 'Update' : 'Add'}</Btn>{editing && <BtnGhost type="button" onClick={() => { setEditing(null); setCode(''); setName('') }}>Cancel</BtnGhost>}</div>
        </form>
        {error && <p className="px-5 pb-4 text-sm text-red-600">{error}</p>}
      </Card>
      <Card>
        <CardHeader title={`Students (${filtered.length})`} action={<Input placeholder="Search name or ID…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} className="w-56" />} />
        {loading ? <Loading /> : pageRows.length === 0 ? <Empty text="No students yet. Add one above or import via Excel." /> : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b bg-gray-50 text-left text-gray-500"><th className="px-5 py-3">Student ID</th><th className="px-5 py-3">Name</th><th className="px-5 py-3">Gender</th><th className="px-5 py-3">Guardian</th><th className="px-5 py-3 text-right">Actions</th></tr></thead>
              <tbody>{pageRows.map((r) => (
                <tr key={r.id} className="border-b hover:bg-gray-50">
                  <td className="px-5 py-3 font-medium">{r.student_code}</td>
                  <td className="px-5 py-3">{r.full_name}</td>
                  <td className="px-5 py-3">{r.gender ?? '—'}</td>
                  <td className="px-5 py-3">{r.guardian_name ?? '—'}</td>
                  <td className="px-5 py-3 text-right space-x-2">
                    <button className="text-emerald-700 hover:underline" onClick={() => { setEditing(r); setCode(r.student_code); setName(r.full_name); setGender(r.gender ?? 'Male'); setGuardian(r.guardian_name ?? '') }}>Edit</button>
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
        <div className="px-5 pb-4"><Badge tone="blue">Enrol students into a class/section/group for an academic year from the Classes &amp; Sections page or via Excel import.</Badge></div>
      </Card>
    </div>
  )
}
