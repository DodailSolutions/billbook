import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import {
    Plug,
    Bot,
    Mail,
    Video,
    Barcode,
    Sparkles,
    Smartphone,
    ShieldCheck,
    Wrench,
} from 'lucide-react'

export const dynamic = 'force-dynamic'

export default async function ItSystemsDashboardPage() {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) redirect('/login')

    return (
        <div className="min-h-screen bg-slate-50/50 p-4 sm:p-6 space-y-6">
            {/* Header Banner */}
            <div className="bg-gradient-to-r from-slate-900 via-slate-800 to-cyan-950 rounded-3xl p-6 sm:p-8 text-white shadow-lg relative overflow-hidden">
                <div className="relative z-10 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
                    <div>
                        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-cyan-200 text-xs font-semibold mb-3 border border-white/10">
                            <Wrench className="w-3.5 h-3.5 text-cyan-400" />
                            Technology, Systems &amp; Digital Support
                        </div>
                        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                            IT, Automation &amp; Integrations Console
                        </h1>
                        <p className="text-slate-300 text-sm mt-1 max-w-xl">
                            CRM &amp; Project Tracker implementation, AI automation, WhatsApp/SMTP bridges, and CCTV biometric streams.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                        <Link href="/integrations">
                            <Button className="bg-white text-slate-900 hover:bg-slate-100 font-semibold shadow-sm text-xs gap-1.5 h-9">
                                <Plug className="w-4 h-4 text-cyan-600" />
                                Manage Integrations
                            </Button>
                        </Link>
                        <Link href="/ai-accountant">
                            <Button className="bg-cyan-600 hover:bg-cyan-700 text-white font-semibold shadow-sm text-xs gap-1.5 h-9">
                                <Bot className="w-4 h-4" />
                                AI Automation Console
                            </Button>
                        </Link>
                    </div>
                </div>
            </div>

            {/* Systems Modules */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
                <Card className="border-slate-200 shadow-xs bg-white">
                    <CardHeader className="pb-3">
                        <div className="w-10 h-10 rounded-xl bg-cyan-50 text-cyan-600 flex items-center justify-center mb-2">
                            <Sparkles className="w-5 h-5" />
                        </div>
                        <CardTitle className="text-base font-bold text-slate-900">CRM &amp; Project Tracker</CardTitle>
                        <CardDescription className="text-xs text-slate-500">
                            Configure CRM pipelines, delivery stages, and Event BEO workflows.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-2 pt-0">
                        <Link href="/crm" className="block p-2.5 rounded-xl hover:bg-slate-50 border border-slate-100 text-xs font-semibold text-slate-800">
                            CRM Implementation →
                        </Link>
                        <Link href="/events" className="block p-2.5 rounded-xl hover:bg-slate-50 border border-slate-100 text-xs font-semibold text-slate-800">
                            Event Tracker &amp; BEOs →
                        </Link>
                    </CardContent>
                </Card>

                <Card className="border-slate-200 shadow-xs bg-white">
                    <CardHeader className="pb-3">
                        <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mb-2">
                            <Bot className="w-5 h-5" />
                        </div>
                        <CardTitle className="text-base font-bold text-slate-900">AI &amp; Automation</CardTitle>
                        <CardDescription className="text-xs text-slate-500">
                            AI Accountant copilot, AI proposal writer, and smart workflows.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-2 pt-0">
                        <Link href="/ai-accountant" className="block p-2.5 rounded-xl hover:bg-slate-50 border border-slate-100 text-xs font-semibold text-slate-800">
                            AI Accountant Copilot →
                        </Link>
                        <Link href="/proposals" className="block p-2.5 rounded-xl hover:bg-slate-50 border border-slate-100 text-xs font-semibold text-slate-800">
                            AI Proposal Engine →
                        </Link>
                    </CardContent>
                </Card>

                <Card className="border-slate-200 shadow-xs bg-white">
                    <CardHeader className="pb-3">
                        <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-2">
                            <Smartphone className="w-5 h-5" />
                        </div>
                        <CardTitle className="text-base font-bold text-slate-900">Messaging &amp; SMTP</CardTitle>
                        <CardDescription className="text-xs text-slate-500">
                            WhatsApp QR bridge, SMTP email templates, and client notifications.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-2 pt-0">
                        <Link href="/whatsapp-connect" className="block p-2.5 rounded-xl hover:bg-slate-50 border border-slate-100 text-xs font-semibold text-slate-800">
                            WhatsApp Connect Bridge →
                        </Link>
                        <Link href="/settings/email" className="block p-2.5 rounded-xl hover:bg-slate-50 border border-slate-100 text-xs font-semibold text-slate-800">
                            SMTP &amp; Email Templates →
                        </Link>
                    </CardContent>
                </Card>

                <Card className="border-slate-200 shadow-xs bg-white">
                    <CardHeader className="pb-3">
                        <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-2">
                            <Video className="w-5 h-5" />
                        </div>
                        <CardTitle className="text-base font-bold text-slate-900">Hardware &amp; Security</CardTitle>
                        <CardDescription className="text-xs text-slate-500">
                            CCTV biometric streams, barcode labels, and audit trail logs.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-2 pt-0">
                        <Link href="/payroll/attendance/cctv" className="block p-2.5 rounded-xl hover:bg-slate-50 border border-slate-100 text-xs font-semibold text-slate-800">
                            CCTV Vision &amp; Streams →
                        </Link>
                        <Link href="/settings/barcode" className="block p-2.5 rounded-xl hover:bg-slate-50 border border-slate-100 text-xs font-semibold text-slate-800">
                            Barcodes &amp; Asset Labels →
                        </Link>
                        <Link href="/audit-trail" className="block p-2.5 rounded-xl hover:bg-slate-50 border border-slate-100 text-xs font-semibold text-slate-800">
                            System Audit Trail →
                        </Link>
                    </CardContent>
                </Card>
            </div>
        </div>
    )
}
