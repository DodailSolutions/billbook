'use server'

import { randomUUID } from 'node:crypto'
import { revalidatePath } from 'next/cache'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import {
  parseTallyXml,
  parseUniversalCsv,
  parseGstJson,
  summarizeExternalEntries,
  type ExternalSourcePlatform,
  type NormalizedExternalEntry,
  type ExternalAuditSummary,
} from './ca-external-parsers'
import { readVaultManifest, writeVaultManifest, type VaultDocument } from './ca-vault-actions'

export interface ExternalClientWorkspace {
  id: string
  ca_user_id: string
  business_name: string
  gstin?: string
  source_platform: ExternalSourcePlatform
  financial_year: string
  contact_email?: string
  notes?: string
  status: 'active' | 'archived'
  entries_count: number
  last_imported_at?: string
  created_at: string
}

const BUCKET = 'ca-vault'

function registryPath(caUserId: string) {
  return `external-clients/${caUserId}/registry.json`
}

function ledgerPath(caUserId: string, externalId: string) {
  return `external-clients/${caUserId}/${externalId}/ledger.json`
}

async function getAdminOrFail() {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is required')
  }
  return createAdminClient()
}

async function readRegistry(caUserId: string): Promise<ExternalClientWorkspace[]> {
  const admin = await getAdminOrFail()
  const { data, error } = await admin.storage.from(BUCKET).download(registryPath(caUserId))
  if (error || !data) return []
  try {
    const parsed = JSON.parse(await data.text())
    return Array.isArray(parsed) ? (parsed as ExternalClientWorkspace[]) : []
  } catch {
    return []
  }
}

async function writeRegistry(caUserId: string, clients: ExternalClientWorkspace[]) {
  const admin = await getAdminOrFail()
  const blob = new Blob([JSON.stringify(clients, null, 2)], { type: 'application/json' })
  const { error } = await admin.storage
    .from(BUCKET)
    .upload(registryPath(caUserId), blob, { upsert: true, contentType: 'application/json' })
  if (error) throw new Error(error.message)
}

async function readLedger(caUserId: string, externalId: string): Promise<NormalizedExternalEntry[]> {
  const admin = await getAdminOrFail()
  const { data, error } = await admin.storage.from(BUCKET).download(ledgerPath(caUserId, externalId))
  if (error || !data) return []
  try {
    const parsed = JSON.parse(await data.text())
    return Array.isArray(parsed) ? (parsed as NormalizedExternalEntry[]) : []
  } catch {
    return []
  }
}

async function writeLedger(
  caUserId: string,
  externalId: string,
  entries: NormalizedExternalEntry[]
) {
  const admin = await getAdminOrFail()
  const blob = new Blob([JSON.stringify(entries, null, 2)], { type: 'application/json' })
  const { error } = await admin.storage
    .from(BUCKET)
    .upload(ledgerPath(caUserId, externalId), blob, {
      upsert: true,
      contentType: 'application/json',
    })
  if (error) throw new Error(error.message)
}

export async function listExternalClientsAction(): Promise<ExternalClientWorkspace[]> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return []
  return readRegistry(user.id)
}

