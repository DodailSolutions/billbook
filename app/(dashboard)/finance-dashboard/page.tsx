import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getDashboardStats } from '../dashboard/actions'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import {
    IndianRupee,
    FileText,
    BookOpen,
    ShieldCheck,
    Receipt,
    Building2,
    Plus,
    TrendingUp,
    AlertCircle,
    FileCheck2,
} from 'lucide-react'

export const dynamic = 'force-dynamic'

function formatINR(amount: number) {
    return `₹${Math.round(amount).toLocaleString('en-IN')}`
}

export default async function FinanceDashboardPage() {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) redirect('/login')

    const stats = await getDashboardStats()

    return (
        <div className="min-h-screen bg-slate-50/50 p-4 sm:p-6 space-y-6">
            {/* Header Banner */}
            <div className="bg-gradient-to-r from-slate-900 via-emerald-950 to-teal-950 rounded-3xl p-6 sm:p-8 text-white shadow-lg relative overflow-hidden">
                <div className="relative z-10 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
                    <div>
                        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-emerald-200 text-xs font-semibold mb-3 border border-white/10">
                            <IndianRupee className="w-3.5 h-3.5 text-emerald-400" />
                            Finance &amp; Accounts Command Center
                        </div>
                        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                            Receivables, TDS &amp; Compliance Hub
                        </h1>
                        <p className="text-slate-300 text-sm mt-1 max-w-xl">
                            Manage tax invoices, proforma quotes, vendor TDS payouts, double-entry bookkeeping, and GST filings.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                        <Link href="/invoices/new?type=proforma">
                            <Button className="bg-white text-slate-900 hover:bg-slate-100 font-semibold shadow-sm text-xs gap-1.5 h-9">
                                <FileCheck2 className="w-4 h-4 text-emerald-600" />
                                New Quote / Proforma
                            </Button>
                        </Link>
                        <Link href="/invoices/new">
                            <Button className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold shadow-sm text-xs gap-1.5 h-9">
                                <Plus className="w-4 h-4" />
                                Create Tax Invoice
                            </Button>
                        </Link>
                    </div>
                </div>
            </div>

            {/* Key Finance KPIs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <Card className="border-slate-200/80 shadow-xs bg-white">
                    <CardContent className="p-5 flex items-center justify-between">
                        <div>
                            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Collected Revenue</p>
                            <p className="text-2xl font-bold text-emerald-700 mt-1">{formatINR(stats.totalRevenue)}</p>
                            <p className="text-xs text-slate-500 mt-0.5">{stats.paidInvoices} paid invoices</p>
                        </div>
                        <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                            <TrendingUp className="w-6 h-6" />
                        </div>
                    </CardContent>
                </Card>

                <Card className="border-slate-200/80 shadow-xs bg-white">
                    <CardContent className="p-5 flex items-center justify-between">
                        <div>
                            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Outstanding Receivables</p>
                            <p className="text-2xl font-bold text-amber-600 mt-1">{formatINR(stats.outstandingAmount)}</p>
                            <p className="text-xs text-slate-500 mt-0.5">{stats.pendingInvoices + stats.partialInvoices} open invoices</p>
                        </div>
                        <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
                            <AlertCircle className="w-6 h-6" />
                        </div>
                    </CardContent>
                </Card>

                <Card className="border-slate-200/80 shadow-xs bg-white">
                    <CardContent className="p-5 flex items-center justify-between">
                        <div>
                            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Total Expenses</p>
                            <p className="text-2xl font-bold text-rose-600 mt-1">{formatINR(stats.totalExpenses)}</p>
                            <p className="text-xs text-slate-500 mt-0.5">Recorded vendor &amp; opex</p>
                        </div>
                        <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center">
                            <Receipt className="w-6 h-6" />
                        </div>
                    </CardContent>
                </Card>

                <Card className="border-slate-200/80 shadow-xs bg-white">
                    <CardContent className="p-5 flex items-center justify-between">
                        <div>
                            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Net Position</p>
                            <p className="text-2xl font-bold text-slate-900 mt-1">{formatINR(stats.netProfit)}</p>
                            <p className="text-xs text-slate-500 mt-0.5">{stats.collectionRate}% collection rate</p>
                        </div>
                        <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center">
                            <IndianRupee className="w-6 h-6" />
                        </div>
                    </CardContent>
                </Card>
            </div>

            {/* Finance Workspaces */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <Card className="border-slate-200 shadow-xs bg-white">
                    <CardHeader className="pb-3">
                        <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mb-2">
                            <FileText className="w-5 h-5" />
                        </div>
                        <CardTitle className="text-base font-bold text-slate-900">Billing &amp; Receivables</CardTitle>
                        <CardDescription className="text-xs text-slate-500">
                            Issue Proforma Quotes, convert approved quotes to Tax Invoices, and send payment reminders.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-2 pt-0">
                        <Link href="/invoices/quotes" className="block p-2.5 rounded-xl hover:bg-slate-50 border border-slate-100 text-xs font-semibold text-slate-800">
                            Quotes &amp; Proforma Invoices →
                        </Link>
                        <Link href="/invoices" className="block p-2.5 rounded-xl hover:bg-slate-50 border border-slate-100 text-xs font-semibold text-slate-800">
                            All Tax Invoices →
                        </Link>
                        <Link href="/reminders" className="block p-2.5 rounded-xl hover:bg-slate-50 border border-slate-100 text-xs font-semibold text-slate-800">
                            Payment Reminders →
                        </Link>
                    </CardContent>
                </Card>

                <Card className="border-slate-200 shadow-xs bg-white">
                    <CardHeader className="pb-3">
                        <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-2">
                            <BookOpen className="w-5 h-5" />
                        </div>
                        <CardTitle className="text-base font-bold text-slate-900">Accounting &amp; GST</CardTitle>
                        <CardDescription className="text-xs text-slate-500">
                            Double-entry ledgers, Trial Balance, P&amp;L, GST Health checks, and Tally Prime exports.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-2 pt-0">
                        <Link href="/bookkeeping" className="block p-2.5 rounded-xl hover:bg-slate-50 border border-slate-100 text-xs font-semibold text-slate-800">
                            Bookkeeping &amp; Ledgers →
                        </Link>
                        <Link href="/gst-health" className="block p-2.5 rounded-xl hover:bg-slate-50 border border-slate-100 text-xs font-semibold text-slate-800">
                            GST Health &amp; Reconciliation →
                        </Link>
                        <Link href="/reports" className="block p-2.5 rounded-xl hover:bg-slate-50 border border-slate-100 text-xs font-semibold text-slate-800">
                            Financial &amp; GST Reports →
                        </Link>
                    </CardContent>
                </Card>

                <Card className="border-slate-200 shadow-xs bg-white">
                    <CardHeader className="pb-3">
                        <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center mb-2">
                            <Building2 className="w-5 h-5" />
                        </div>
                        <CardTitle className="text-base font-bold text-slate-900">Vendors, POs &amp; Event TDS</CardTitle>
                        <CardDescription className="text-xs text-slate-500">
                            Track vendor bills, purchase orders, and 194C/194J TDS deductions across events.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-2 pt-0">
                        <Link href="/events" className="block p-2.5 rounded-xl hover:bg-slate-50 border border-slate-100 text-xs font-semibold text-slate-800">
                            Event P&amp;L &amp; Vendor TDS →
                        </Link>
                        <Link href="/vendors" className="block p-2.5 rounded-xl hover:bg-slate-50 border border-slate-100 text-xs font-semibold text-slate-800">
                            Vendors Directory →
                        </Link>
                        <Link href="/expenses" className="block p-2.5 rounded-xl hover:bg-slate-50 border border-slate-100 text-xs font-semibold text-slate-800">
                            Expenses &amp; Bills →
                        </Link>
                    </CardContent>
                </Card>
            </div>
        </div>
    )
}
