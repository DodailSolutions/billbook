import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { getDashboardStats } from '../dashboard/actions'
import { getEventProjects } from '@/lib/event-actions'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import {
    Sparkles,
    TrendingUp,
    FileCheck2,
    Users,
    FileText,
    Plus,
    MessageSquare,
    CalendarDays,
    Target,
} from 'lucide-react'

export const dynamic = 'force-dynamic'

function formatINR(amount: number) {
    return `₹${Math.round(amount).toLocaleString('en-IN')}`
}

export default async function SalesMarketingDashboardPage() {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) redirect('/login')

    const [stats, events] = await Promise.all([
        getDashboardStats(),
        getEventProjects().catch(() => null),
    ])

    const activeEvents = events || []
    const pipelineEventValue = activeEvents.reduce((sum, e) => sum + (e.quotedRevenue || 0), 0)

    return (
        <div className="min-h-screen bg-slate-50/50 p-4 sm:p-6 space-y-6">
            {/* Header Banner */}
            <div className="bg-gradient-to-r from-slate-900 via-blue-950 to-indigo-950 rounded-3xl p-6 sm:p-8 text-white shadow-lg relative overflow-hidden">
                <div className="relative z-10 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
                    <div>
                        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-blue-200 text-xs font-semibold mb-3 border border-white/10">
                            <Sparkles className="w-3.5 h-3.5 text-blue-400" />
                            Sales &amp; Marketing Department
                        </div>
                        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                            Growth, Proposals &amp; Client Pipeline
                        </h1>
                        <p className="text-slate-300 text-sm mt-1 max-w-xl">
                            Built for Sales &amp; Marketing Head, Business Development Manager, Digital Marketing Manager, and Creative Leads.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                        <Link href="/crm">
                            <Button className="bg-white text-slate-900 hover:bg-slate-100 font-semibold shadow-sm text-xs gap-1.5 h-9">
                                <Target className="w-4 h-4 text-blue-600" />
                                Open CRM Pipeline
                            </Button>
                        </Link>
                        <Link href="/invoices/new?type=proforma">
                            <Button className="bg-blue-600 hover:bg-blue-700 text-white font-semibold shadow-sm text-xs gap-1.5 h-9">
                                <Plus className="w-4 h-4" />
                                New Quote / Proforma
                            </Button>
                        </Link>
                    </div>
                </div>
            </div>

            {/* Sales & Marketing KPIs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <Card className="border-slate-200/80 shadow-xs bg-white">
                    <CardContent className="p-5 flex items-center justify-between">
                        <div>
                            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Booked Revenue</p>
                            <p className="text-2xl font-bold text-blue-700 mt-1">{formatINR(stats.totalRevenue)}</p>
                            <p className="text-xs text-slate-500 mt-0.5">{stats.paidInvoices} closed invoices</p>
                        </div>
                        <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center">
                            <TrendingUp className="w-6 h-6" />
                        </div>
                    </CardContent>
                </Card>

                <Card className="border-slate-200/80 shadow-xs bg-white">
                    <CardContent className="p-5 flex items-center justify-between">
                        <div>
                            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Active Event Quotes</p>
                            <p className="text-2xl font-bold text-indigo-700 mt-1">{formatINR(pipelineEventValue)}</p>
                            <p className="text-xs text-slate-500 mt-0.5">{activeEvents.length} active events</p>
                        </div>
                        <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                            <CalendarDays className="w-6 h-6" />
                        </div>
                    </CardContent>
                </Card>

                <Card className="border-slate-200/80 shadow-xs bg-white">
                    <CardContent className="p-5 flex items-center justify-between">
                        <div>
                            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Avg Deal Size</p>
                            <p className="text-2xl font-bold text-emerald-700 mt-1">{formatINR(stats.avgInvoiceValue)}</p>
                            <p className="text-xs text-slate-500 mt-0.5">{stats.collectionRate}% conversion/collection</p>
                        </div>
                        <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                            <FileCheck2 className="w-6 h-6" />
                        </div>
                    </CardContent>
                </Card>

                <Card className="border-slate-200/80 shadow-xs bg-white">
                    <CardContent className="p-5 flex items-center justify-between">
                        <div>
                            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Top Accounts</p>
                            <p className="text-2xl font-bold text-slate-900 mt-1">{stats.topClients.length}</p>
                            <p className="text-xs text-slate-500 mt-0.5">Active corporate clients</p>
                        </div>
                        <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-700 flex items-center justify-center">
                            <Users className="w-6 h-6" />
                        </div>
                    </CardContent>
                </Card>
            </div>

            {/* Department Workspaces */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                <Card className="border-slate-200 shadow-xs bg-white">
                    <CardHeader className="pb-3">
                        <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mb-2">
                            <Sparkles className="w-5 h-5" />
                        </div>
                        <CardTitle className="text-base font-bold text-slate-900">Business Development &amp; CRM</CardTitle>
                        <CardDescription className="text-xs text-slate-500">
                            Manage leads, corporate B2B organizations, and deal stages.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-2 pt-0">
                        <Link href="/crm" className="block p-2.5 rounded-xl hover:bg-slate-50 border border-slate-100 text-xs font-semibold text-slate-800">
                            CRM &amp; Sales Pipeline →
                        </Link>
                        <Link href="/organizations" className="block p-2.5 rounded-xl hover:bg-slate-50 border border-slate-100 text-xs font-semibold text-slate-800">
                            Corporate Accounts (B2B) →
                        </Link>
                        <Link href="/customers" className="block p-2.5 rounded-xl hover:bg-slate-50 border border-slate-100 text-xs font-semibold text-slate-800">
                            Client Contacts Directory →
                        </Link>
                    </CardContent>
                </Card>

                <Card className="border-slate-200 shadow-xs bg-white">
                    <CardHeader className="pb-3">
                        <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-2">
                            <FileText className="w-5 h-5" />
                        </div>
                        <CardTitle className="text-base font-bold text-slate-900">Proposals &amp; Proforma Quotes</CardTitle>
                        <CardDescription className="text-xs text-slate-500">
                            Draft AI event proposals and issue Proforma Quotes for client sign-off.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-2 pt-0">
                        <Link href="/proposals" className="block p-2.5 rounded-xl hover:bg-slate-50 border border-slate-100 text-xs font-semibold text-slate-800">
                            Proposals &amp; RFPs →
                        </Link>
                        <Link href="/invoices/quotes" className="block p-2.5 rounded-xl hover:bg-slate-50 border border-slate-100 text-xs font-semibold text-slate-800">
                            Quotes &amp; Proforma Invoices →
                        </Link>
                        <Link href="/events" className="block p-2.5 rounded-xl hover:bg-slate-50 border border-slate-100 text-xs font-semibold text-slate-800">
                            Event &amp; BEO Hub →
                        </Link>
                    </CardContent>
                </Card>

                <Card className="border-slate-200 shadow-xs bg-white">
                    <CardHeader className="pb-3">
                        <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-2">
                            <MessageSquare className="w-5 h-5" />
                        </div>
                        <CardTitle className="text-base font-bold text-slate-900">Digital Marketing &amp; Outreach</CardTitle>
                        <CardDescription className="text-xs text-slate-500">
                            Run WhatsApp campaigns, follow-up reminders, and creative asset workflows.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-2 pt-0">
                        <Link href="/whatsapp-crm" className="block p-2.5 rounded-xl hover:bg-slate-50 border border-slate-100 text-xs font-semibold text-slate-800">
                            WhatsApp CRM Outreach →
                        </Link>
                        <Link href="/reminders" className="block p-2.5 rounded-xl hover:bg-slate-50 border border-slate-100 text-xs font-semibold text-slate-800">
                            Client Follow-up Reminders →
                        </Link>
                        <Link href="/analytics" className="block p-2.5 rounded-xl hover:bg-slate-50 border border-slate-100 text-xs font-semibold text-slate-800">
                            Revenue &amp; Growth Analytics →
                        </Link>
                    </CardContent>
                </Card>
            </div>
        </div>
    )
}
