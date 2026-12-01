'use client'

import { useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/badge'
import { ingestExternalContentAction, type ExternalClientWorkspace } from '@/lib/ca-external-actions'
import type { ExternalAuditSummary, NormalizedExternalEntry } from '@/lib/ca-external-parsers'
import type { VaultDocument } from '@/lib/ca-vault-actions'
import { DocumentVaultClient } from '@/components/ca/DocumentVaultClient'
import {
  Upload,
  Sparkles,
  Download,
  AlertTriangle,
  IndianRupee,
  Plug,
  CheckCircle2,
  Loader2,
} from 'lucide-react'

const SAMPLE_TALLY_XML = `<ENVELOPE>
  <BODY>
    <DATA>
      <TALLYMESSAGE>
        <VOUCHER VCHTYPE="Sales" ACTION="Create">
          <DATE>20261114</DATE>
          <VOUCHERTYPENAME>Sales</VOUCHERTYPENAME>
          <VOUCHERNUMBER>TLY-SLS-101</VOUCHERNUMBER>
          <PARTYLEDGERNAME>Kiran Electronics Pvt Ltd</PARTYLEDGERNAME>
          <PARTYGSTIN>27AAACK1234F1Z9</PARTYGSTIN>
          <NARRATION>Industrial LED Batch Supply</NARRATION>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>Kiran Electronics Pvt Ltd</LEDGERNAME>
            <AMOUNT>-118000</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>CGST @ 9%</LEDGERNAME>
            <AMOUNT>9000</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>SGST @ 9%</LEDGERNAME>
            <AMOUNT>9000</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
        </VOUCHER>
        <VOUCHER VCHTYPE="Purchase" ACTION="Create">
          <DATE>20261115</DATE>
          <VOUCHERTYPENAME>Purchase</VOUCHERTYPENAME>
          <VOUCHERNUMBER>TLY-PUR-204</VOUCHERNUMBER>
          <PARTYLEDGERNAME>Alpha Legal & Audit Consultants</PARTYLEDGERNAME>
          <NARRATION>Retainer consultancy fees</NARRATION>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>Alpha Legal & Audit Consultants</LEDGERNAME>
            <AMOUNT>59000</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
          <ALLLEDGERENTRIES.LIST>
            <LEDGERNAME>IGST @ 18%</LEDGERNAME>
            <AMOUNT>-9000</AMOUNT>
          </ALLLEDGERENTRIES.LIST>
        </VOUCHER>
      </TALLYMESSAGE>
    </DATA>
  </BODY>
</ENVELOPE>`

export function ExternalWorkspaceClient({
  workspace,
  initialEntries,
  initialSummary,
  initialDocuments,
  gspConfigured,
}: {
  workspace: ExternalClientWorkspace
  initialEntries: NormalizedExternalEntry[]
  initialSummary: ExternalAuditSummary
  initialDocuments: VaultDocument[]
  gspConfigured: boolean
}) {
  const router = useRouter()
  const [tab, setTab] = useState<'ingest' | 'ledger' | 'vault' | 'connectors'>('ingest')
  const [format, setFormat] = useState<'tally_xml' | 'csv' | 'gst_json'>('tally_xml')
  const [defaultVoucherType, setDefaultVoucherType] =
    useState<NormalizedExternalEntry['voucher_type']>('sales')
  const [rawContent, setRawContent] = useState('')
  const [fileName, setFileName] = useState('tally-daybook.xml')
  const [importing, setImporting] = useState(false)
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const fileRef = useRef<HTMLInputElement | null>(null)

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setFileName(file.name)
    if (file.name.toLowerCase().endsWith('.xml')) setFormat('tally_xml')
    else if (file.name.toLowerCase().endsWith('.json')) setFormat('gst_json')
    else setFormat('csv')
    const text = await file.text()
    setRawContent(text)
  }

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!rawContent.trim()) {
      setFeedback({ type: 'err', text: 'Upload a file or load sample data first.' })
      return
    }
    setImporting(true)
    setFeedback(null)
    const res = await ingestExternalContentAction({
      externalId: workspace.id,
      format,
      defaultVoucherType,
      fileName: fileName || `import.${format === 'tally_xml' ? 'xml' : format === 'gst_json' ? 'json' : 'csv'}`,
      rawContent,
    })
    setImporting(false)
    if (!res.success) {
      setFeedback({ type: 'err', text: res.error || 'Import failed' })
      return
    }
    setFeedback({
      type: 'ok',
      text: `Ingested ${res.importedCount} normalized entries (total ${res.totalCount}) and archived source file to Document Vault.`,
    })
    setRawContent('')
    router.refresh()
    setTab('ledger')
  }

  const handleExportAuditCsv = () => {
    const header = 'Date,Type,Reference,Party,GSTIN,Taxable,GST,Total,TDS Section,Audit Flags\n'
    const rows = initialEntries
      .map((e) =>
        [
          e.entry_date,
          e.voucher_type,
          e.reference_no,
          `"${e.party_name.replace(/"/g, '""')}"`,
          e.party_gstin || '',
          e.taxable_amount,
          e.tax_amount,
          e.total_amount,
          e.tds_section || '',
          `"${e.flags.join('; ')}"`,
        ].join(',')
      )
      .join('\n')
    const blob = new Blob([header + rows], { type: 'text/csv' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${workspace.business_name.replace(/\s+/g, '_')}_audit.csv`
    a.click()
    URL.revokeObjectURL(url)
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

      {/* KPI Summary */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-gray-600">Imported Sales / Purchases</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold flex items-center gap-1">
              <IndianRupee className="h-4 w-4" />
              {initialSummary.sales_total.toLocaleString('en-IN')}
            </div>
            <p className="text-xs text-gray-500 mt-1">
              Purchases: ₹{initialSummary.purchase_total.toLocaleString('en-IN')} ({initialSummary.total_entries} entries)
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-gray-600">Net GST Position</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold text-blue-600">
              ₹{initialSummary.net_gst_payable.toLocaleString('en-IN')}
            </div>
            <p className="text-xs text-gray-500 mt-1">
              Output ₹{initialSummary.output_gst.toLocaleString('en-IN')} • Input ITC ₹{initialSummary.input_gst.toLocaleString('en-IN')}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-gray-600">Audit Anomalies Flagged</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold text-red-600">{initialSummary.flagged_count}</div>
            <p className="text-xs text-gray-500 mt-1">
              {initialSummary.missing_gstin_count} missing GSTIN • {initialSummary.tds_candidates_count} TDS checks
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-gray-600">Bank Cashflow (CSV)</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold text-emerald-600">
              +₹{initialSummary.bank_inflow.toLocaleString('en-IN')}
            </div>
            <p className="text-xs text-gray-500 mt-1">
              Outflow: ₹{initialSummary.bank_outflow.toLocaleString('en-IN')}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-gray-200 pb-3">
        <Button size="sm" variant={tab === 'ingest' ? 'default' : 'outline'} onClick={() => setTab('ingest')}>
          <Upload className="h-4 w-4 mr-1" /> Import External Data
        </Button>
        <Button size="sm" variant={tab === 'ledger' ? 'default' : 'outline'} onClick={() => setTab('ledger')}>
          <AlertTriangle className="h-4 w-4 mr-1" /> Audit Ledger ({initialEntries.length})
        </Button>
        <Button size="sm" variant={tab === 'vault' ? 'default' : 'outline'} onClick={() => setTab('vault')}>
          Document Vault ({initialDocuments.length})
        </Button>
        <Button size="sm" variant={tab === 'connectors' ? 'default' : 'outline'} onClick={() => setTab('connectors')}>
          <Plug className="h-4 w-4 mr-1" /> API Connectors (AA & GSP)
        </Button>
      </div>

      {tab === 'ingest' && (
        <Card>
          <CardHeader>
            <CardTitle>Ingest Data from {workspace.source_platform}</CardTitle>
            <CardDescription>
              Upload TallyPrime Daybook XML, Zoho/Busy/Excel CSVs, Bank Statement CSVs, or GSTR-1/2B JSON exports.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleImport} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">Import Format</label>
                  <select
                    value={format}
                    onChange={(e) => setFormat(e.target.value as 'tally_xml' | 'csv' | 'gst_json')}
                    className="w-full h-10 rounded-md border border-gray-300 bg-white px-3 text-sm"
                  >
                    <option value="tally_xml">TallyPrime / Tally.ERP 9 XML</option>
                    <option value="csv">Universal CSV (Zoho / Busy / Excel / Bank)</option>
                    <option value="gst_json">GST Portal JSON (GSTR-1 / GSTR-2B)</option>
                  </select>
                </div>
                {format === 'csv' && (
                  <div>
                    <label className="block text-xs font-medium mb-1">Default CSV Voucher Type</label>
                    <select
                      value={defaultVoucherType}
                      onChange={(e) =>
                        setDefaultVoucherType(e.target.value as NormalizedExternalEntry['voucher_type'])
                      }
                      className="w-full h-10 rounded-md border border-gray-300 bg-white px-3 text-sm"
                    >
                      <option value="sales">Sales Register</option>
                      <option value="purchase">Purchase Register</option>
                      <option value="bank_debit">Bank Statement</option>
                    </select>
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium mb-1">Select Export File</label>
                  <input
                    ref={fileRef}
                    type="file"
                    accept=".xml,.csv,.json,.txt"
                    onChange={handleFilePick}
                    className="w-full text-xs file:mr-2 file:rounded-md file:border-0 file:bg-blue-50 file:px-3 file:py-2 file:text-xs file:font-semibold file:text-blue-700"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setFormat('tally_xml')
                    setFileName('sample-tally-daybook.xml')
                    setRawContent(SAMPLE_TALLY_XML)
                  }}
                >
                  <Sparkles className="h-4 w-4 mr-1 text-blue-600" />
                  Load Sample Tally XML
                </Button>
              </div>

              <textarea
                rows={7}
                value={rawContent}
                onChange={(e) => setRawContent(e.target.value)}
                placeholder="Paste Tally XML, CSV rows, or GST JSON here, or choose a file above..."
                className="w-full rounded-md border border-gray-300 p-3 font-mono text-xs"
              />

              <Button type="submit" disabled={importing} className="bg-blue-600 hover:bg-blue-700 text-white">
                {importing ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Upload className="h-4 w-4 mr-2" />}
                {importing ? 'Parsing & Running Audit...' : 'Ingest & Run Audit Checks'}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      {tab === 'ledger' && (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Normalized Ledger & Automated Audit Flags</CardTitle>
              <CardDescription>
                Automatic GSTIN validation, weekend/high-value outlier detection, and TDS section checks.
              </CardDescription>
            </div>
            {initialEntries.length > 0 && (
              <Button size="sm" variant="outline" onClick={handleExportAuditCsv}>
                <Download className="h-4 w-4 mr-1" /> Export Audit CSV
              </Button>
            )}
          </CardHeader>
          <CardContent>
            {initialEntries.length === 0 ? (
              <p className="text-sm text-gray-500 py-8 text-center">
                No transactions imported yet. Use the Import External Data tab to ingest Tally XML, CSV, or GST JSON.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b text-left text-gray-500">
                      <th className="py-2 px-3">Date</th>
                      <th className="py-2 px-3">Type</th>
                      <th className="py-2 px-3">Ref</th>
                      <th className="py-2 px-3">Party / Narration</th>
                      <th className="py-2 px-3">Taxable</th>
                      <th className="py-2 px-3">GST</th>
                      <th className="py-2 px-3">Total</th>
                      <th className="py-2 px-3">Audit Flags</th>
                    </tr>
                  </thead>
                  <tbody>
                    {initialEntries.map((entry) => (
                      <tr key={entry.id} className="border-b last:border-0">
                        <td className="py-2 px-3">{entry.entry_date}</td>
                        <td className="py-2 px-3">
                          <Badge variant="outline">{entry.voucher_type}</Badge>
                        </td>
                        <td className="py-2 px-3 font-medium">{entry.reference_no}</td>
                        <td className="py-2 px-3">
                          <div>{entry.party_name}</div>
                          {entry.party_gstin && (
                            <div className="text-xs text-gray-500">{entry.party_gstin}</div>
                          )}
                        </td>
                        <td className="py-2 px-3">₹{entry.taxable_amount.toLocaleString('en-IN')}</td>
                        <td className="py-2 px-3">₹{entry.tax_amount.toLocaleString('en-IN')}</td>
                        <td className="py-2 px-3 font-semibold">₹{entry.total_amount.toLocaleString('en-IN')}</td>
                        <td className="py-2 px-3">
                          <div className="flex flex-wrap gap-1">
                            {entry.flags.length === 0 ? (
                              <Badge className="bg-emerald-100 text-emerald-800 text-xs">CLEAN</Badge>
                            ) : (
                              entry.flags.map((flag) => (
                                <Badge key={flag} variant="destructive" className="text-xs">{flag}</Badge>
                              ))
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {tab === 'vault' && (
        <DocumentVaultClient
          clientId={workspace.id}
          clientLabel={workspace.business_name}
          viewerRole="ca"
          initialDocuments={initialDocuments}
        />
      )}

      {tab === 'connectors' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">MasterGST / GSP Live Sync</CardTitle>
              <CardDescription>Direct GSTN pull for GSTR-1, GSTR-2B & IRP E-Invoicing</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex items-center gap-2">
                <CheckCircle2 className={`h-4 w-4 ${gspConfigured ? 'text-emerald-600' : 'text-amber-500'}`} />
                <span>
                  {gspConfigured
                    ? 'GSP credentials configured on server.'
                    : 'Set GSP_CLIENT_ID & GSP_CLIENT_SECRET in environment to enable live GSTN pull.'}
                </span>
              </div>
              <p className="text-xs text-gray-500">
                Until live GSP keys are added, CAs can upload GSTR-1 / GSTR-2B JSON exports directly in the Import tab.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Account Aggregator (Setu / Finvu)</CardTitle>
              <CardDescription>Consent-based Bank Statement & GSTN FIP pulls</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <p className="text-gray-600">
                Supports RBI-licensed AA consent handles to pull tamper-proof bank statements and 18 months of GST returns without PDF passwords.
              </p>
              <Badge variant="secondary">CSV & Tally XML Bridge Active Today</Badge>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  )
}
