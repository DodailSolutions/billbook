'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/Input'
import {
  caSubmitProposalAction,
  caAcceptClientInvitationAction,
  type CALeadsWorkspaceData,
} from '@/lib/ca-portal-actions'
import type { FeeStructure } from '@/lib/hire-ca-types'
import {
  Inbox,
  Send,
  Briefcase,
  UserCheck,
  MapPin,
  IndianRupee,
  CheckCircle2,
  ArrowRight,
  Clock,
} from 'lucide-react'

export function CALeadsClientView({ initialData }: { initialData: CALeadsWorkspaceData }) {
  const [data, setData] = useState(initialData)
  const [tab, setTab] = useState<'leads' | 'proposals' | 'engagements' | 'invitations'>('leads')
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null)
  const [coverLetter, setCoverLetter] = useState('')
  const [proposedFee, setProposedFee] = useState('15000')
  const [feeStructure, setFeeStructure] = useState<FeeStructure>('monthly')
  const [duration, setDuration] = useState('6 months')
  const [submitting, setSubmitting] = useState(false)
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  const handleSubmitProposal = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedLeadId) return
    if (!coverLetter.trim()) {
      setFeedback({ type: 'err', text: 'Please enter a short proposal cover letter.' })
      return
    }
    setSubmitting(true)
    setFeedback(null)
    const res = await caSubmitProposalAction({
      hire_request_id: selectedLeadId,
      cover_letter: coverLetter,
      proposed_fee: Number(proposedFee || 0),
      fee_structure: feeStructure,
      estimated_duration: duration,
    })
    setSubmitting(false)

    if (!res.success) {
      setFeedback({ type: 'err', text: res.error || 'Failed to submit proposal' })
      return
    }

    const matchedLead = data.openLeads.find((l) => l.id === selectedLeadId)
    setData((prev) => ({
      ...prev,
      openLeads: prev.openLeads.map((l) =>
        l.id === selectedLeadId ? { ...l, already_proposed: true } : l
      ),
      myProposals: [
        {
          ...(res.data as CALeadsWorkspaceData['myProposals'][number]),
          hire_request: matchedLead || null,
        },
        ...prev.myProposals,
      ],
    }))
    setSelectedLeadId(null)
    setCoverLetter('')
    setFeedback({ type: 'ok', text: 'Proposal sent to the client! They can review and hire you from their portal.' })
  }

  const handleAcceptInvite = async (accessId: string) => {
    setSubmitting(true)
    setFeedback(null)
    const res = await caAcceptClientInvitationAction(accessId)
    setSubmitting(false)
    if (!res.success) {
      setFeedback({ type: 'err', text: res.error || 'Failed to accept invitation' })
      return
    }
    setData((prev) => ({
      ...prev,
      pendingInvitations: prev.pendingInvitations.filter((i) => i.id !== accessId),
    }))
    setFeedback({ type: 'ok', text: 'Client invitation accepted! The client is now active on your CA Dashboard.' })
  }

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`rounded-lg border px-4 py-3 text-sm ${
            feedback.type === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-gray-600">Open Marketplace Leads</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{data.openLeads.length}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-gray-600">Submitted Proposals</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-blue-600">{data.myProposals.length}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-gray-600">Active Work Assignments</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-emerald-600">{data.myEngagements.length}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-gray-600">Pending Invitations</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-orange-600">{data.pendingInvitations.length}</div>
          </CardContent>
        </Card>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-gray-200 pb-3">
        <Button variant={tab === 'leads' ? 'default' : 'outline'} size="sm" onClick={() => setTab('leads')}>
          <Inbox className="h-4 w-4 mr-1" /> Open Leads ({data.openLeads.length})
        </Button>
        <Button variant={tab === 'proposals' ? 'default' : 'outline'} size="sm" onClick={() => setTab('proposals')}>
          <Send className="h-4 w-4 mr-1" /> My Proposals ({data.myProposals.length})
        </Button>
        <Button variant={tab === 'engagements' ? 'default' : 'outline'} size="sm" onClick={() => setTab('engagements')}>
          <Briefcase className="h-4 w-4 mr-1" /> Work Assignments ({data.myEngagements.length})
        </Button>
        <Button variant={tab === 'invitations' ? 'default' : 'outline'} size="sm" onClick={() => setTab('invitations')}>
          <UserCheck className="h-4 w-4 mr-1" /> Client Invitations ({data.pendingInvitations.length})
        </Button>
      </div>

      {/* Open Leads */}
      {tab === 'leads' && (
        <div className="space-y-4">
          {data.openLeads.length === 0 ? (
            <Card className="p-8 text-center text-gray-500">No open hire requests right now.</Card>
          ) : (
            data.openLeads.map((lead) => (
              <Card key={lead.id}>
                <CardHeader>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <CardTitle className="text-lg">
                        {lead.business_name || 'Business Inquiry'} — {lead.request_type.replace(/_/g, ' ')}
                      </CardTitle>
                      <CardDescription className="mt-1">
                        {lead.business_type || 'SME'} • Posted {new Date(lead.created_at).toLocaleDateString()}
                      </CardDescription>
                    </div>
                    <Badge>{lead.status.toUpperCase()}</Badge>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <p className="text-sm text-gray-700 dark:text-gray-300">{lead.description}</p>
                  <div className="flex flex-wrap gap-2">
                    {lead.service_needed.map((srv) => (
                      <Badge key={srv} variant="secondary">{srv}</Badge>
                    ))}
                  </div>
                  <div className="flex flex-wrap items-center gap-4 text-xs text-gray-600">
                    {(lead.budget_min || lead.budget_max) && (
                      <span className="flex items-center gap-1">
                        <IndianRupee className="h-3.5 w-3.5" />
                        Budget: ₹{(lead.budget_min || 0).toLocaleString('en-IN')} – ₹{(lead.budget_max || 0).toLocaleString('en-IN')}
                      </span>
                    )}
                    {(lead.preferred_city || lead.preferred_state) && (
                      <span className="flex items-center gap-1">
                        <MapPin className="h-3.5 w-3.5" />
                        {[lead.preferred_city, lead.preferred_state].filter(Boolean).join(', ')}
                      </span>
                    )}
                    {lead.remote_ok && <Badge variant="outline">Remote OK</Badge>}
                  </div>

                  {lead.already_proposed ? (
                    <div className="inline-flex items-center gap-2 text-sm text-emerald-700 font-medium">
                      <CheckCircle2 className="h-4 w-4" /> Proposal already submitted
                    </div>
                  ) : selectedLeadId === lead.id ? (
                    <form onSubmit={handleSubmitProposal} className="mt-3 p-4 rounded-lg border border-blue-200 bg-blue-50/50 space-y-3">
                      <h4 className="font-semibold text-sm">Submit Proposal to {lead.business_name || 'Client'}</h4>
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xs font-medium mb-1">Proposed Fee (₹)</label>
                          <Input type="number" value={proposedFee} onChange={(e) => setProposedFee(e.target.value)} required />
                        </div>
                        <div>
                          <label className="block text-xs font-medium mb-1">Fee Structure</label>
                          <select
                            value={feeStructure}
                            onChange={(e) => setFeeStructure(e.target.value as FeeStructure)}
                            className="w-full h-10 rounded-md border border-gray-300 bg-white px-3 text-sm"
                          >
                            <option value="monthly">Monthly</option>
                            <option value="one_time">One-Time</option>
                            <option value="project_based">Project-Based</option>
                            <option value="hourly">Hourly</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-medium mb-1">Estimated Duration</label>
                          <Input value={duration} onChange={(e) => setDuration(e.target.value)} />
                        </div>
                      </div>
                      <div>
                        <label className="block text-xs font-medium mb-1">Cover Letter / Execution Plan</label>
                        <textarea
                          rows={3}
                          value={coverLetter}
                          onChange={(e) => setCoverLetter(e.target.value)}
                          placeholder="Outline your GST/Audit plan, timelines, and onboarding steps..."
                          className="w-full rounded-md border border-gray-300 bg-white p-2.5 text-sm"
                          required
                        />
                      </div>
                      <div className="flex gap-2">
                        <Button type="submit" disabled={submitting} className="bg-blue-600 hover:bg-blue-700 text-white">
                          {submitting ? 'Sending...' : 'Send Proposal'}
                        </Button>
                        <Button type="button" variant="ghost" onClick={() => setSelectedLeadId(null)}>
                          Cancel
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <Button onClick={() => setSelectedLeadId(lead.id)} size="sm">
                      <Send className="h-4 w-4 mr-2" /> Submit Proposal
                    </Button>
                  )}
                </CardContent>
              </Card>
            ))
          )}
        </div>
      )}

      {/* My Proposals */}
      {tab === 'proposals' && (
        <div className="space-y-4">
          {data.myProposals.length === 0 ? (
            <Card className="p-8 text-center text-gray-500">No proposals submitted yet.</Card>
          ) : (
            data.myProposals.map((p) => (
              <Card key={p.id}>
                <CardContent className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold">
                        {p.hire_request?.business_name || 'Client Proposal'}
                      </span>
                      <Badge variant={p.status === 'accepted' ? 'default' : 'secondary'}>
                        {p.status.toUpperCase()}
                      </Badge>
                    </div>
                    <p className="text-sm text-gray-600">{p.cover_letter}</p>
                    <p className="text-xs text-gray-500">
                      Proposed ₹{Number(p.proposed_fee).toLocaleString('en-IN')} ({p.fee_structure.replace(/_/g, ' ')}) •{' '}
                      {new Date(p.created_at).toLocaleDateString()}
                    </p>
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      )}

      {/* Active Work Assignments */}
      {tab === 'engagements' && (
        <div className="space-y-4">
          {data.myEngagements.length === 0 ? (
            <Card className="p-8 text-center text-gray-500">No active client work assignments yet.</Card>
          ) : (
            data.myEngagements.map((eng) => (
              <Card key={eng.id}>
                <CardContent className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2">
                      <h3 className="font-semibold text-lg">{eng.client_name}</h3>
                      <Badge className="bg-emerald-100 text-emerald-800">{eng.status.toUpperCase()}</Badge>
                    </div>
                    <p className="text-sm text-gray-600">
                      {eng.engagement_type.replace(/_/g, ' ')} • ₹{Number(eng.agreed_fee).toLocaleString('en-IN')} / {eng.fee_frequency}
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {eng.services_included.map((s) => (
                        <Badge key={s} variant="outline" className="text-xs">{s}</Badge>
                      ))}
                    </div>
                    {eng.contract_terms && <p className="text-xs text-gray-500">{eng.contract_terms}</p>}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Link href={`/ca-dashboard/clients/${eng.user_id}`}>
                      <Button size="sm">
                        Open Workspace <ArrowRight className="h-4 w-4 ml-1" />
                      </Button>
                    </Link>
                    <Link href={`/ca-dashboard/clients/${eng.user_id}/documents`}>
                      <Button size="sm" variant="outline">Document Vault</Button>
                    </Link>
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      )}

      {/* Pending Client Invitations */}
      {tab === 'invitations' && (
        <div className="space-y-4">
          {data.pendingInvitations.length === 0 ? (
            <Card className="p-8 text-center text-gray-500">No pending client invitations.</Card>
          ) : (
            data.pendingInvitations.map((inv) => (
              <Card key={inv.id}>
                <CardContent className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <Clock className="h-4 w-4 text-orange-600" />
                      <h3 className="font-semibold">{inv.client_name}</h3>
                      <Badge variant="secondary">{inv.access_level.replace(/_/g, ' ').toUpperCase()}</Badge>
                    </div>
                    <p className="text-xs text-gray-500">
                      {inv.client_email} • Modules: {(inv.allowed_modules || []).join(', ')}
                    </p>
                    {inv.client_notes && <p className="text-xs text-gray-600">{inv.client_notes}</p>}
                  </div>
                  <Button size="sm" disabled={submitting} onClick={() => handleAcceptInvite(inv.id)}>
                    Accept & Activate Workspace
                  </Button>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      )}
    </div>
  )
}
