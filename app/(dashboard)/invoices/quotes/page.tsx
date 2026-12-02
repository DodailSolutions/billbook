import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ArrowLeft, FileCheck2, Plus } from 'lucide-react'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { resolveUserPortalContext } from '@/lib/auth-routing'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { formatDate } from '@/lib/utils'
import { ConvertProformaButton } from './ConvertProformaButton'

export const dynamic = 'force-dynamic'

export default async function QuotesAndProformaPage() {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) redirect('/login')

    const portalCtx = await resolveUserPortalContext(supabase, user)
    const targetUserId = portalCtx.employerId || user.id
    const db = (portalCtx.employerId && process.env.SUPABASE_SERVICE_ROLE_KEY)
        ? await createAdminClient()
        : supabase

    let quotes: any[] = []
    let schemaNotice: string | null = null

    try {
        const { data, error } = await db
            .from('invoices')
            .select('id, invoice_number, invoice_date, proforma_valid_until, total, status, lifecycle_stage, customer:customers(name)')
            .eq('user_id', targetUserId)
            .eq('invoice_type', 'proforma')
            .order('created_at', { ascending: false })
            .limit(100)

        if (error) {
            schemaNotice = 'Proforma/Quote tracking requires the advanced invoice columns migration.'
        } else if (Array.isArray(data)) {
            quotes = data
        }
    } catch {
        schemaNotice = 'Proforma/Quote tracking requires the advanced invoice columns migration.'
    }

    return (
        <div className="max-w-6xl mx-auto p-4 md:p-6 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <Link href="/invoices">
                        <Button variant="ghost" size="sm" className="gap-1.5 text-slate-600 mb-1">
                            <ArrowLeft className="h-4 w-4" /> Invoices
                        </Button>
                    </Link>
                    <h1 className="text-2xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
                        <FileCheck2 className="h-6 w-6 text-indigo-600" />
                        Quotes &amp; Proforma Invoices
                    </h1>
                    <p className="text-xs text-slate-500 mt-0.5">
                        Send client estimates and proforma quotes, then convert approved quotes to GST Tax Invoices in 1 click.
                    </p>
                </div>
                <Link href="/invoices/new?type=proforma">
                    <Button className="gap-1.5 bg-indigo-600 hover:bg-indigo-700 text-white">
                        <Plus className="h-4 w-4" /> New Quote / Proforma
                    </Button>
                </Link>
            </div>

            {schemaNotice && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
                    {schemaNotice}
                </div>
            )}

            <Card>
                <CardHeader>
                    <CardTitle className="text-base">Active Quotes &amp; Proforma Invoices</CardTitle>
                    <CardDescription>
                        Non-tax estimates with optional validity dates. Converting creates a new sequential Tax Invoice.
                    </CardDescription>
                </CardHeader>
                <CardContent>
                    {quotes.length === 0 ? (
                        <div className="py-12 text-center space-y-3">
                            <p className="text-sm text-slate-500">No Quotes or Proforma Invoices created yet.</p>
                            <Link href="/invoices/new?type=proforma">
                                <Button size="sm" variant="outline" className="gap-1.5">
                                    <Plus className="h-4 w-4" /> Create Your First Quote / Proforma
                                </Button>
                            </Link>
                        </div>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs border-collapse">
                                <thead>
                                    <tr className="border-b border-slate-200 text-slate-500 uppercase">
                                        <th className="py-2.5 px-3">Quote / Proforma #</th>
                                        <th className="py-2.5 px-3">Customer</th>
                                        <th className="py-2.5 px-3">Date</th>
                                        <th className="py-2.5 px-3">Valid Until</th>
                                        <th className="py-2.5 px-3">Stage</th>
                                        <th className="py-2.5 px-3 text-right">Amount</th>
                                        <th className="py-2.5 px-3 text-right">Action</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {quotes.map((q) => {
                                        const isConverted = q.lifecycle_stage === 'converted'
                                        return (
                                            <tr key={q.id} className="hover:bg-slate-50">
                                                <td className="py-2.5 px-3 font-semibold text-indigo-600">
                                                    <Link href={`/invoices/${q.id}`}>{q.invoice_number}</Link>
                                                </td>
                                                <td className="py-2.5 px-3">{q.customer?.name || 'Customer'}</td>
                                                <td className="py-2.5 px-3">{formatDate(q.invoice_date)}</td>
                                                <td className="py-2.5 px-3">
                                                    {q.proforma_valid_until ? formatDate(q.proforma_valid_until) : '—'}
                                                </td>
                                                <td className="py-2.5 px-3">
                                                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                                        isConverted
                                                            ? 'bg-emerald-100 text-emerald-700'
                                                            : 'bg-indigo-100 text-indigo-700'
                                                    }`}>
                                                        {isConverted ? 'Converted' : 'Proforma / Quote'}
                                                    </span>
                                                </td>
                                                <td className="py-2.5 px-3 text-right font-semibold">
                                                    ₹{Number(q.total || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                </td>
                                                <td className="py-2.5 px-3 text-right">
                                                    {isConverted ? (
                                                        <Link href={`/invoices/${q.id}`} className="text-[11px] font-semibold text-slate-500 hover:underline">
                                                            View
                                                        </Link>
                                                    ) : (
                                                        <ConvertProformaButton proformaId={q.id} />
                                                    )}
                                                </td>
                                            </tr>
                                        )
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </CardContent>
            </Card>
        </div>
    )
}
