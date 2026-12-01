'use client'

import { useState, useRef } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/Input'
import {
  getVaultDownloadUrlAction,
  updateVaultDocumentStatusAction,
  deleteVaultDocumentAction,
  type VaultCategory,
  type VaultDocStatus,
  type VaultDocument,
} from '@/lib/ca-vault-actions'
import {
  FolderOpen,
  Upload,
  Download,
  Trash2,
  CheckCircle2,
  Clock,
  ShieldCheck,
  FileText,
  Loader2,
} from 'lucide-react'

const CATEGORIES: { value: VaultCategory; label: string }[] = [
  { value: 'sales_invoices', label: 'Sales Invoices' },
  { value: 'purchase_bills', label: 'Purchase Bills' },
  { value: 'bank_statements', label: 'Bank Statements' },
  { value: 'gst_returns_arns', label: 'GST Returns & ARNs' },
  { value: 'audit_workpapers', label: 'Audit Workpapers' },
  { value: 'external_imports', label: 'External Imports' },
]

interface DocumentVaultClientProps {
  clientId: string
  clientLabel: string
  viewerRole: 'ca' | 'client'
  initialDocuments: VaultDocument[]
}

export function DocumentVaultClient({
  clientId,
  clientLabel,
  viewerRole,
  initialDocuments,
}: DocumentVaultClientProps) {
  const [documents, setDocuments] = useState<VaultDocument[]>(initialDocuments)
  const [selectedCategory, setSelectedCategory] = useState<VaultCategory | 'all'>('all')
  const [uploadCategory, setUploadCategory] = useState<VaultCategory>(
    viewerRole === 'ca' ? 'gst_returns_arns' : 'bank_statements'
  )
  const [financialYear, setFinancialYear] = useState('2026-27')
  const [period, setPeriod] = useState('112026')
  const [notes, setNotes] = useState('')
  const [uploading, setUploading] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const fileRef = useRef<HTMLInputElement | null>(null)

  const filteredDocs =
    selectedCategory === 'all'
      ? documents
      : documents.filter((d) => d.category === selectedCategory)

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault()
    const file = fileRef.current?.files?.[0]
    if (!file) {
      setFeedback({ type: 'err', text: 'Please select a file to upload.' })
      return
    }

    setUploading(true)
    setFeedback(null)
    try {
      const formData = new FormData()
      formData.append('file', file)
      formData.append('clientId', clientId)
      formData.append('category', uploadCategory)
      formData.append('financialYear', financialYear)
      formData.append('period', period)
      formData.append('notes', notes)

      const res = await fetch('/api/ca/documents/upload', {
        method: 'POST',
        body: formData,
      })
      const json = await res.json()
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Upload failed')
      }

      setDocuments((prev) => [json.document as VaultDocument, ...prev])
      setNotes('')
      if (fileRef.current) fileRef.current.value = ''
      setFeedback({ type: 'ok', text: `Uploaded "${file.name}" to the CA Document Vault.` })
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Upload failed',
      })
    } finally {
      setUploading(false)
    }
  }

  const handleDownload = async (doc: VaultDocument) => {
    setBusyId(doc.id)
    setFeedback(null)
    const res = await getVaultDownloadUrlAction(clientId, doc.id)
    setBusyId(null)
    if (res.success && res.url) {
      window.open(res.url, '_blank', 'noopener,noreferrer')
    } else {
      setFeedback({ type: 'err', text: res.error || 'Unable to generate download link' })
    }
  }

  const handleStatusChange = async (doc: VaultDocument, status: VaultDocStatus) => {
    setBusyId(doc.id)
    const res = await updateVaultDocumentStatusAction(clientId, doc.id, status)
    setBusyId(null)
    if (res.success) {
      setDocuments((prev) =>
        prev.map((d) => (d.id === doc.id ? { ...d, status, updated_at: new Date().toISOString() } : d))
      )
    } else {
      setFeedback({ type: 'err', text: res.error || 'Failed to update status' })
    }
  }

  const handleDelete = async (doc: VaultDocument) => {
    setBusyId(doc.id)
    const res = await deleteVaultDocumentAction(clientId, doc.id)
    setBusyId(null)
    if (res.success) {
      setDocuments((prev) => prev.filter((d) => d.id !== doc.id))
    } else {
      setFeedback({ type: 'err', text: res.error || 'Failed to delete document' })
    }
  }

  const statusBadge = (status: VaultDocStatus) => {
    if (status === 'filed') {
      return <Badge className="bg-emerald-100 text-emerald-800">FILED</Badge>
    }
    if (status === 'verified') {
      return <Badge className="bg-blue-100 text-blue-800">VERIFIED</Badge>
    }
    return <Badge variant="secondary">PENDING REVIEW</Badge>
  }

  const formatSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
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

      {/* Upload Panel */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Upload className="h-5 w-5 text-blue-600" />
            Upload Document to {clientLabel} Vault
          </CardTitle>
          <CardDescription>
            Files are encrypted at rest in private Supabase Storage (`ca-vault`) and shared securely between client and CA.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleUpload} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Folder / Category</label>
              <select
                value={uploadCategory}
                onChange={(e) => setUploadCategory(e.target.value as VaultCategory)}
                className="w-full h-10 rounded-md border border-gray-300 bg-white px-3 text-sm"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Financial Year</label>
              <Input value={financialYear} onChange={(e) => setFinancialYear(e.target.value)} placeholder="2026-27" />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Period (MMYYYY)</label>
              <Input value={period} onChange={(e) => setPeriod(e.target.value)} placeholder="112026" />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">File (PDF, CSV, XML, Image)</label>
              <input
                ref={fileRef}
                type="file"
                accept=".pdf,.csv,.xml,.json,.xlsx,.xls,.png,.jpg,.jpeg,.txt"
                className="w-full text-xs file:mr-2 file:rounded-md file:border-0 file:bg-blue-50 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-blue-700 hover:file:bg-blue-100"
              />
            </div>
            <Button type="submit" disabled={uploading} className="w-full bg-blue-600 hover:bg-blue-700 text-white">
              {uploading ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Upload className="h-4 w-4 mr-2" />}
              {uploading ? 'Uploading...' : 'Upload File'}
            </Button>
            <div className="md:col-span-2 lg:col-span-5">
              <Input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional note (e.g. HDFC Nov 2026 Statement or GSTR-3B ARN Acknowledgement)"
              />
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Category Filter Tabs */}
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          variant={selectedCategory === 'all' ? 'default' : 'outline'}
          onClick={() => setSelectedCategory('all')}
        >
          All Files ({documents.length})
        </Button>
        {CATEGORIES.map((cat) => {
          const count = documents.filter((d) => d.category === cat.value).length
          return (
            <Button
              key={cat.value}
              size="sm"
              variant={selectedCategory === cat.value ? 'default' : 'outline'}
              onClick={() => setSelectedCategory(cat.value)}
            >
              {cat.label} ({count})
            </Button>
          )
        })}
      </div>

      {/* Document List */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FolderOpen className="h-5 w-5 text-blue-600" />
            Stored Documents
          </CardTitle>
          <CardDescription>
            Download via time-limited signed URLs or update verification & filing status.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {filteredDocs.length === 0 ? (
            <div className="text-center py-12 text-gray-500">
              <FileText className="h-10 w-10 mx-auto mb-3 opacity-40" />
              <p className="font-medium">No files in this folder yet</p>
              <p className="text-xs mt-1">Upload bank statements, invoices, or filed GST acknowledgements above.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredDocs.map((doc) => (
                <div
                  key={doc.id}
                  className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-4 border border-gray-200 rounded-lg"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-gray-900 dark:text-white">{doc.file_name}</span>
                      {statusBadge(doc.status)}
                      <Badge variant="outline" className="text-xs">
                        {doc.category.replace(/_/g, ' ')}
                      </Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-gray-500">
                      <span>FY {doc.financial_year} • Period {doc.period}</span>
                      <span>{formatSize(doc.size_bytes)}</span>
                      <span>
                        Uploaded by {doc.uploaded_by_role.toUpperCase()} ({doc.uploaded_by_label}) on{' '}
                        {new Date(doc.created_at).toLocaleDateString()}
                      </span>
                    </div>
                    {doc.notes && <p className="text-xs text-gray-600 mt-1">{doc.notes}</p>}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busyId === doc.id}
                      onClick={() => handleDownload(doc)}
                    >
                      <Download className="h-4 w-4 mr-1" />
                      Download
                    </Button>
                    {viewerRole === 'ca' && doc.status !== 'verified' && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyId === doc.id}
                        onClick={() => handleStatusChange(doc, 'verified')}
                      >
                        <CheckCircle2 className="h-4 w-4 mr-1 text-blue-600" />
                        Verify
                      </Button>
                    )}
                    {viewerRole === 'ca' && doc.status !== 'filed' && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busyId === doc.id}
                        onClick={() => handleStatusChange(doc, 'filed')}
                      >
                        <ShieldCheck className="h-4 w-4 mr-1 text-emerald-600" />
                        Mark Filed
                      </Button>
                    )}
                    {viewerRole === 'ca' && doc.status !== 'pending_review' && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busyId === doc.id}
                        onClick={() => handleStatusChange(doc, 'pending_review')}
                      >
                        <Clock className="h-4 w-4 mr-1" />
                        Reset
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={busyId === doc.id}
                      onClick={() => handleDelete(doc)}
                      aria-label={`Delete ${doc.file_name}`}
                    >
                      <Trash2 className="h-4 w-4 text-red-600" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
