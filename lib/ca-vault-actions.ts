'use server'

import { revalidatePath } from 'next/cache'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { verifyCAAccessToClient } from './ca-portal-actions'

export type VaultCategory =
  | 'sales_invoices'
  | 'purchase_bills'
  | 'bank_statements'
  | 'gst_returns_arns'
  | 'audit_workpapers'
  | 'external_imports'

export type VaultDocStatus = 'pending_review' | 'verified' | 'filed'

export interface VaultDocument {
  id: string
  client_id: string
  category: VaultCategory
  financial_year: string
  period: string
  file_name: string
  storage_path: string
  mime_type: string
  size_bytes: number
  status: VaultDocStatus
  uploaded_by_id: string
  uploaded_by_role: 'client' | 'ca'
  uploaded_by_label: string
  notes?: string
  created_at: string
  updated_at: string
}

const BUCKET = 'ca-vault'

async function getAdminOrFail() {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is required for CA Document Vault')
  }
  return createAdminClient()
}

function manifestPath(clientId: string) {
  return `vault/${clientId}/_manifest.json`
}

export async function readVaultManifest(clientId: string): Promise<VaultDocument[]> {
  const admin = await getAdminOrFail()
  const { data, error } = await admin.storage.from(BUCKET).download(manifestPath(clientId))
  if (error || !data) {
    return []
  }
  try {
    const text = await data.text()
    const parsed = JSON.parse(text)
    return Array.isArray(parsed) ? (parsed as VaultDocument[]) : []
  } catch {
    return []
  }
}

export async function writeVaultManifest(clientId: string, docs: VaultDocument[]) {
  const admin = await getAdminOrFail()
  const blob = new Blob([JSON.stringify(docs, null, 2)], { type: 'application/json' })
  const { error } = await admin.storage
    .from(BUCKET)
    .upload(manifestPath(clientId), blob, { upsert: true, contentType: 'application/json' })
  if (error) {
    throw new Error(error.message)
  }
}

async function authorizeVaultAccess(clientId: string) {
  // Support both BillBooky client_ca_access / owner AND external CA-managed workspaces (`ext-*`)
  if (clientId.startsWith('ext-')) {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { authorized: false, userId: null, isOwner: false }
    return { authorized: true, userId: user.id, isOwner: false }
  }
  const auth = await verifyCAAccessToClient(clientId)
  return { authorized: auth.authorized, userId: auth.userId, isOwner: auth.isOwner }
}

export async function listVaultDocumentsAction(clientId: string): Promise<{
  authorized: boolean
  documents: VaultDocument[]
}> {
  const auth = await authorizeVaultAccess(clientId)
  if (!auth.authorized) {
    return { authorized: false, documents: [] }
  }
  const docs = await readVaultManifest(clientId)
  docs.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
  return { authorized: true, documents: docs }
}

export async function getVaultDownloadUrlAction(clientId: string, docId: string) {
  const auth = await authorizeVaultAccess(clientId)
  if (!auth.authorized || !auth.userId) {
    return { success: false, error: 'Unauthorized' }
  }

  const docs = await readVaultManifest(clientId)
  const doc = docs.find((d) => d.id === docId)
  if (!doc) {
    return { success: false, error: 'Document not found' }
  }

  const admin = await getAdminOrFail()
  const { data, error } = await admin.storage.from(BUCKET).createSignedUrl(doc.storage_path, 120)
  if (error || !data?.signedUrl) {
    return { success: false, error: error?.message || 'Failed to generate download link' }
  }

  if (!auth.isOwner && !clientId.startsWith('ext-')) {
    await admin.from('ca_activity_log').insert({
      ca_user_id: auth.userId,
      client_user_id: clientId,
      activity_type: 'downloaded_document',
      entity_type: 'document',
      activity_description: `Accessed vault file "${doc.file_name}" (${doc.category.replace(/_/g, ' ')}).`,
      ip_address: '0.0.0.0',
      performed_at: new Date().toISOString(),
    })
  }

  return { success: true, url: data.signedUrl, fileName: doc.file_name }
}

export async function updateVaultDocumentStatusAction(
  clientId: string,
  docId: string,
  status: VaultDocStatus
) {
  const auth = await authorizeVaultAccess(clientId)
  if (!auth.authorized || !auth.userId) {
    return { success: false, error: 'Unauthorized' }
  }

  const docs = await readVaultManifest(clientId)
  const idx = docs.findIndex((d) => d.id === docId)
  if (idx === -1) {
    return { success: false, error: 'Document not found' }
  }

  docs[idx] = {
    ...docs[idx],
    status,
    updated_at: new Date().toISOString(),
  }

  await writeVaultManifest(clientId, docs)

  if (!auth.isOwner && !clientId.startsWith('ext-')) {
    const admin = await getAdminOrFail()
    await admin.from('ca_activity_log').insert({
      ca_user_id: auth.userId,
      client_user_id: clientId,
      activity_type: 'updated_document',
      entity_type: 'document',
      activity_description: `Marked "${docs[idx].file_name}" as ${status.replace(/_/g, ' ')}.`,
      ip_address: '0.0.0.0',
      performed_at: new Date().toISOString(),
    })
  }

  revalidatePath(`/ca-dashboard/clients/${clientId}/documents`)
  revalidatePath('/reports/documents')
  return { success: true }
}

export async function deleteVaultDocumentAction(clientId: string, docId: string) {
  const auth = await authorizeVaultAccess(clientId)
  if (!auth.authorized || !auth.userId) {
    return { success: false, error: 'Unauthorized' }
  }

  const docs = await readVaultManifest(clientId)
  const doc = docs.find((d) => d.id === docId)
  if (!doc) {
    return { success: false, error: 'Document not found' }
  }

  const admin = await getAdminOrFail()
  await admin.storage.from(BUCKET).remove([doc.storage_path])
  await writeVaultManifest(
    clientId,
    docs.filter((d) => d.id !== docId)
  )

  revalidatePath(`/ca-dashboard/clients/${clientId}/documents`)
  revalidatePath('/reports/documents')
  return { success: true }
}
