import { useEffect, useState } from 'react'
import { fetchTable } from '../lib/api'
import { Card, CardHeader, Empty, Loading } from '../components/ui'

export default function AuditLogs() {
  const [logs, setLogs] = useState<{ id: string; action: string; table_name: string | null; details: unknown; created_at: string; user_id: string | null }[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    fetchTable<{ id: string; action: string; table_name: string | null; details: unknown; created_at: string; user_id: string | null }>('audit_logs', (q) => q.order('created_at', { ascending: false }).limit(200))
      .then(setLogs).catch((e) => setError(e instanceof Error ? e.message : 'Load failed')).finally(() => setLoading(false))
  }, [])
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-navy-700">Audit Logs</h1>
      <Card>
        <CardHeader title="All recorded changes & approvals" sub="Result publishing, unlocks and other audited actions are written server-side by the database functions." />
        {loading ? <Loading /> : error ? <p className="p-5 text-sm text-red-600">{error}</p> : logs.length === 0 ? <Empty text="No audit entries yet." /> : (
          <div className="overflow-x-auto"><table className="w-full text-sm">
            <thead><tr className="border-b bg-gray-50 text-left text-gray-500"><th className="px-5 py-3">When</th><th className="px-5 py-3">Action</th><th className="px-5 py-3">Table</th><th className="px-5 py-3">Details</th><th className="px-5 py-3">User</th></tr></thead>
            <tbody>{logs.map((l) => (
              <tr key={l.id} className="border-b hover:bg-gray-50">
                <td className="px-5 py-3 whitespace-nowrap">{new Date(l.created_at).toLocaleString()}</td>
                <td className="px-5 py-3 font-medium">{l.action}</td>
                <td className="px-5 py-3">{l.table_name ?? '—'}</td>
                <td className="px-5 py-3 text-xs">{JSON.stringify(l.details ?? {})}</td>
                <td className="px-5 py-3 text-xs">{l.user_id?.slice(0, 8) ?? '—'}</td>
              </tr>))}</tbody>
          </table></div>)}
      </Card>
    </div>
  )
}
