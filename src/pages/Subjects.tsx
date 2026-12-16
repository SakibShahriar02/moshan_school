import { useEffect, useMemo, useState } from 'react'
import { supabase } from '../lib/supabase'
import { Card, CardHeader, Btn, BtnGhost, Input, Empty, Loading } from '../components/ui'
import Drawer from '../components/Drawer'
import { restrictionsBySubject } from '../lib/subjectSections'

interface SubjectRow {
  id: string
  name: string
  name_bn: string | null
  code: string
  full_marks: number
  class_level: number | null
  is_optional: boolean
  combined_code: string | null
  combined_name: string | null
  combined_name_bn: string | null
}
interface SectionRow { id: string; name: string; class_id: string; classes?: { name: string; level: number } | null }

const SUB = 'Verify subject lists with the school before publishing real results. ICT is 50 marks; all other subjects are 100 marks unless set otherwise. The Bengali name prints on the Bengali report card. A subject can be limited to certain sections (e.g. Home Economics for Section B, Agriculture for Section A) — leave every section unticked to keep it for all sections.'

export default function Subjects() {
  const [rows, setRows] = useState<SubjectRow[]>([])
  const [sections, setSections] = useState<SectionRow[]>([])
  const [restrictions, setRestrictions] = useState<Map<string, Set<string>>>(new Map())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [editing, setEditing] = useState<SubjectRow | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [form, setForm] = useState<Record<string, string>>({})
  const [optional, setOptional] = useState(false)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [initial, setInitial] = useState<{ form: Record<string, string>; optional: boolean; picked: string }>({ form: {}, optional: false, picked: '' })

  const dirty = JSON.stringify(form) !== JSON.stringify(initial.form) || optional !== initial.optional || [...picked].sort().join(',') !== initial.picked

  async function load() {
    setLoading(true)
    try {
      const [subs, secs, ss] = await Promise.all([
        supabase.from('subjects').select('*').order('code'),
        supabase.from('sections').select('id,name,class_id,classes(name,level)').order('name'),
        supabase.from('subject_sections').select('subject_id,section_id'),
      ])
      if (subs.error) throw subs.error
      if (secs.error) throw secs.error
      if (ss.error) throw ss.error
      setRows((subs.data ?? []) as SubjectRow[])
      setSections(((secs.data ?? []) as unknown as SectionRow[]).sort((a, b) => (a.classes?.level ?? 0) - (b.classes?.level ?? 0) || a.name.localeCompare(b.name)))
      setRestrictions(restrictionsBySubject(ss.data ?? []))
    } catch (e) { setError(e instanceof Error ? e.message : 'Load failed') }
    finally { setLoading(false) }
  }
  useEffect(() => { load() }, [])

  const sectionsByClass = useMemo(() => {
    const groups = new Map<string, SectionRow[]>()
    sections.forEach((s) => {
      const key = s.classes?.name ?? 'Class'
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key)!.push(s)
    })
    return [...groups.entries()]
  }, [sections])

  function sectionLabel(subjectId: string): string {
    const set = restrictions.get(subjectId)
    if (!set || set.size === 0) return 'All sections'
    const names = sections.filter((s) => set.has(s.id)).map((s) => `${s.classes?.name ?? ''} ${s.name}`.trim())
    return names.length ? names.join(', ') : 'Restricted'
  }

  function openAdd() {
    const init = { name: '', name_bn: '', code: '', full_marks: '100', class_level: '', combined_code: '', combined_name: '', combined_name_bn: '' }
    setEditing(null); setForm(init); setOptional(false); setPicked(new Set())
    setInitial({ form: init, optional: false, picked: '' }); setError(null); setDrawerOpen(true)
  }
  function openEdit(r: SubjectRow) {
    const init = {
      name: r.name, name_bn: r.name_bn ?? '', code: r.code, full_marks: String(r.full_marks ?? 100),
      class_level: r.class_level == null ? '' : String(r.class_level),
      combined_code: r.combined_code ?? '', combined_name: r.combined_name ?? '', combined_name_bn: r.combined_name_bn ?? '',
    }
    const pick = new Set(restrictions.get(r.id) ?? [])
    setEditing(r); setForm(init); setOptional(!!r.is_optional); setPicked(pick)
    setInitial({ form: init, optional: !!r.is_optional, picked: [...pick].sort().join(',') }); setError(null); setDrawerOpen(true)
  }

  function friendlyError(err: unknown): string {
    const code = (err as { code?: string })?.code
    const message = err instanceof Error ? err.message : ((err as { message?: string })?.message ?? 'Save failed')
    if (code === '23505') return 'A subject with this code already exists — codes must be unique.'
    if (code === '23514') return 'One of the values is outside its allowed range. Check the field limits and try again.'
    if (code === '23502') return 'A required field is empty. Fill in every required field and try again.'
    if (message.includes('row-level security')) return 'Your account does not have permission to save here. Sign in as an admin.'
    return message
  }

  async function save(e: React.FormEvent) {
    e.preventDefault(); setError(null)
    const payload = {
      name: form.name.trim(), name_bn: form.name_bn.trim() || null, code: form.code.trim().toUpperCase(),
      full_marks: form.full_marks === '' ? 100 : Number(form.full_marks),
      class_level: form.class_level === '' ? null : Number(form.class_level),
      is_optional: optional,
      combined_code: form.combined_code.trim(), combined_name: form.combined_name.trim() || null, combined_name_bn: form.combined_name_bn.trim() || null,
    }
    try {
      let subjectId = editing?.id
      if (editing) {
        const { error: err } = await supabase.from('subjects').update(payload).eq('id', editing.id)
        if (err) throw err
      } else {
        const { data, error: err } = await supabase.from('subjects').insert(payload).select('id').single()
        if (err) throw err
        subjectId = (data as { id: string }).id
      }
      // Replace the section scope: no rows = all sections.
      const { error: delErr } = await supabase.from('subject_sections').delete().eq('subject_id', subjectId)
      if (delErr) throw delErr
      if (picked.size) {
        const { error: insErr } = await supabase.from('subject_sections').insert([...picked].map((section_id) => ({ subject_id: subjectId, section_id })))
        if (insErr) throw insErr
      }
      setDrawerOpen(false); setEditing(null); await load()
    } catch (err) { setError(friendlyError(err)) }
  }

  async function remove(r: SubjectRow) {
    if (!confirm(`Delete subject ${r.name} (${r.code})?`)) return
    const { error: err } = await supabase.from('subjects').delete().eq('id', r.id)
    if (err) { setError(friendlyError(err)); return }
    await load()
  }

  const fields: { key: string; label: string; type?: string; required?: boolean }[] = [
    { key: 'name', label: 'Subject name', required: true },
    { key: 'name_bn', label: 'Name in Bengali (e.g. বাংলা)' },
    { key: 'code', label: 'Code (e.g. BAN)', required: true },
    { key: 'full_marks', label: 'Full marks', type: 'number' },
    { key: 'class_level', label: 'Class level (6–10, blank = all)', type: 'number' },
    { key: 'combined_code', label: 'Combined group code (e.g. BAN — blank = stands alone)' },
    { key: 'combined_name', label: 'Combined subject name (e.g. Bangla)' },
    { key: 'combined_name_bn', label: 'Combined name in Bengali (e.g. বাংলা)' },
  ]

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-navy-700">Subject Management</h1>
      <Card>
        <CardHeader title={`Subject Management (${rows.length})`} sub={SUB} action={<Btn onClick={openAdd} className="w-full justify-center sm:w-auto">+ Add</Btn>} />
        {loading ? <Loading /> : rows.length === 0 ? <Empty text="No records yet." /> : (
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="border-b bg-gray-50 text-left text-gray-500">
              <th className="px-5 py-3">Subject name</th><th className="px-5 py-3">Code</th><th className="px-5 py-3">Full marks</th><th className="px-5 py-3">Class level</th><th className="px-5 py-3">Sections</th><th className="px-5 py-3">Optional</th><th className="px-5 py-3 text-right">Actions</th>
            </tr></thead>
            <tbody>{rows.map((r) => (
              <tr key={r.id} className="border-b hover:bg-gray-50">
                <td className="px-5 py-3">{r.name}{r.name_bn ? <span className="text-gray-500"> · {r.name_bn}</span> : null}</td>
                <td className="px-5 py-3">{r.code}</td>
                <td className="px-5 py-3">{r.full_marks}</td>
                <td className="px-5 py-3">{r.class_level ?? '—'}</td>
                <td className="px-5 py-3">{sectionLabel(r.id)}</td>
                <td className="px-5 py-3">{r.is_optional ? 'Yes' : '—'}</td>
                <td className="px-5 py-3 text-right space-x-2">
                  <button className="text-emerald-700 hover:underline" onClick={() => openEdit(r)}>Edit</button>
                  <button className="text-red-600 hover:underline" onClick={() => remove(r)}>Delete</button>
                </td>
              </tr>))}</tbody>
          </table></div>)}
      </Card>
      <p className="mt-4 text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3">Administrator check required: verify the subject list and grading policy before publishing real results. The Classes 9–10 Science list in the seed data is an illustrative sample, not a verified curriculum.</p>

      <Drawer title={editing ? 'Edit' : 'Add'} sub={SUB} open={drawerOpen} onClose={() => setDrawerOpen(false)} dirty={dirty}>
        <form onSubmit={save} className="space-y-4">
          {fields.map((f) => (
            <div key={f.key}>
              <label className="mb-1 block text-sm font-medium text-gray-700">{f.label}</label>
              <Input type={f.type ?? 'text'} required={f.required} value={form[f.key] ?? ''} onChange={(e) => setForm({ ...form, [f.key]: e.target.value })} />
            </div>
          ))}
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={optional} onChange={(e) => setOptional(e.target.checked)} />
            Optional subject (4th subject — adds a GPA bonus instead of counting as required)
          </label>
          <div>
            <p className="mb-1 text-sm font-medium text-gray-700">Sections this subject belongs to</p>
            <p className="mb-2 text-xs text-gray-500">Tick the sections that take this subject. Leave everything unticked for all sections. Students in other sections will not see it in Marks Entry, will not need its marks to publish, and it will not print on their report cards.</p>
            {sectionsByClass.map(([className, secs]) => (
              <div key={className} className="mb-2">
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-400">{className}</p>
                <div className="flex flex-wrap gap-3">
                  {secs.map((s) => (
                    <label key={s.id} className="flex items-center gap-1.5 text-sm text-gray-700">
                      <input type="checkbox" checked={picked.has(s.id)} onChange={(e) => setPicked((prev) => { const next = new Set(prev); if (e.target.checked) next.add(s.id); else next.delete(s.id); return next })} />
                      Section {s.name}
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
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
