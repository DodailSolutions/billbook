'use server'

import { revalidatePath } from 'next/cache'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import type { CAHireRequest, CAProposal, CAEngagement, FeeStructure } from './hire-ca-types'
import type { ClientCAAccess, GSTR1Record, GSTR3BRecord, GSTMismatchAlert } from './gst-advanced-types'

async function getDataClient() {
  if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
    return createAdminClient()
  }
  return createClient()
}

export async function verifyCAAccessToClient(clientId: string): Promise<{
  authorized: boolean
  userId: string | null
  isOwner: boolean
  access: ClientCAAccess | null
}> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    return { authorized: false, userId: null, isOwner: false, access: null }
  }

  if (user.id === clientId) {
    return { authorized: true, userId: user.id, isOwner: true, access: null }
  }

  const dataClient = await getDataClient()
  const { data: access } = await dataClient
    .from('client_ca_access')
    .select('*')
    .eq('ca_user_id', user.id)
    .eq('client_user_id', clientId)
    .eq('status', 'active')
    .maybeSingle()

  if (!access) {
    return { authorized: false, userId: user.id, isOwner: false, access: null }
  }

  return { authorized: true, userId: user.id, isOwner: false, access: access as ClientCAAccess }
}

async function logCAAction(
  caUserId: string,
  clientUserId: string,
  activityType: string,
  entityType: string,
  entityId: string | undefined,
  description: string
) {
  const dataClient = await getDataClient()
  await dataClient.from('ca_activity_log').insert({
    ca_user_id: caUserId,
    client_user_id: clientUserId,
    activity_type: activityType,
    entity_type: entityType,
    entity_id: entityId,
    activity_description: description,
    ip_address: '0.0.0.0',
    performed_at: new Date().toISOString(),
  })
}

export interface CALeadsWorkspaceData {
  caProfessionalId: string | null
  openLeads: (CAHireRequest & { already_proposed: boolean })[]
  myProposals: Array<CAProposal & { hire_request?: CAHireRequest | null }>
  myEngagements: Array<CAEngagement & { client_name: string; client_email: string }>
  pendingInvitations: Array<ClientCAAccess & { client_name: string; client_email: string }>
}

export async function getCALeadsWorkspace(): Promise<CALeadsWorkspaceData> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    return {
      caProfessionalId: null,
      openLeads: [],
      myProposals: [],
      myEngagements: [],
      pendingInvitations: [],
    }
  }

  const dataClient = await getDataClient()

  const [{ data: caPro }, { data: openReqs }, { data: pendingInvites }] = await Promise.all([
    dataClient
      .from('ca_professionals')
      .select('id')
      .eq('user_id', user.id)
      .maybeSingle(),
    dataClient
      .from('ca_hire_requests')
      .select('*')
      .eq('status', 'open')
      .order('created_at', { ascending: false }),
    dataClient
      .from('client_ca_access')
      .select('*')
      .eq('ca_user_id', user.id)
      .eq('status', 'pending')
      .order('created_at', { ascending: false }),
  ])

  const caProfId = caPro?.id || null

  const [{ data: proposals }, { data: engagements }] = caProfId
    ? await Promise.all([
        dataClient
          .from('ca_proposals')
          .select('*, hire_request:ca_hire_requests(*)')
          .eq('ca_professional_id', caProfId)
          .order('created_at', { ascending: false }),
        dataClient
          .from('ca_engagements')
          .select('*')
          .eq('ca_professional_id', caProfId)
          .order('created_at', { ascending: false }),
      ])
    : [{ data: [] }, { data: [] }]

  const userIds = Array.from(
    new Set([
      ...(engagements || []).map((e) => e.user_id),
      ...(pendingInvites || []).map((i) => i.client_user_id),
    ].filter(Boolean))
  )

  const profileMap = new Map<string, { name: string; email: string }>()
  if (userIds.length > 0) {
    const { data: profiles } = await dataClient
      .from('user_profiles')
      .select('id, business_name, business_email')
      .in('id', userIds)
    for (const p of profiles || []) {
      profileMap.set(p.id, {
        name: p.business_name || p.business_email || 'Client Business',
        email: p.business_email || '',
      })
    }
  }

  const proposedReqIds = new Set((proposals || []).map((p) => p.hire_request_id))

  return {
    caProfessionalId: caProfId,
    openLeads: ((openReqs || []) as CAHireRequest[]).map((req) => ({
      ...req,
      already_proposed: proposedReqIds.has(req.id),
    })),
    myProposals: (proposals || []) as Array<CAProposal & { hire_request?: CAHireRequest | null }>,
    myEngagements: ((engagements || []) as CAEngagement[]).map((eng) => ({
      ...eng,
      client_name: profileMap.get(eng.user_id)?.name || 'Client Business',
      client_email: profileMap.get(eng.user_id)?.email || '',
    })),
    pendingInvitations: ((pendingInvites || []) as ClientCAAccess[]).map((inv) => ({
      ...inv,
      client_name: profileMap.get(inv.client_user_id)?.name || 'Client Business',
      client_email: profileMap.get(inv.client_user_id)?.email || '',
    })),
  }
}