export async function createExternalClientAction(input: {
  business_name: string
  gstin?: string
  source_platform: ExternalSourcePlatform
  financial_year: string
  contact_email?: string
  notes?: string
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { success: false, error: 'Unauthorized' }

  if (!input.business_name.trim()) {
    return { success: false, error: 'Business name is required' }
  }

  const id = `ext-${randomUUID().slice(0, 8)}`
  const workspace: ExternalClientWorkspace = {
    id,
    ca_user_id: user.id,
    business_name: input.business_name.trim(),
    gstin: input.gstin?.trim().toUpperCase() || undefined,
    source_platform: input.source_platform,
    financial_year: input.financial_year || '2026-27',
    contact_email: input.contact_email?.trim() || undefined,
    notes: input.notes?.trim() || undefined,
    status: 'active',
    entries_count: 0,
    created_at: new Date().toISOString(),
  }

  const existing = await readRegistry(user.id)
  await writeRegistry(user.id, [workspace, ...existing])

  revalidatePath('/ca-dashboard/clients')
  revalidatePath('/ca-dashboard/external')
  return { success: true, workspace }
}

export async function getExternalClientDetailAction(externalId: string): Promise<{
  workspace: ExternalClientWorkspace | null
  entries: NormalizedExternalEntry[]
  summary: ExternalAuditSummary
  documents: VaultDocument[]
}> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) {
    return {
      workspace: null,
      entries: [],
      summary: summarizeExternalEntries([]),
      documents: [],
    }
  }

  const clients = await readRegistry(user.id)
  const workspace = clients.find((c) => c.id === externalId) || null
  if (!workspace) {
    return {
      workspace: null,
      entries: [],
      summary: summarizeExternalEntries([]),
      documents: [],
    }
  }

  const [entries, documents] = await Promise.all([
    readLedger(user.id, externalId),
    readVaultManifest(externalId),
  ])

  return {
    workspace,
    entries,
    summary: summarizeExternalEntries(entries),
    documents,
  }
}

export async function ingestExternalContentAction(input: {
  externalId: string
  format: 'tally_xml' | 'csv' | 'gst_json'
  defaultVoucherType?: NormalizedExternalEntry['voucher_type']
  fileName: string
  rawContent: string
}) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { success: false, error: 'Unauthorized' }

  const clients = await readRegistry(user.id)
  const idx = clients.findIndex((c) => c.id === input.externalId)
  if (idx === -1) {
    return { success: false, error: 'External client workspace not found' }
  }

  let parsed: NormalizedExternalEntry[] = []
  if (input.format === 'tally_xml') {
    parsed = parseTallyXml(input.rawContent)
  } else if (input.format === 'gst_json') {
    parsed = parseGstJson(input.rawContent)
  } else {
    parsed = parseUniversalCsv(input.rawContent, input.defaultVoucherType || 'sales')
  }

  if (parsed.length === 0) {
    return {
      success: false,
      error: 'No valid vouchers or transactions found in the uploaded payload.',
    }
  }

  const existingEntries = await readLedger(user.id, input.externalId)
  const merged = [...parsed, ...existingEntries]
  await writeLedger(user.id, input.externalId, merged)

  // Save the raw import file into the external client's vault as an audit trail
  const admin = await getAdminOrFail()
  const docId = randomUUID()
  const safeName = input.fileName.replace(/[^a-zA-Z0-9._-]/g, '_')
  const storagePath = `vault/${input.externalId}/external_imports/${docId}__${safeName}`
  const rawBlob = new Blob([input.rawContent], { type: 'text/plain' })
  await admin.storage.from(BUCKET).upload(storagePath, rawBlob, { upsert: false })

  const docs = await readVaultManifest(input.externalId)
  const now = new Date().toISOString()
  const doc: VaultDocument = {
    id: docId,
    client_id: input.externalId,
    category: 'external_imports',
    financial_year: clients[idx].financial_year,
    period: now.slice(0, 7),
    file_name: input.fileName,
    storage_path: storagePath,
    mime_type: input.format === 'gst_json' ? 'application/json' : input.format === 'tally_xml' ? 'application/xml' : 'text/csv',
    size_bytes: Buffer.byteLength(input.rawContent, 'utf8'),
    status: 'verified',
    uploaded_by_id: user.id,
    uploaded_by_role: 'ca',
    uploaded_by_label: user.email || 'CA',
    notes: `Ingested ${parsed.length} entries (${input.format.toUpperCase()})`,
    created_at: now,
    updated_at: now,
  }
  await writeVaultManifest(input.externalId, [doc, ...docs])

  clients[idx] = {
    ...clients[idx],
    entries_count: merged.length,
    last_imported_at: now,
  }
  await writeRegistry(user.id, clients)

  revalidatePath(`/ca-dashboard/external/${input.externalId}`)
  revalidatePath('/ca-dashboard/clients')
  return { success: true, importedCount: parsed.length, totalCount: merged.length }
}
