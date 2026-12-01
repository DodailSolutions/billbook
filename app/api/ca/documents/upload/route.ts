import { NextRequest, NextResponse } from 'next/server'
import { randomUUID } from 'node:crypto'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { verifyCAAccessToClient } from '@/lib/ca-portal-actions'
import {
  readVaultManifest,
  writeVaultManifest,
  type VaultCategory,
  type VaultDocument,
} from '@/lib/ca-vault-actions'

const ALLOWED_CATEGORIES = new Set<VaultCategory>([
  'sales_invoices',
  'purchase_bills',
  'bank_statements',
  'gst_returns_arns',
  'audit_workpapers',
  'external_imports',
])

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const formData = await req.formData()
    const file = formData.get('file') as File | null
    const clientId = String(formData.get('clientId') || user.id)
    const rawCat = String(formData.get('category') || 'audit_workpapers') as VaultCategory
    const category: VaultCategory = ALLOWED_CATEGORIES.has(rawCat) ? rawCat : 'audit_workpapers'
    const financialYear = String(formData.get('financialYear') || '2026-27')
    const period = String(formData.get('period') || '112026')
    const notes = String(formData.get('notes') || '').trim()

    if (!file) {
      return NextResponse.json({ error: 'No file selected' }, { status: 400 })
    }
    if (file.size > 20 * 1024 * 1024) {
      return NextResponse.json({ error: 'File exceeds 20 MB limit' }, { status: 400 })
    }

    let isOwner = user.id === clientId
    if (!clientId.startsWith('ext-')) {
      const auth = await verifyCAAccessToClient(clientId)
      if (!auth.authorized) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
      }
      isOwner = auth.isOwner
    }

    const docId = randomUUID()
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_')
    const storagePath = `vault/${clientId}/${category}/${docId}__${safeName}`

    const admin = await createAdminClient()
    const arrayBuffer = await file.arrayBuffer()
    const { error: uploadError } = await admin.storage
      .from('ca-vault')
      .upload(storagePath, Buffer.from(arrayBuffer), {
        contentType: file.type || 'application/octet-stream',
        upsert: false,
      })

    if (uploadError) {
      return NextResponse.json({ error: uploadError.message }, { status: 500 })
    }

    const existingDocs = await readVaultManifest(clientId)
    const now = new Date().toISOString()
    const newDoc: VaultDocument = {
      id: docId,
      client_id: clientId,
      category,
      financial_year: financialYear,
      period,
      file_name: file.name,
      storage_path: storagePath,
      mime_type: file.type || 'application/octet-stream',
      size_bytes: file.size,
      status: category === 'gst_returns_arns' ? 'filed' : 'pending_review',
      uploaded_by_id: user.id,
      uploaded_by_role: isOwner ? 'client' : 'ca',
      uploaded_by_label: user.email || (isOwner ? 'Client' : 'CA'),
      notes: notes || undefined,
      created_at: now,
      updated_at: now,
    }

    await writeVaultManifest(clientId, [newDoc, ...existingDocs])

    if (!isOwner && !clientId.startsWith('ext-')) {
      await admin.from('ca_activity_log').insert({
        ca_user_id: user.id,
        client_user_id: clientId,
        activity_type: 'uploaded_document',
        entity_type: 'document',
        activity_description: `Uploaded "${file.name}" to ${category.replace(/_/g, ' ')} (${period}).`,
        ip_address: '0.0.0.0',
        performed_at: now,
      })
    }

    return NextResponse.json({ success: true, document: newDoc })
  } catch (err) {
    console.error('Vault upload error:', err)
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Upload failed' },
      { status: 500 }
    )
  }
}