export async function caSubmitProposalAction(input: {
  hire_request_id: string
  cover_letter: string
  proposed_fee: number
  fee_structure: FeeStructure
  estimated_duration?: string
  relevant_experience?: string
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { success: false, error: 'Unauthorized' }

  const dataClient = await getDataClient()
  const { data: caPro } = await dataClient
    .from('ca_professionals')
    .select('id')
    .eq('user_id', user.id)
    .maybeSingle()

  if (!caPro) {
    return { success: false, error: 'CA professional profile not found' }
  }

  const { data, error } = await dataClient
    .from('ca_proposals')
    .insert({
      hire_request_id: input.hire_request_id,
      ca_professional_id: caPro.id,
      cover_letter: input.cover_letter.trim(),
      proposed_fee: Number(input.proposed_fee),
      fee_structure: input.fee_structure,
      estimated_duration: input.estimated_duration?.trim() || 'Ongoing',
      relevant_experience: input.relevant_experience?.trim() || undefined,
      status: 'pending',
    })
    .select()
    .single()

  if (error) {
    return { success: false, error: error.message }
  }

  revalidatePath('/ca-dashboard/leads')
  return { success: true, data }
}

export async function caAcceptClientInvitationAction(accessId: string) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { success: false, error: 'Unauthorized' }

  const dataClient = await getDataClient()
  const { data, error } = await dataClient
    .from('client_ca_access')
    .update({
      status: 'active',
      accepted_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', accessId)
    .eq('ca_user_id', user.id)
    .select()
    .single()

  if (error || !data) {
    return { success: false, error: error?.message || 'Invitation not found' }
  }

  await logCAAction(
    user.id,
    data.client_user_id,
    'accepted_invitation',
    'client_access',
    data.id,
    'Accepted client collaboration invitation and activated CA workspace.'
  )

  revalidatePath('/ca-dashboard')
  revalidatePath('/ca-dashboard/leads')
  revalidatePath('/ca-dashboard/clients')
  return { success: true, data }
}

export async function getClientGSTWorkspaceForCA(clientId: string): Promise<{
  authorized: boolean
  canFileReturns: boolean
  gstr1Records: GSTR1Record[]
  gstr3bRecords: GSTR3BRecord[]
  alerts: GSTMismatchAlert[]
}> {
  const auth = await verifyCAAccessToClient(clientId)
  if (!auth.authorized) {
    return {
      authorized: false,
      canFileReturns: false,
      gstr1Records: [],
      gstr3bRecords: [],
      alerts: [],
    }
  }

  const dataClient = await getDataClient()
  const [{ data: gstr1 }, { data: gstr3b }, { data: alerts }] = await Promise.all([
    dataClient
      .from('gstr1_records')
      .select('*')
      .eq('user_id', clientId)
      .order('tax_period', { ascending: false }),
    dataClient
      .from('gstr3b_records')
      .select('*')
      .eq('user_id', clientId)
      .order('tax_period', { ascending: false }),
    dataClient
      .from('gst_mismatch_alerts')
      .select('*')
      .eq('user_id', clientId)
      .order('created_at', { ascending: false }),
  ])

  const canFile =
    auth.isOwner ||
    Boolean(auth.access?.can_file_returns || auth.access?.access_level === 'full')

  return {
    authorized: true,
    canFileReturns: canFile,
    gstr1Records: (gstr1 || []) as GSTR1Record[],
    gstr3bRecords: (gstr3b || []) as GSTR3BRecord[],
    alerts: (alerts || []) as GSTMismatchAlert[],
  }
}

export async function caFileGSTReturn(input: {
  clientId: string
  returnType: 'gstr1' | 'gstr3b'
  recordId: string
  arn: string
  referenceNumber?: string
}) {
  const auth = await verifyCAAccessToClient(input.clientId)
  if (!auth.authorized || !auth.userId) {
    return { success: false, error: 'Unauthorized' }
  }

  const canFile =
    auth.isOwner ||
    Boolean(auth.access?.can_file_returns || auth.access?.access_level === 'full')
  if (!canFile) {
    return { success: false, error: 'You do not have GST filing permission for this client' }
  }

  const arn = input.arn.trim().toUpperCase()
  if (!arn) {
    return { success: false, error: 'ARN is required to mark return as filed' }
  }

  const table = input.returnType === 'gstr1' ? 'gstr1_records' : 'gstr3b_records'
  const refNo =
    input.referenceNumber?.trim() ||
    `${input.returnType.toUpperCase()}-${Date.now().toString().slice(-6)}`

  const dataClient = await getDataClient()
  const { data: updated, error } = await dataClient
    .from(table)
    .update({
      preparation_status: 'filed',
      filed_at: new Date().toISOString(),
      arn,
      filing_reference_number: refNo,
      updated_at: new Date().toISOString(),
    })
    .eq('id', input.recordId)
    .eq('user_id', input.clientId)
    .select('tax_period')
    .single()

  if (error || !updated) {
    return { success: false, error: error?.message || 'Return record not found' }
  }

  await Promise.all([
    logCAAction(
      auth.userId,
      input.clientId,
      'filed_return',
      input.returnType,
      input.recordId,
      `Filed ${input.returnType.toUpperCase()} for period ${updated.tax_period} (ARN: ${arn}).`
    ),
    dataClient.from('gst_audit_trail').insert({
      user_id: input.clientId,
      performed_by: auth.userId,
      performed_by_type: auth.isOwner ? 'owner' : 'ca',
      action_type: 'file',
      entity_type: input.returnType,
      entity_id: input.recordId,
      action_description: `${input.returnType.toUpperCase()} (${updated.tax_period}) filed with ARN ${arn}`,
      action_category: 'filing',
      ip_address: '0.0.0.0',
      is_critical_action: true,
      performed_at: new Date().toISOString(),
    }),
  ])

  revalidatePath(`/ca-dashboard/clients/${input.clientId}/gst`)
  revalidatePath(`/ca-dashboard/clients/${input.clientId}`)
  revalidatePath('/ca-dashboard')
  revalidatePath('/ca-dashboard/activity')
  return { success: true }
}

export async function caResolveGSTAlert(input: {
  clientId: string
  alertId: string
  resolutionNotes: string
}) {
  const auth = await verifyCAAccessToClient(input.clientId)
  if (!auth.authorized || !auth.userId) {
    return { success: false, error: 'Unauthorized' }
  }

  const dataClient = await getDataClient()
  const { error } = await dataClient
    .from('gst_mismatch_alerts')
    .update({
      status: 'resolved',
      resolved_at: new Date().toISOString(),
      resolved_by: auth.userId,
      resolution_notes: input.resolutionNotes.trim() || 'Reviewed and reconciled by CA.',
      updated_at: new Date().toISOString(),
    })
    .eq('id', input.alertId)
    .eq('user_id', input.clientId)

  if (error) {
    return { success: false, error: error.message }
  }

  await logCAAction(
    auth.userId,
    input.clientId,
    'resolved_alert',
    'gst_alert',
    input.alertId,
    `Resolved GST mismatch alert: ${input.resolutionNotes.trim() || 'Reconciled'}`
  )

  revalidatePath(`/ca-dashboard/clients/${input.clientId}/gst`)
  revalidatePath(`/ca-dashboard/clients/${input.clientId}`)
  revalidatePath('/ca-dashboard')
  revalidatePath('/ca-dashboard/activity')
  return { success: true }
}

export async function getClientInvoicesAndReportsForCA(clientId: string) {
  const auth = await verifyCAAccessToClient(clientId)
  if (!auth.authorized) {
    return { authorized: false, invoices: [], expenses: [], profile: null }
  }

  const dataClient = await getDataClient()
  const [{ data: invoices }, { data: expenses }, { data: profile }] = await Promise.all([
    dataClient
      .from('invoices')
      .select('*, customer:customers(name, gstin)')
      .eq('user_id', clientId)
      .order('invoice_date', { ascending: false }),
    dataClient
      .from('expenses')
      .select('*')
      .eq('user_id', clientId)
      .order('expense_date', { ascending: false }),
    dataClient
      .from('user_profiles')
      .select('id, business_name, business_email, gstin, phone, city, state')
      .eq('id', clientId)
      .maybeSingle(),
  ])

  return {
    authorized: true,
    invoices: invoices || [],
    expenses: expenses || [],
    profile,
  }
}

export async function grantCAAccessByEmailAction(input: {
  ca_email: string
  access_level: 'view_only' | 'edit' | 'full'
  allowed_modules: string[]
  valid_from: string
  valid_until?: string
  client_notes?: string
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { success: false, error: 'Unauthorized' }

  const dataClient = await getDataClient()
  const email = input.ca_email.trim().toLowerCase()

  const { data: caUser } = await dataClient
    .from('ca_profiles')
    .select('user_id, email, ca_name')
    .ilike('email', email)
    .maybeSingle()

  let caUserId = caUser?.user_id
  if (!caUserId) {
    const { data: caPro } = await dataClient
      .from('ca_professionals')
      .select('user_id')
      .ilike('email', email)
      .maybeSingle()
    caUserId = caPro?.user_id
  }

  if (!caUserId) {
    return { success: false, error: 'No verified CA account found with that email address.' }
  }

  const invitationToken = Buffer.from(`${user.id}:${caUserId}:${Date.now()}`).toString('base64')
  const { data, error } = await dataClient
    .from('client_ca_access')
    .upsert(
      {
        client_user_id: user.id,
        ca_user_id: caUserId,
        access_level: input.access_level,
        allowed_modules: input.allowed_modules,
        can_view_invoices: input.allowed_modules.includes('invoices'),
        can_edit_invoices: input.access_level !== 'view_only' && input.allowed_modules.includes('invoices'),
        can_view_reports: input.allowed_modules.includes('reports'),
        can_file_returns: input.allowed_modules.includes('gst_filing'),
        can_view_payments: input.allowed_modules.includes('payments'),
        can_manage_customers: input.access_level === 'full' && input.allowed_modules.includes('customers'),
        valid_from: input.valid_from,
        valid_until: input.valid_until || null,
        client_notes: input.client_notes?.trim() || null,
        status: 'pending',
        invitation_token: invitationToken,
        invitation_sent_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'client_user_id,ca_user_id' }
    )
    .select()
    .single()

  if (error) {
    return { success: false, error: error.message }
  }

  revalidatePath('/settings/ca-access')
  revalidatePath('/ca-dashboard/leads')
  return { success: true, data }
}
