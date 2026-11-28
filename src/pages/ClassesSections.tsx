import { useEffect, useState } from 'react'
import { fetchTable, insertRow, deleteRow } from '../lib/api'
import { Card, CardHeader, Btn, Input, Select, Empty, Loading } from '../components/ui'

export default function ClassesSections() {
  const [classes, setClasses] = useState<{ id: string; name: string; level: number }[]>([])
  const [sections, setSections] = useState<{ id: string; class_id: string; name: string }[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [classId, setClassId] = useState('')
  const [sectionName, setSectionName] = useState('')

  async function load() {
    setLoading(true)
    try {
      setClasses(await fetchTable('classes'))
      setSections(await fetchTable('sections'))
    } catch (e) { setError(e instanceof Error ? e.message : 'Load failed') }
    finally { setLoading(false) }
  }
  useEffect(() => { load() }, [])

  async function addSection(e: React.FormEvent) {
    e.preventDefault()
    if (!classId || !sectionName.trim()) { setError('Choose a class and a section name.'); return }
    try { await insertRow('sections', { class_id: classId, name: sectionName.trim().toUpperCase() }); setSectionName(''); setError(null); await load() }
    catch (err) { setError(err instanceof Error ? err.message : 'Could not add section (duplicate?)') }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-navy-700">Classes &amp; Sections</h1>
      <Card><CardHeader title="Add Section" sub="Classes 6–10 are seeded by the migration. Add sections (A, B, …) per class here." />
        <form onSubmit={addSection} className="flex flex-wrap gap-3 p-5">
          <Select value={classId} onChange={(e) => setClassId(e.target.value)}><option value="">Class…</option>{classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
          <Input placeholder="Section (e.g. B)" value={sectionName} onChange={(e) => setSectionName(e.target.value)} className="w-48" />
          <Btn type="submit">Add Section</Btn>
        </form>
        {error && <p className="px-5 pb-4 text-sm text-red-600">{error}</p>}
      </Card>
      <Card><CardHeader title="Classes & Sections" />
        {loading ? <Loading /> : classes.length === 0 ? <Empty text="No classes yet — run supabase/seed.sql." /> : (
          <div className="space-y-3 p-5">{classes.sort((a, b) => a.level - b.level).map((c) => (
            <div key={c.id} className="flex items-center justify-between rounded-lg bg-gray-50 px-4 py-3">
              <span className="font-medium">{c.name}</span>
              <span className="text-sm text-gray-500">Sections: {sections.filter((s) => s.class_id === c.id).map((s) => s.name).join(', ') || '—'}</span>
            </div>))}</div>)}
      </Card>
      <Card><CardHeader title="Sections" />
        <div className="p-5 space-y-2">{sections.map((s) => (
          <div key={s.id} className="flex items-center justify-between text-sm border-b pb-2">
            <span>{classes.find((c) => c.id === s.class_id)?.name ?? '—'} — Section {s.name}</span>
            <button className="text-red-600 hover:underline" onClick={async () => { if (confirm('Delete this section?')) { await deleteRow('sections', s.id); await load() } }}>Delete</button>
          </div>))}</div>
      </Card>
    </div>
  )
}
