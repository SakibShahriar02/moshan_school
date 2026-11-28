import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { School } from 'lucide-react'
import { useAuth } from '../contexts/AuthContext'
import { useSchoolName } from '../lib/useSchoolName'
import { Card, Btn, Input } from '../components/ui'

export default function Login() {
  const { signIn } = useAuth()
  const schoolName = useSchoolName()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault(); setError(null); setBusy(true)
    const { error } = await signIn(email, password)
    setBusy(false)
    if (error) setError(error.message)
    else navigate('/')
  }
  return (
    <div className="min-h-screen flex items-center justify-center bg-navy-700 px-4">
      <Card className="w-full max-w-md p-8">
        <div className="text-center mb-6">
          <School className="h-10 w-10 text-emerald-600 mx-auto" />
          <h1 className="mt-2 text-xl font-bold text-navy-700">{schoolName}</h1>
          <p className="text-sm text-gray-500">Result Management System — Staff Sign In</p>
        </div>
        <form onSubmit={submit} className="space-y-4">
          <div><label className="text-sm font-medium">Email</label><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@mosanhigh.edu" /></div>
          <div><label className="text-sm font-medium">Password</label><Input type="password" required value={password} onChange={(e) => setPassword(e.target.value)} /></div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <Btn type="submit" disabled={busy} className="w-full justify-center">{busy ? 'Signing in…' : 'Sign in'}</Btn>
        </form>
        <p className="mt-4 text-xs text-gray-500 text-center">No public registration. Accounts are provisioned by an administrator — see README.md “First admin”.</p>
      </Card>
    </div>
  )
}
