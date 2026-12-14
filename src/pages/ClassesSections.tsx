import { useEffect, useMemo, useState } from 'react'
import { fetchTable, insertRow, updateRow, deleteRow } from '../lib/api'
import { Card, CardHeader, Btn, BtnGhost, Input, Select, Empty, Loading } from '../components/ui'
import Drawer from '../components/Drawer'

type ClassRow = { id: string; name: string; level: number }
type SectionRow = { id: string; class_id: string; name: string }
type EnrolmentRow = { id: string; section_id: string }

function errText(e: unknown, fallback: string) {
  if (e instanceof Error) return e.message
  if (e && typeof e === 'object' && 'message' in e) return String((e as { message: unknown }).message)
  return fallback
}

export default function ClassesSections() {
  const [classes, setClasses] = useState<ClassRow[]>([])
  const [sections, setSections] = useState<SectionRow[]>([])
  const [enrolments, setEnrolments] = useState<EnrolmentRow[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  // Add Section drawer
  const [classId, setClassId] = useState('')
  const [sectionName, setSectionName] = useState('')
  const [drawerOpen, setDrawerOpen] = useState(false)

  // Rename drawer
  const [renaming, setRenaming] = useState<SectionRow | null>(null)
  const [newName, setNewName] = useState('')
  const [renameError, setRenameError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function load() {
    setLoading(true)
    try {
      setClasses(await fetchTable('classes'))
      setSections(await fetchTable('sections'))
      // Enrolment counts are display-only here; if this read fails the page still works.
      try { setEnrolments(await fetchTable('enrollments')) } catch { setEnrolments([]) }
    } catch (e) { setError(errText(e, 'Load failed')) }
    finally { setLoading(false) }
  }
  useEffect(() => { load() }, [])

  const countFor = (sectionId: string) => enrolments.filter((e) => e.section_id === sectionId).length
  const className = (id: string) => classes.find((c) => c.id === id)?.name ?? '—'
  const sortedClasses = useMemo(() => [...classes].sort((a, b) => a.level - b.level), [classes])
  const sortedSections = useMemo(() => [...sections].sort((a, b) => {
    const la = classes.find((c) => c.id === a.class_id)?.level ?? 99
    const lb = classes.find((c) => c.id === b.class_id)?.level ?? 99
    return la - lb || a.name.localeCompare(b.name)
  }), [sections, classes])

  function openAddSection() { setClassId(''); setSectionName(''); setError(null); setNotice(null); setDrawerOpen(true) }

  async function addSection(e: React.FormEvent) {
    e.preventDefault()
    if (!classId || !sectionName.trim()) { setError('Choose a class and a section name.'); return }
    try {
      await insertRow('sections', { class_id: classId, name: sectionName.trim().toUpperCase() })
      setSectionName(''); setError(null); setDrawerOpen(false); await load()
    } catch (err) { setError(errText(err, 'Could not add section (duplicate?)')) }
  }

  function openRename(s: SectionRow) {
    setRenaming(s); setNewName(s.name); setRenameError(null); setNotice(null)
  }

  // The section that already holds the typed name in the same class, if any.
  const clash = renaming
    ? sections.find((s) => s.class_id === renaming.class_id && s.id !== renaming.id
        && s.name.toUpperCase() === newName.trim().toUpperCase() && newName.trim() !== '')
    : undefined

  async function saveRename(e: React.FormEvent) {
    e.preventDefault()
    if (!renaming || saving) return
    const target = newName.trim().toUpperCase()
    if (!target) { setRenameError('Type the new section name.'); return }
    if (!/^[A-Z0-9]{1,3}$/.test(target)) { setRenameError('Use 1–3 letters or numbers, e.g. A, B or C.'); return }
    if (target === renaming.name.toUpperCase()) { setRenameError('That is already this section’s name.'); return }

    setSaving(true); setRenameError(null)
    try {
      if (!clash) {
        await updateRow('sections', renaming.id, { name: target })
        setNotice(`${className(renaming.class_id)} Section ${renaming.name} is now Section ${target}. Students, rolls and marks are unchanged.`)
      } else {
        // Swap the two names. Students stay with their own section row —
        // only the letters change. Three updates via a temporary name so
        // the unique (class_id, name) rule is never broken.
        const temp = `__SWAP_${renaming.id.slice(0, 8)}`
        const ok = confirm(
          `Swap section names in ${className(renaming.class_id)}?\n\n` +
          `Section ${renaming.name} (${countFor(renaming.id)} students) becomes Section ${target}.\n` +
          `Section ${clash.name} (${countFor(clash.id)} students) becomes Section ${renaming.name}.\n\n` +
          `Students, rolls and marks stay with their group — only the letters change.`,
        )
        if (!ok) { setSaving(false); return }
        let step = 0
        try {
          await updateRow('sections', renaming.id, { name: temp }); step = 1
          await updateRow('sections', clash.id, { name: renaming.name }); step = 2
          await updateRow('sections', renaming.id, { name: target }); step = 3
        } catch (swapErr) {
          // Best-effort rollback so no section is left with the temp name.
          try {
            if (step >= 2) await updateRow('sections', clash.id, { name: clash.name })
            if (step >= 1) await updateRow('sections', renaming.id, { name: renaming.name })
          } catch { /* reload below shows the real state */ }
          throw swapErr
        }
        setNotice(`${className(renaming.class_id)} sections swapped: ${renaming.name} ↔ ${target}. Students, rolls and marks stayed with their group.`)
      }
      setRenaming(null)
      await load()
    } catch (err) {
      setRenameError(errText(err, 'Rename failed. Nothing was changed — check the list and try again.'))
      await load()
    } finally { setSaving(false) }
  }

  async function removeSection(s: SectionRow) {
    const n = countFor(s.id)
    if (n > 0) { setError(`Section ${s.name} in ${className(s.class_id)} still has ${n} student${n === 1 ? '' : 's'} enrolled. Move or remove those enrolments first, then delete the section.`); return }
    if (!confirm(`Delete Section ${s.name} from ${className(s.class_id)}?`)) return
    try { await deleteRow('sections', s.id); setError(null); await load() }
    catch (err) { setError(errText(err, 'Could not delete this section.')) }
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-navy-700">Classes &amp; Sections</h1>
      {notice && <p className="rounded-lg bg-green-50 px-4 py-3 text-sm text-green-800">{notice}</p>}
      {error && <p className="rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">{error}</p>}
      <Card><CardHeader title="Classes & Sections" sub="Classes 6–10 are seeded by the migration. Add sections (A, B, …) per class here. Rename changes only the letter — students stay with their group." action={<Btn onClick={openAddSection} className="w-full justify-center sm:w-auto">+ Add Section</Btn>} />
        {loading ? <Loading /> : classes.length === 0 ? <Empty text="No classes yet — run supabase/seed.sql." /> : (
          <div className="space-y-3 p-5">{sortedClasses.map((c) => (
            <div key={c.id} className="flex items-center justify-between rounded-lg bg-gray-50 px-4 py-3">
              <span className="font-medium">{c.name}</span>
              <span className="text-sm text-gray-500">Sections: {sections.filter((s) => s.class_id === c.id).sort((a, b) => a.name.localeCompare(b.name)).map((s) => s.name).join(', ') || '—'}</span>
            </div>))}</div>)}
      </Card>
      <Card><CardHeader title="Sections" sub="Rename a section here. If the new name already exists in the same class, saving swaps the two names." />
        <div className="p-5 space-y-2">{sortedSections.map((s) => (
          <div key={s.id} className="flex items-center justify-between gap-3 text-sm border-b pb-2">
            <span>{className(s.class_id)} — Section {s.name} <span className="text-gray-400">· {countFor(s.id)} student{countFor(s.id) === 1 ? '' : 's'}</span></span>
            <span className="flex shrink-0 gap-3">
              <button className="text-navy-700 hover:underline" onClick={() => openRename(s)}>Rename</button>
              <button className="text-red-600 hover:underline" onClick={() => removeSection(s)}>Delete</button>
            </span>
          </div>))}</div>
      </Card>

      <Drawer title="Add Section" sub="Add a section (A, B, …) to one of Classes 6–10." open={drawerOpen} onClose={() => setDrawerOpen(false)} dirty={!!(classId || sectionName)}>
        <form onSubmit={addSection} className="space-y-4">
          <div><label className="mb-1 block text-sm font-medium text-gray-700">Class</label>
            <Select value={classId} onChange={(e) => setClassId(e.target.value)} className="w-full">
              <option value="">Class…</option>{sortedClasses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </Select></div>
          <div><label className="mb-1 block text-sm font-medium text-gray-700">Section name</label>
            <Input placeholder="e.g. B" value={sectionName} onChange={(e) => setSectionName(e.target.value)} /></div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <div className="flex gap-2 pt-2">
            <Btn type="submit" className="flex-1 justify-center">Add Section</Btn>
            <BtnGhost type="button" onClick={() => setDrawerOpen(false)}>Cancel</BtnGhost>
          </div>
        </form>
      </Drawer>

      <Drawer
        title={renaming ? `Rename Section ${renaming.name}` : 'Rename Section'}
        sub={renaming ? `${className(renaming.class_id)} · ${countFor(renaming.id)} student${countFor(renaming.id) === 1 ? '' : 's'} in this section. Students, rolls and marks stay with this group.` : ''}
        open={!!renaming}
        onClose={() => { if (!saving) setRenaming(null) }}
        dirty={!!renaming && newName !== renaming.name}
      >
        {renaming && (
          <form onSubmit={saveRename} className="space-y-4">
            <div><label className="mb-1 block text-sm font-medium text-gray-700">New section name</label>
              <Input placeholder="e.g. B" value={newName} onChange={(e) => setNewName(e.target.value.toUpperCase())} autoFocus /></div>
            {clash && (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
                Section {clash.name} already exists in {className(renaming.class_id)} with {countFor(clash.id)} student{countFor(clash.id) === 1 ? '' : 's'}.
                Saving will <strong>swap</strong> the names: this group becomes Section {newName.trim().toUpperCase()},
                and the current Section {clash.name} group becomes Section {renaming.name}. Nobody moves group.
              </p>
            )}
            <p className="text-sm text-gray-500">To move one student to another section instead, use Students → Enrolment → Edit.</p>
            {renameError && <p className="text-sm text-red-600">{renameError}</p>}
            <div className="flex gap-2 pt-2">
              <Btn type="submit" disabled={saving} className="flex-1 justify-center">{saving ? 'Saving…' : clash ? 'Swap Names' : 'Rename Section'}</Btn>
              <BtnGhost type="button" disabled={saving} onClick={() => setRenaming(null)}>Cancel</BtnGhost>
            </div>
          </form>
        )}
      </Drawer>
    </div>
  )
}
