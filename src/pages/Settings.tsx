import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { Card, CardHeader, Btn, BtnGhost, Input, Loading } from '../components/ui'
import { useUnsavedGuard } from '../lib/unsaved'
import { useAuth } from '../contexts/AuthContext'
import { buildBackup } from '../lib/backup'

export default function Settings() {
  const [id, setId] = useState<string | null>(null)
  const [name, setName] = useState('Mosan High School')
  const [nameBn, setNameBn] = useState('মোসান উচ্চ বিদ্যালয়')
  const [address, setAddress] = useState('')
  const [phone, setPhone] = useState('')
  const [email, setEmail] = useState('')
  const [eiin, setEiin] = useState('')
  const [establishedYear, setEstablishedYear] = useState('')
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  // Last-saved values, so leaving with unsaved edits warns first.
  const [savedValues, setSavedValues] = useState<Record<string, string> | null>(null)
  const currentValues = { name, nameBn, address, phone, email, eiin, establishedYear }
  const dirty = savedValues !== null && Object.entries(currentValues).some(([k, v]) => savedValues[k] !== v)
  useUnsavedGuard('settings', dirty)
  const { role } = useAuth()
  const [backingUp, setBackingUp] = useState(false)
  const [backupMsg, setBackupMsg] = useState<string | null>(null)
  const [backupError, setBackupError] = useState<string | null>(null)

  async function downloadBackup() {
    setBackingUp(true); setBackupMsg(null); setBackupError(null)
    try {
      const { blob, filename, totalRows } = await buildBackup((m) => setBackupMsg(m))
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url; a.download = filename
      document.body.appendChild(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 5000)
      setBackupMsg(`Backup downloaded: ${filename} (${totalRows} rows across all tables, ${(blob.size / 1024).toFixed(0)} KB). Keep it somewhere private — it contains student and teacher details.`)
    } catch (err) {
      setBackupError(err instanceof Error ? err.message : 'Backup failed')
    } finally { setBackingUp(false) }
  }

  useEffect(() => {
    supabase.from('school_settings').select('*').limit(1).single().then(({ data }) => {
      if (data) {
        setId(data.id); setName(data.school_name); setNameBn(data.school_name_bn ?? ''); setAddress(data.address ?? ''); setPhone(data.phone ?? ''); setEmail(data.email ?? ''); setEiin(data.eiin ?? ''); setEstablishedYear(data.established_year ?? '')
        setSavedValues({ name: data.school_name, nameBn: data.school_name_bn ?? '', address: data.address ?? '', phone: data.phone ?? '', email: data.email ?? '', eiin: data.eiin ?? '', establishedYear: data.established_year ?? '' })
      }
      setLoading(false)
    })
  }, [])

  async function save(e: React.FormEvent) {
    e.preventDefault(); setError(null); setMessage(null)
    const payload = { school_name: name, school_name_bn: nameBn, address, phone, email, eiin, established_year: establishedYear }
    const { error: err } = id
      ? await supabase.from('school_settings').update(payload).eq('id', id)
      : await supabase.from('school_settings').insert(payload)
    if (err) setError(err.message)
    else { setSavedValues({ ...currentValues }); setMessage('Settings saved.') }
  }

  if (loading) return <Loading />
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-navy-700">School Settings</h1>
      <Card>
        <CardHeader title="School Profile" sub="Used on report cards, tabulation sheets and Excel exports." />
        <form onSubmit={save} className="grid gap-4 p-5 sm:grid-cols-2">
          <div><label className="text-sm font-medium">School name (English)</label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div><label className="text-sm font-medium">School name (Bangla)</label><Input value={nameBn} onChange={(e) => setNameBn(e.target.value)} /></div>
          <div><label className="text-sm font-medium">Address</label><Input value={address} onChange={(e) => setAddress(e.target.value)} /></div>
          <div><label className="text-sm font-medium">Phone</label><Input value={phone} onChange={(e) => setPhone(e.target.value)} /></div>
          <div><label className="text-sm font-medium">Email</label><Input value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          <div><label className="text-sm font-medium">EIIN</label><Input value={eiin} onChange={(e) => setEiin(e.target.value)} /></div>
          <div><label className="text-sm font-medium">Established year</label><Input value={establishedYear} onChange={(e) => setEstablishedYear(e.target.value)} /></div>
          <div className="sm:col-span-2 flex items-center gap-3"><Btn type="submit">Save Settings</Btn>{dirty && <span className="text-sm text-amber-600">Unsaved changes</span>}</div>
        </form>
        {message && <p className="px-5 pb-4 text-sm text-emerald-700">{message}</p>}
        {error && <p className="px-5 pb-4 text-sm text-red-600">{error}</p>}
      </Card>
      {role === 'admin' && (
        <Card>
          <CardHeader title="Backup" sub="One-click copy of the whole system to keep on your own computer: every table's data, a ready-to-run restore file, and the database structure (schema migrations), packed into a single .zip. Sign-in passwords cannot be included in a browser backup — accounts can be recreated from the backup (the README inside explains how). Keep the file private; it contains student and teacher details." />
          <div className="flex flex-wrap items-center gap-3 p-5">
            <Btn onClick={downloadBackup} disabled={backingUp}>{backingUp ? 'Preparing backup…' : 'Download backup (.zip)'}</Btn>
            <BtnGhost onClick={() => window.open('https://github.com/SakibShahriar02/moshan_school/archive/refs/heads/main.zip', '_blank')}>Download source code</BtnGhost>
            <span className="text-xs text-gray-500">Source code downloads the website code from GitHub. For a backup that also carries password hashes, use the pg_dump scripts.</span>
          </div>
          {backupMsg && <p className="px-5 pb-4 text-sm text-emerald-700">{backupMsg}</p>}
          {backupError && <p className="px-5 pb-4 text-sm text-red-600">{backupError}</p>}
        </Card>
      )}
      <Card><CardHeader title="Grading Policy" sub="Bangladesh standard scale, stored in grading_scales and enforced in src/lib/gpa.ts and in the database publish function." />
        <div className="p-5 text-sm space-y-1">
          <p>80–100: A+ (5.00) · 70–79: A (4.00) · 60–69: A- (3.50) · 50–59: B (3.00)</p>
          <p>40–49: C (2.00) · 33–39: D (1.00) · Below 33: F (0.00)</p>
          <p className="text-gray-500">Any required-subject fail → GPA 0. Optional (4th) subject bonus = max(GP − 2, 0), GPA capped at 5.00. Merit rank: passing students only, by total marks, ties share a rank.</p>
        </div>
      </Card>
    </div>
  )
}
