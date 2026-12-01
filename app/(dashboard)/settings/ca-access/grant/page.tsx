'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { grantCAAccessByEmailAction } from '@/lib/ca-portal-actions'
import { ArrowLeft, Shield, UserPlus } from 'lucide-react'

const MODULES = [
  { id: 'invoices', label: 'Invoices & Sales Register' },
  { id: 'reports', label: 'Financial Reports & Ledgers' },
  { id: 'gst_filing', label: 'GSTR-1 & GSTR-3B Filing' },
  { id: 'payments', label: 'Payment Records' },
  { id: 'customers', label: 'Customer GSTINs' },
]

export default function GrantCAAccessPage() {
  const router = useRouter()
  const [caEmail, setCaEmail] = useState('')
  const [accessLevel, setAccessLevel] = useState<'view_only' | 'edit' | 'full'>('full')
  const [selectedModules, setSelectedModules] = useState<string[]>([
    'invoices',
    'reports',
    'gst_filing',
  ])
  const [validFrom, setValidFrom] = useState(new Date().toISOString().slice(0, 10))
  const [validUntil, setValidUntil] = useState('')
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const toggleModule = (modId: string) => {
    setSelectedModules((prev) =>
      prev.includes(modId) ? prev.filter((m) => m !== modId) : [...prev, modId]
    )
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setSaving(true)
    setError(null)
    const res = await grantCAAccessByEmailAction({
      ca_email: caEmail,
      access_level: accessLevel,
      allowed_modules: selectedModules,
      valid_from: validFrom,
      valid_until: validUntil || undefined,
      client_notes: notes,
    })
    setSaving(false)
    if (!res.success) {
      setError(res.error || 'Failed to grant access')
      return
    }
    router.push('/settings/ca-access')
  }

  return (
    <div className="p-6 max-w-2xl mx-auto space-y-6">
      <Link href="/settings/ca-access">
        <Button variant="ghost" size="sm">
          <ArrowLeft className="h-4 w-4 mr-2" />
          Back to CA Collaboration
        </Button>
      </Link>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Shield className="h-6 w-6 text-blue-600" />
            Grant Chartered Accountant Access
          </CardTitle>
          <CardDescription>
            Invite a verified CA on BillBooky by email and scope their permissions.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
                {error}
              </div>
            )}
            <div>
              <label className="block text-sm font-medium mb-1">CA Email Address</label>
              <Input
                type="email"
                value={caEmail}
                onChange={(e) => setCaEmail(e.target.value)}
                placeholder="ca@firm.com"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Access Level</label>
              <select
                value={accessLevel}
                onChange={(e) => setAccessLevel(e.target.value as 'view_only' | 'edit' | 'full')}
                className="w-full h-10 rounded-md border border-gray-300 bg-white px-3 text-sm"
              >
                <option value="view_only">View Only (Read-only Audit)</option>
                <option value="edit">Edit (Prepare Returns & Ledgers)</option>
                <option value="full">Full Collaboration (File Returns & Manage)</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-2">Allowed Modules</label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {MODULES.map((m) => (
                  <label key={m.id} className="flex items-center gap-2 p-2.5 rounded-lg border border-gray-200 text-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={selectedModules.includes(m.id)}
                      onChange={() => toggleModule(m.id)}
                    />
                    <span>{m.label}</span>
                  </label>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium mb-1">Valid From</label>
                <Input type="date" value={validFrom} onChange={(e) => setValidFrom(e.target.value)} required />
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">Valid Until (optional)</label>
                <Input type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
              </div>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Notes for CA</label>
              <textarea
                rows={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="e.g. Monthly GSTR-1/3B filing and FY26-27 tax audit"
                className="w-full rounded-md border border-gray-300 p-2.5 text-sm"
              />
            </div>
            <Button type="submit" disabled={saving} className="w-full bg-blue-600 hover:bg-blue-700 text-white">
              <UserPlus className="h-4 w-4 mr-2" />
              {saving ? 'Sending Invitation...' : 'Send CA Invitation'}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  )
}
