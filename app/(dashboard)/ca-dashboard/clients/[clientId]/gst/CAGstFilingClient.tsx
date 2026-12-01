'use client'

import { useState } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/Input'
import { caFileGSTReturn, caResolveGSTAlert } from '@/lib/ca-portal-actions'
import type { GSTR1Record, GSTR3BRecord, GSTMismatchAlert } from '@/lib/gst-advanced-types'
import { CheckCircle2, AlertTriangle, Download, FileCheck2 } from 'lucide-react'

export function CAGstFilingClient({
  clientId,
  canFileReturns,
  initialGstr1,
  initialGstr3b,
  initialAlerts,
}: {
  clientId: string
  canFileReturns: boolean
  initialGstr1: GSTR1Record[]
  initialGstr3b: GSTR3BRecord[]
  initialAlerts: GSTMismatchAlert[]
}) {
  const [gstr1, setGstr1] = useState(initialGstr1)
  const [gstr3b, setGstr3b] = useState(initialGstr3b)
  const [alerts, setAlerts] = useState(initialAlerts)
  const [arnInputs, setArnInputs] = useState<Record<string, string>>({})
  const [noteInputs, setNoteInputs] = useState<Record<string, string>>({})
  const [busyId, setBusyId] = useState<string | null>(null)
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  const handleFileReturn = async (returnType: 'gstr1' | 'gstr3b', recordId: string) => {
    const arn = arnInputs[recordId]?.trim()
    if (!arn) {
      setFeedback({ type: 'err', text: 'Please enter the GST Portal ARN before marking filed.' })
      return
    }
    setBusyId(recordId)
    setFeedback(null)
    const res = await caFileGSTReturn({ clientId, returnType, recordId, arn })
    setBusyId(null)
    if (!res.success) {
      setFeedback({ type: 'err', text: res.error || 'Failed to file return' })
      return
    }
    const now = new Date().toISOString()
    if (returnType === 'gstr1') {
      setGstr1((prev) =>
        prev.map((r) =>
          r.id === recordId ? { ...r, preparation_status: 'filed', arn: arn.toUpperCase(), filed_at: now } : r
        )
      )
    } else {
      setGstr3b((prev) =>
        prev.map((r) =>
          r.id === recordId ? { ...r, preparation_status: 'filed', arn: arn.toUpperCase(), filed_at: now } : r
        )
      )
    }
    setFeedback({ type: 'ok', text: `${returnType.toUpperCase()} marked filed with ARN ${arn.toUpperCase()}.` })
  }

  const handleExportJson = (rec: GSTR1Record) => {
    const payload = {
      ret_period: rec.tax_period,
      financial_year: rec.financial_year,
      b2b: rec.b2b_invoices,
      b2cl: rec.b2cl_invoices,
      b2cs: rec.b2cs_summary,
      hsn: rec.hsn_summary,
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `GSTR1_${rec.tax_period}.json`
    a.click()
    URL.revokeObjectURL(url)
  }

  const handleResolveAlert = async (alertId: string) => {
    setBusyId(alertId)
    setFeedback(null)
    const notes = noteInputs[alertId] || 'Verified and reconciled against client books.'
    const res = await caResolveGSTAlert({ clientId, alertId, resolutionNotes: notes })
    setBusyId(null)
    if (!res.success) {
      setFeedback({ type: 'err', text: res.error || 'Failed to resolve alert' })
      return
    }
    setAlerts((prev) =>
      prev.map((a) => (a.id === alertId ? { ...a, status: 'resolved', resolution_notes: notes } : a))
    )
    setFeedback({ type: 'ok', text: 'Mismatch alert resolved and logged to CA Activity Log.' })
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

      {/* GSTR-1 Returns */}
      <Card>
        <CardHeader>
          <CardTitle>GSTR-1 (Outward Supplies)</CardTitle>
          <CardDescription>Export offline GSTN JSON or submit ARN once filed on the GST portal.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {gstr1.length === 0 ? (
            <p className="text-sm text-gray-500 py-4">No GSTR-1 records found for this client.</p>
          ) : (
            gstr1.map((rec) => (
              <div key={rec.id} className="p-4 border border-gray-200 rounded-lg flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">Period {rec.tax_period}</span>
                    <Badge variant={rec.preparation_status === 'filed' ? 'default' : 'secondary'}>
                      {rec.preparation_status.toUpperCase()}
                    </Badge>
                    <span className="text-xs text-gray-500">FY {rec.financial_year}</span>
                  </div>
                  <p className="text-sm text-gray-600">
                    B2B Invoices: {rec.b2b_invoice_count} • Taxable ₹{Number(rec.b2b_taxable_value || 0).toLocaleString('en-IN')} • Tax ₹{Number(rec.b2b_total_tax || 0).toLocaleString('en-IN')}
                  </p>
                  {rec.arn && (
                    <p className="text-xs text-emerald-700 font-medium">
                      ARN: {rec.arn} {rec.filed_at ? `• Filed ${new Date(rec.filed_at).toLocaleDateString()}` : ''}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="outline" onClick={() => handleExportJson(rec)}>
                    <Download className="h-4 w-4 mr-1" /> Export JSON
                  </Button>
                  {rec.preparation_status !== 'filed' && canFileReturns && (
                    <>
                      <Input
                        value={arnInputs[rec.id] || ''}
                        onChange={(e) => setArnInputs((prev) => ({ ...prev, [rec.id]: e.target.value }))}
                        placeholder="Enter ARN (e.g. AA271126001)"
                        className="w-48 h-9 text-xs"
                      />
                      <Button
                        size="sm"
                        disabled={busyId === rec.id}
                        onClick={() => handleFileReturn('gstr1', rec.id)}
                        className="bg-blue-600 hover:bg-blue-700 text-white"
                      >
                        <FileCheck2 className="h-4 w-4 mr-1" /> Mark Filed
                      </Button>
                    </>
                  )}
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* GSTR-3B Returns */}
      <Card>
        <CardHeader>
          <CardTitle>GSTR-3B (Monthly Tax & ITC Summary)</CardTitle>
          <CardDescription>Verify net tax liability vs eligible ITC and record portal ARN.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {gstr3b.length === 0 ? (
            <p className="text-sm text-gray-500 py-4">No GSTR-3B records found for this client.</p>
          ) : (
            gstr3b.map((rec) => (
              <div key={rec.id} className="p-4 border border-gray-200 rounded-lg flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">Period {rec.tax_period}</span>
                    <Badge variant={rec.preparation_status === 'filed' ? 'default' : 'secondary'}>
                      {rec.preparation_status.toUpperCase()}
                    </Badge>
                    <span className="text-xs text-gray-500">FY {rec.financial_year}</span>
                  </div>
                  <p className="text-sm text-gray-600">
                    Outward Tax: ₹{Number(rec.outward_tax_amount || 0).toLocaleString('en-IN')} • ITC Claimed: ₹{(Number(rec.itc_igst || 0) + Number(rec.itc_cgst || 0) + Number(rec.itc_sgst || 0)).toLocaleString('en-IN')} • Net Payable: ₹{Number(rec.total_tax_liability || 0).toLocaleString('en-IN')}
                  </p>
                  {rec.arn && (
                    <p className="text-xs text-emerald-700 font-medium">
                      ARN: {rec.arn} {rec.filed_at ? `• Filed ${new Date(rec.filed_at).toLocaleDateString()}` : ''}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {rec.preparation_status !== 'filed' && canFileReturns && (
                    <>
                      <Input
                        value={arnInputs[rec.id] || ''}
                        onChange={(e) => setArnInputs((prev) => ({ ...prev, [rec.id]: e.target.value }))}
                        placeholder="Enter ARN (e.g. AB271126002)"
                        className="w-48 h-9 text-xs"
                      />
                      <Button
                        size="sm"
                        disabled={busyId === rec.id}
                        onClick={() => handleFileReturn('gstr3b', rec.id)}
                        className="bg-blue-600 hover:bg-blue-700 text-white"
                      >
                        <FileCheck2 className="h-4 w-4 mr-1" /> Mark Filed
                      </Button>
                    </>
                  )}
                </div>
              </div>
            ))
          )}
        </CardContent>
      </Card>

      {/* Mismatch Alerts */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-red-600" />
            GST Mismatch & ITC Alerts
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {alerts.length === 0 ? (
            <p className="text-sm text-gray-500 py-4">No mismatch alerts for this client.</p>
          ) : (
            alerts.map((alert) => (
              <div key={alert.id} className="p-4 border border-gray-200 rounded-lg space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge variant={alert.severity === 'critical' ? 'destructive' : 'secondary'}>
                      {alert.severity.toUpperCase()}
                    </Badge>
                    <Badge variant="outline">{alert.alert_type}</Badge>
                    <Badge className={alert.status === 'resolved' ? 'bg-emerald-100 text-emerald-800' : ''}>
                      {alert.status.toUpperCase()}
                    </Badge>
                  </div>
                  {alert.reference_number && (
                    <span className="text-xs text-gray-500">Ref: {alert.reference_number}</span>
                  )}
                </div>
                <p className="text-sm font-medium">{alert.description}</p>
                {alert.recommended_action && (
                  <p className="text-xs text-gray-600">{alert.recommended_action}</p>
                )}
                {alert.status === 'open' ? (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Input
                      value={noteInputs[alert.id] || ''}
                      onChange={(e) => setNoteInputs((prev) => ({ ...prev, [alert.id]: e.target.value }))}
                      placeholder="CA resolution note..."
                      className="flex-1 min-w-[220px] h-9 text-xs"
                    />
                    <Button size="sm" variant="outline" disabled={busyId === alert.id} onClick={() => handleResolveAlert(alert.id)}>
                      <CheckCircle2 className="h-4 w-4 mr-1 text-emerald-600" /> Mark Resolved
                    </Button>
                  </div>
                ) : (
                  alert.resolution_notes && (
                    <p className="text-xs text-emerald-700">Resolution: {alert.resolution_notes}</p>
                  )
                )}
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  )
}
