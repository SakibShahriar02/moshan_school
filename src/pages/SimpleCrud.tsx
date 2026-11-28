import { useEffect, useState } from 'react'
import { fetchTable, insertRow, updateRow, deleteRow } from '../lib/api'
import { Card, CardHeader, Btn, BtnGhost, Input, Empty, Loading } from '../components/ui'

interface Field { key: string; label: string; type?: 'text' | 'number' | 'select'; options?: string[] }
interface Row { id: string; [k: string]: unknown }

/** Small reusable CRUD page for config tables (academic years, groups, subjects, exams). */
export default function SimpleCrud({ title, sub, table, fields, orderBy }: {
  title: string; sub: string; table: string; fields: Field[]; orderBy?: string
}) {
  const [rows, setRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [form, setForm] = useState<Record<string, string>>({})
  const [editing, setEditing] = useState<Row | null>(null)

  async function load() {
    setLoading(true)
    try {
      const data = await fetchTable<Row>(table, (q) => orderBy ? q.order(orderBy) : q)
      setRows(data)
    } catch (e) { setError(e instanceof Error ? e.message : 'Load failed') }
    finally { setLoading(false) }
  }
  useEffect(() => { load() }, [table])

  async function save(e: React.FormEvent) {
    e.preventDefault(); setError(null)
    const payload: Record<string, unknown> = {}
    fields.forEach((f) => { payload[f.key] = f.type === 'number' ? (form[f.key] === '' || form[f.key] == null ? null : Number(form[f.key])) : form[f.key] ?? '' })
    try {
      if (editing) await updateRow(table, editing.id, payload)
      else await insertRow(table, payload)
      setForm({}); setEditing(null); await load()
    } catch (err) { setError(err instanceof Error ? err.message : 'Save failed') }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-navy-700">{title}</h1>
      <Card>
        <CardHeader title={editing ? 'Edit' : 'Add'} sub={sub} />
        <form onSubmit={save} className="flex flex-wrap gap-3 p-5">
          {fields.map((f) => f.type === 'select' ? (
            <select key={f.key} value={form[f.key] ?? ''} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} className="rounded-lg border border-gray-300 px-3 py-2 text-sm bg-white">
              <option value="">{f.label}…</option>{f.options?.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
          ) : (
            <Input key={f.key} type={f.type ?? 'text'} placeholder={f.label} value={form[f.key] ?? ''} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} className="w-48" />
          ))}
          <Btn type="submit">{editing ? 'Update' : 'Add'}</Btn>
          {editing && <BtnGhost type="button" onClick={() => { setEditing(null); setForm({}) }}>Cancel</BtnGhost>}
        </form>
        {error && <p className="px-5 pb-4 text-sm text-red-600">{error}</p>}
      </Card>
      <Card>
        <CardHeader title={`${title} (${rows.length})`} />
        {loading ? <Loading /> : rows.length === 0 ? <Empty text="No records yet." /> : (
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="border-b bg-gray-50 text-left text-gray-500">{fields.map((f) => <th key={f.key} className="px-5 py-3">{f.label}</th>)}<th className="px-5 py-3 text-right">Actions</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id} className="border-b hover:bg-gray-50">
                {fields.map((f) => <td key={f.key} className="px-5 py-3">{String(r[f.key] ?? '—')}</td>)}
                <td className="px-5 py-3 text-right space-x-2">
                  <button className="text-emerald-700 hover:underline" onClick={() => { setEditing(r); setForm(Object.fromEntries(fields.map((f) => [f.key, String(r[f.key] ?? '')]))) }}>Edit</button>
                  <button className="text-red-600 hover:underline" onClick={async () => { if (confirm('Delete this record?')) { await deleteRow(table, r.id); await load() } }}>Delete</button>
                </td>
              </tr>))}</tbody>
          </table></div>)}
      </Card>
    </div>
  )
}
