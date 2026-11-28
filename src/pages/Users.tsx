import { useEffect, useState } from 'react'
import { fetchTable } from '../lib/api'
import { supabase } from '../lib/supabase'
import { Card, CardHeader, Empty, Loading, Badge } from '../components/ui'

export default function Users() {
  const [users, setUsers] = useState<{ user_id: string; role: string; profiles?: { full_name: string; email: string } }[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    ;(async () => {
      try {
        const roles = await fetchTable<{ user_id: string; role: string }>('user_roles')
        const profs = await fetchTable<{ id: string; full_name: string; email: string }>('profiles')
        setUsers(roles.map((r) => ({ ...r, profiles: profs.find((p) => p.id === r.user_id) })))
      } catch (e) { setError(e instanceof Error ? e.message : 'Load failed') }
      finally { setLoading(false) }
    })()
  }, [])

  async function setRole(userId: string, role: string) {
    const { error: err } = await supabase.from('user_roles').update({ role }).eq('user_id', userId)
    if (err) setError(err.message)
    else setUsers((us) => us.map((u) => u.user_id === userId ? { ...u, role } : u))
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-navy-700">User Management</h1>
      <Card>
        <CardHeader title="Provisioning" sub="Public registration is disabled. To create a user: (1) create the user in Supabase Dashboard → Authentication → Add user, (2) insert their row into profiles, (3) insert their role into user_roles. See README.md “First admin” for the exact SQL." />
        <div className="px-5 pb-4 text-sm text-gray-600">Roles: <Badge tone="blue">admin</Badge> full access · <Badge tone="green">head_teacher</Badge> read + approve/publish · <Badge>teacher</Badge> assigned classes/subjects only.</div>
        {error && <p className="px-5 pb-4 text-sm text-red-600">{error}</p>}
      </Card>
      <Card>
        <CardHeader title={`Users (${users.length})`} />
        {loading ? <Loading /> : users.length === 0 ? <Empty text="No users provisioned yet." /> : (
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="border-b bg-gray-50 text-left text-gray-500"><th className="px-5 py-3">Name</th><th className="px-5 py-3">Email</th><th className="px-5 py-3">Role</th></tr></thead>
            <tbody>{users.map((u) => (
              <tr key={u.user_id} className="border-b hover:bg-gray-50">
                <td className="px-5 py-3">{u.profiles?.full_name ?? '—'}</td>
                <td className="px-5 py-3">{u.profiles?.email ?? u.user_id.slice(0, 8)}</td>
                <td className="px-5 py-3">
                  <select value={u.role} onChange={(e) => setRole(u.user_id, e.target.value)} className="rounded-lg border border-gray-300 px-2 py-1 text-sm bg-white">
                    <option value="admin">admin</option><option value="teacher">teacher</option><option value="head_teacher">head_teacher</option>
                  </select>
                </td>
              </tr>))}</tbody>
          </table></div>)}
      </Card>
    </div>
  )
}
