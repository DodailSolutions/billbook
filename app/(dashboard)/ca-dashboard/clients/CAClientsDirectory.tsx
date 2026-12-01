'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/Input'
import type { CAClientSummary } from '@/lib/gst-advanced-types'
import {
  createExternalClientAction,
  type ExternalClientWorkspace,
} from '@/lib/ca-external-actions'
import type { ExternalSourcePlatform } from '@/lib/ca-external-parsers'
import {
  Search,
  Plus,
  Building2,
  Shield,
  Brain,
  FolderOpen,
  FileSpreadsheet,
  ArrowRight,
  TrendingUp,
} from 'lucide-react'

const PLATFORMS: ExternalSourcePlatform[] = [
  'TallyPrime',
  'Zoho Books',
  'Busy Accounting',
  'Marg ERP',
  'QuickBooks / Xero',
  'Excel / CSV',
]

export function CAClientsDirectory({
  billbookyClients,
  initialExternalClients,
}: {
  billbookyClients: CAClientSummary[]
  initialExternalClients: ExternalClientWorkspace[]
}) {
  const router = useRouter()
  const [externalClients, setExternalClients] = useState(initialExternalClients)
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<'all' | 'billbooky' | 'external' | 'attention'>('all')
  const [showAddExternal, setShowAddExternal] = useState(false)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [form, setForm] = useState({
    business_name: '',
    gstin: '',
    source_platform: 'TallyPrime' as ExternalSourcePlatform,
    financial_year: '2026-27',
    contact_email: '',
    notes: '',
  })

  const q = search.trim().toLowerCase()

  const filteredBillbooky = billbookyClients.filter((c) => {
    if (filter === 'external') return false
    if (filter === 'attention' && c.open_alerts === 0 && c.pending_gstr1 + c.pending_gstr3b === 0) {
      return false
    }
    if (!q) return true
    return c.client_email.toLowerCase().includes(q)
  })

  const filteredExternal = externalClients.filter((c) => {
    if (filter === 'billbooky' || filter === 'attention') return false
    if (!q) return true
    return (
      c.business_name.toLowerCase().includes(q) ||
      (c.gstin || '').toLowerCase().includes(q) ||
      c.source_platform.toLowerCase().includes(q)
    )
  })

  const handleCreateExternal = async (e: React.FormEvent) => {
    e.preventDefault()
    setCreating(true)
    setError(null)
    const res = await createExternalClientAction(form)
    setCreating(false)
    if (!res.success || !res.workspace) {
      setError(res.error || 'Failed to create external client')
      return
    }
    setExternalClients((prev) => [res.workspace!, ...prev])
    setShowAddExternal(false)
    router.push(`/ca-dashboard/external/${res.workspace.id}`)
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="h-4 w-4 text-gray-400 absolute left-3 top-3" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by email, business name, GSTIN, or software..."
            className="pl-9"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" variant={filter === 'all' ? 'default' : 'outline'} onClick={() => setFilter('all')}>
            All ({billbookyClients.length + externalClients.length})
          </Button>
          <Button size="sm" variant={filter === 'billbooky' ? 'default' : 'outline'} onClick={() => setFilter('billbooky')}>
            BillBooky ({billbookyClients.length})
          </Button>
          <Button size="sm" variant={filter === 'external' ? 'default' : 'outline'} onClick={() => setFilter('external')}>
            External ({externalClients.length})
          </Button>
          <Button size="sm" variant={filter === 'attention' ? 'default' : 'outline'} onClick={() => setFilter('attention')}>
            Needs Action
          </Button>
          <Button
            size="sm"
            onClick={() => setShowAddExternal((s) => !s)}
            className="bg-blue-600 hover:bg-blue-700 text-white"
          >
            <Plus className="h-4 w-4 mr-1" /> Add External Client
          </Button>
        </div>
      </div>

      {showAddExternal && (
        <Card className="border-blue-200 bg-blue-50/40">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg">
              <FileSpreadsheet className="h-5 w-5 text-blue-600" />
              Onboard Non-BillBooky Client Workspace
            </CardTitle>
            <CardDescription>
              Bring clients from TallyPrime, Zoho Books, Busy, or Excel into your CA audit & filing workbench without forcing them to switch software.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateExternal} className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {error && (
                <div className="md:col-span-3 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-sm text-red-700">
                  {error}
                </div>
              )}
              <div>
                <label className="block text-xs font-medium mb-1">Business Name</label>
                <Input
                  value={form.business_name}
                  onChange={(e) => setForm({ ...form, business_name: e.target.value })}
                  placeholder="e.g. Meera Textiles Pvt Ltd"
                  required
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Client GSTIN (optional)</label>
                <Input
                  value={form.gstin}
                  onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
                  placeholder="27AABCM1234F1Z2"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Source Software</label>
                <select
                  value={form.source_platform}
                  onChange={(e) =>
                    setForm({ ...form, source_platform: e.target.value as ExternalSourcePlatform })
                  }
                  className="w-full h-10 rounded-md border border-gray-300 bg-white px-3 text-sm"
                >
                  {PLATFORMS.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Financial Year</label>
                <Input
                  value={form.financial_year}
                  onChange={(e) => setForm({ ...form, financial_year: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">Client Email (optional)</label>
                <Input
                  type="email"
                  value={form.contact_email}
                  onChange={(e) => setForm({ ...form, contact_email: e.target.value })}
                  placeholder="accounts@client.com"
                />
              </div>
              <div className="flex items-end gap-2">
                <Button type="submit" disabled={creating} className="bg-blue-600 hover:bg-blue-700 text-white">
                  {creating ? 'Creating...' : 'Create & Import Data'}
                </Button>
                <Button type="button" variant="ghost" onClick={() => setShowAddExternal(false)}>
                  Cancel
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* BillBooky Connected Clients */}
      {filteredBillbooky.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white flex items-center gap-2">
            <Building2 className="h-5 w-5 text-blue-600" />
            BillBooky Connected Clients ({filteredBillbooky.length})
          </h2>
          {filteredBillbooky.map((client) => (
            <Card key={client.client_user_id}>
              <CardContent className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold text-lg">{client.client_email}</h3>
                    <Badge>{client.access_status.toUpperCase()}</Badge>
                    <Badge variant="outline">{client.access_level.replace(/_/g, ' ').toUpperCase()}</Badge>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 text-sm text-gray-600">
                    <span className="flex items-center gap-1">
                      <TrendingUp className="h-3.5 w-3.5" />
                      Health: {client.health_score ?? 'N/A'} {client.health_grade ? `(${client.health_grade})` : ''}
                    </span>
                    <span className="text-orange-600 font-medium">
                      Pending Returns: {client.pending_gstr1 + client.pending_gstr3b}
                    </span>
                    <span className="text-red-600 font-medium">
                      Open Alerts: {client.open_alerts}
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Link href={`/ca-dashboard/clients/${client.client_user_id}`}>
                    <Button size="sm">Overview</Button>
                  </Link>
                  <Link href={`/ca-dashboard/clients/${client.client_user_id}/gst`}>
                    <Button size="sm" variant="outline">
                      <Shield className="h-4 w-4 mr-1" /> GST Filing
                    </Button>
                  </Link>
                  <Link href={`/ca-dashboard/clients/${client.client_user_id}/ai-audit`}>
                    <Button size="sm" variant="outline">
                      <Brain className="h-4 w-4 mr-1" /> AI Audit
                    </Button>
                  </Link>
                  <Link href={`/ca-dashboard/clients/${client.client_user_id}/documents`}>
                    <Button size="sm" variant="outline">
                      <FolderOpen className="h-4 w-4 mr-1" /> Documents
                    </Button>
                  </Link>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* External Non-BillBooky Clients */}
      {filteredExternal.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-emerald-600" />
            External / Non-BillBooky Workspaces ({filteredExternal.length})
          </h2>
          {filteredExternal.map((ext) => (
            <Card key={ext.id}>
              <CardContent className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-semibold text-lg">{ext.business_name}</h3>
                    <Badge className="bg-emerald-100 text-emerald-800">{ext.source_platform}</Badge>
                    {ext.gstin && <Badge variant="outline">{ext.gstin}</Badge>}
                  </div>
                  <p className="text-xs text-gray-500">
                    FY {ext.financial_year} • {ext.entries_count} imported entries
                    {ext.last_imported_at
                      ? ` • Last import ${new Date(ext.last_imported_at).toLocaleDateString()}`
                      : ' • Ready for XML/CSV/JSON ingestion'}
                  </p>
                </div>
                <Link href={`/ca-dashboard/external/${ext.id}`}>
                  <Button size="sm">
                    Open Ingestion & Audit <ArrowRight className="h-4 w-4 ml-1" />
                  </Button>
                </Link>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {filteredBillbooky.length === 0 && filteredExternal.length === 0 && (
        <Card className="p-10 text-center text-gray-500">
          No matching clients found. Add an external client or invite a BillBooky business to grant CA access.
        </Card>
      )}
    </div>
  )
}
