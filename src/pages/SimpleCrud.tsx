import { useEffect, useState } from 'react'
import { fetchTable, insertRow, updateRow, deleteRow } from '../lib/api'
import { Card, CardHeader, Btn, BtnGhost, Input, Empty, Loading, Select } from '../components/ui'
import Drawer from '../components/Drawer'

interface Field { key: string; label: string; type?: 'text' | 'number' | 'select'; options?: (string | { value: string; label: string })[]; default?: string | number; required?: boolean }
interface Row { id: string; [k: string]: unknown }

/** Small reusable CRUD page for config tables (academic years, groups, subjects, exams). Add / Edit open in a slide-over drawer. */
export default function SimpleCrud({ title, sub, table, fields, orderBy }: {
  title: string; sub: string; table: string; fields: Field[]; orderBy?: string
}) {
  const [rows, setRows] = useState<Row[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [form, setForm] = useState<Record<string, string>>({})
  const [initialForm, setInitialForm] = useState<Record<string, string>>({})
  const formDirty = fields.some((f) => (form[f.key] ?? '') !== (initialForm[f.key] ?? ''))
  const [editing, setEditing] = useState<Row | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)

  // Show the label (e.g. the year name) instead of a raw id when a select
  // field stores an id, such as academic_year_id on the Exams page.
  function displayValue(f: Field, value: unknown): string {
    if (value == null) return '—'
    if (f.options) {
      const match = f.options.find((o) => typeof o === 'object' && o.value === String(value))
      if (match && typeof match === 'object') return match.label
    }
    return String(value)
  }

  async function load() {
    setLoading(true)
    try {
      const data = await fetchTable<Row>(table, (q) => orderBy ? q.order(orderBy) : q)
      setRows(data)
    } catch (e) { setError(e instanceof Error ? e.message : 'Load failed') }
    finally { setLoading(false) }
  }
  useEffect(() => { load() }, [table])

  // Pre-fill field defaults (e.g. Full marks 100) so the Add form never
  // submits a blank for a column the database requires.
  function openAdd() { const init = Object.fromEntries(fields.filter((f) => f.default !== undefined).map((f) => [f.key, String(f.default)])); setEditing(null); setForm(init); setInitialForm(init); setError(null); setDrawerOpen(true) }
  function openEdit(r: Row) {
    const init = Object.fromEntries(fields.map((f) => [f.key, String(r[f.key] ?? '')]))
    setEditing(r)
    setForm(init)
    setInitialForm(init)
    setError(null); setDrawerOpen(true)
  }

  // Turn the database's technical error into plain language: the drawer
  // used to show the raw Postgres message (or just "Save failed"), which
  // never said what to fix.
  function friendlyError(err: unknown): string {
    const code = (err as { code?: string })?.code
    const message = err instanceof Error ? err.message : 'Save failed'
    if (code === '23505') return 'A record with these values already exists — they must be unique. Change the value and try again.'
    if (code === '23514') return 'One of the values is outside its allowed range. Check the field limits and try again.'
    if (code === '23502') return 'A required field is empty. Fill in every required field and try again.'
    if (message.includes('row-level security')) return 'Your account does not have permission to save here. Sign in as an admin.'
    return message
  }

  async function save(e: React.FormEvent) {
    e.preventDefault(); setError(null)
    const payload: Record<string, unknown> = {}
    fields.forEach((f) => { payload[f.key] = f.type === 'number' ? (form[f.key] === '' || form[f.key] == null ? (f.default ?? null) : Number(form[f.key])) : form[f.key] ?? '' })
    try {
      if (editing) await updateRow(table, editing.id, payload)
      else await insertRow(table, payload)
      setForm({}); setEditing(null); setDrawerOpen(false); await load()
    } catch (err) { setError(friendlyError(err)) }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-navy-700">{title}</h1>
      <Card>
        <CardHeader title={`${title} (${rows.length})`} sub={sub} action={<Btn onClick={openAdd} className="w-full justify-center sm:w-auto">+ Add</Btn>} />
        {loading ? <Loading /> : rows.length === 0 ? <Empty text="No records yet." /> : (
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="border-b bg-gray-50 text-left text-gray-500">{fields.map((f) => <th key={f.key} className="px-5 py-3">{f.label}</th>)}<th className="px-5 py-3 text-right">Actions</th></tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id} className="border-b hover:bg-gray-50">
                {fields.map((f) => <td key={f.key} className="px-5 py-3">{displayValue(f, r[f.key])}</td>)}
                <td className="px-5 py-3 text-right space-x-2">
                  <button className="text-emerald-700 hover:underline" onClick={() => openEdit(r)}>Edit</button>
                  <button className="text-red-600 hover:underline" onClick={async () => { if (confirm('Delete this record?')) { await deleteRow(table, r.id); await load() } }}>Delete</button>
                </td>
              </tr>))}</tbody>
          </table></div>)}
      </Card>

      <Drawer title={editing ? 'Edit' : 'Add'} sub={sub} open={drawerOpen} onClose={() => setDrawerOpen(false)} dirty={formDirty}>
        <form onSubmit={save} className="space-y-4">
          {fields.map((f) => (
            <div key={f.key}>
              <label className="mb-1 block text-sm font-medium text-gray-700">{f.label}</label>
              {f.type === 'select' ? (
                <Select value={form[f.key] ?? ''} required={f.required} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} className="w-full">
                  <option value="">{f.label}…</option>{f.options?.map((o) => { const v = typeof o === 'string' ? o : o.value; const l = typeof o === 'string' ? o : o.label; return <option key={v} value={v}>{l}</option> })}
                </Select>
              ) : (
                <Input type={f.type ?? 'text'} required={f.required} value={form[f.key] ?? ''} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
              )}
            </div>
          ))}
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex gap-2 pt-2">
            <Btn type="submit" className="flex-1 justify-center">{editing ? 'Update' : 'Add'}</Btn>
            <BtnGhost type="button" onClick={() => setDrawerOpen(false)}>Cancel</BtnGhost>
          </div>
        </form>
      </Drawer>
    </div>
  )
}
