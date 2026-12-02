'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { 
    Briefcase, 
    Users, 
    FileText, 
    Package, 
    Activity, 
    Clock, 
    CheckCircle2, 
    AlertCircle, 
    Sparkles, 
    Plus, 
    TrendingUp, 
    ArrowRight,
    Coffee,
    CalendarCheck,
    CreditCard
} from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { getDailyMovementAudit, EmployeeDailyAudit } from '@/lib/cctv-attendance-actions'
import { getEmployees, getTodayWorkModeSummary, TodayWorkModeBreakdown } from '@/lib/payroll-actions'
import { getBusinessProfile } from '@/lib/business-profile-actions'
import { getEventProjects, type EventProjectRecord } from '@/lib/event-actions'
import { Employee } from '@/lib/payroll-types'

export default function ManagerDashboardPage() {
    const [employees, setEmployees] = useState<Employee[]>([])
    const [audits, setAudits] = useState<EmployeeDailyAudit[]>([])
    const [workModeSummary, setWorkModeSummary] = useState<TodayWorkModeBreakdown>({ wfhCount: 0, officeCount: 0, notPunchedInCount: 0, records: [] })
    const [businessType, setBusinessType] = useState<string>('services')
    const [eventProjects, setEventProjects] = useState<EventProjectRecord[]>([])
    const [loading, setLoading] = useState(true)

    const todayStr = new Date().toLocaleDateString('en-US', { 
        weekday: 'long', 
        year: 'numeric', 
        month: 'long', 
        day: 'numeric' 
    })

    useEffect(() => {
        async function loadManagerData() {
            setLoading(true)
            try {
                const [empData, auditData, modeData, bProfile, eventsData] = await Promise.all([
                    getEmployees(),
                    getDailyMovementAudit(),
                    getTodayWorkModeSummary(),
                    getBusinessProfile().catch(() => null),
                    getEventProjects().catch(() => null),
                ])
                setEmployees(empData.filter(e => e.status === 'active'))
                setAudits(auditData)
                setWorkModeSummary(modeData)
                if (bProfile?.businessType) {
                    setBusinessType(bProfile.businessType)
                }
                if (Array.isArray(eventsData)) {
                    setEventProjects(eventsData)
                }
            } catch (err) {
                console.error('Error loading manager dashboard:', err)
            } finally {
                setLoading(false)
            }
        }
        loadManagerData()
    }, [])

    const totalTeamCount = employees.length
    const onPremiseCount = audits.filter(a => a.status === 'incomplete' || (a.first_in && !a.last_out)).length
    const lateCount = audits.filter(a => a.is_late).length
    const fullDayCount = audits.filter(a => a.status === 'present').length

    return (
        <div className="min-h-screen bg-slate-50/50 p-6 space-y-6">
            {/* Header Banner */}
            <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-blue-950 rounded-3xl p-6 sm:p-8 text-white shadow-lg relative overflow-hidden">
                <div className="absolute right-0 top-0 w-96 h-96 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />
                <div className="relative z-10 flex flex-col md:flex-row md:items-center md:justify-between gap-6">
                    <div>
                        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-indigo-200 text-xs font-semibold backdrop-blur-md mb-3 border border-white/10">
                            <Briefcase className="w-3.5 h-3.5 text-indigo-400" />
                            Manager Operations & Oversight
                        </div>
                        <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                            Operations Command Center
                        </h1>
                        <p className="text-slate-300 text-sm mt-1 max-w-xl">
                            {todayStr} • Team attendance monitoring, live movement tracking, invoice operations, and inventory governance.
                        </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                        <Link href="/payroll/attendance/movements">
                            <Button className="bg-white text-slate-900 hover:bg-slate-100 font-semibold shadow-sm text-xs gap-1.5 h-9">
                                <Activity className="w-4 h-4 text-emerald-600" />
                                Team Movements Feed
                            </Button>
                        </Link>
                        {businessType === 'event_management' && (
                            <Link href="/events">
                                <Button className="bg-rose-600 hover:bg-rose-700 text-white font-semibold shadow-sm text-xs gap-1.5 h-9">
                                    <CalendarCheck className="w-4 h-4" />
                                    Events &amp; BEO Hub
                                </Button>
                            </Link>
                        )}
                        <Link href="/invoices/new">
                            <Button className="bg-indigo-600 hover:bg-indigo-700 text-white font-semibold shadow-sm text-xs gap-1.5 h-9">
                                <Plus className="w-4 h-4" />
                                Create Invoice
                            </Button>
                        </Link>
                    </div>
                </div>
            </div>

            {/* Quick Metrics */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <Card className="border-slate-200/80 shadow-xs bg-white">
                    <CardContent className="p-5 flex items-center justify-between">
                        <div>
                            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Total Team Members</p>
                            <p className="text-2xl font-bold text-slate-900 mt-1">{totalTeamCount}</p>
                            <p className="text-xs text-slate-500 mt-0.5">Assigned to team</p>
                        </div>
                        <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
                            <Users className="w-6 h-6" />
                        </div>
                    </CardContent>
                </Card>

                <Card className="border-slate-200/80 shadow-xs bg-white">
                    <CardContent className="p-5 flex items-center justify-between">
                        <div>
                            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">On Premise Today</p>
                            <p className="text-2xl font-bold text-emerald-600 mt-1">{onPremiseCount}</p>
                            <p className="text-xs text-emerald-600 font-medium mt-0.5">Live Camera Ingestion</p>
                        </div>
                        <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                            <Activity className="w-6 h-6" />
                        </div>
                    </CardContent>
                </Card>

                <Card className="border-slate-200/80 shadow-xs bg-white">
                    <CardContent className="p-5 flex items-center justify-between">
                        <div>
                            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Late Arrivals</p>
                            <p className="text-2xl font-bold text-amber-600 mt-1">{lateCount}</p>
                            <p className="text-xs text-slate-500 mt-0.5">Checked in past grace</p>
                        </div>
                        <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
                            <Clock className="w-6 h-6" />
                        </div>
                    </CardContent>
                </Card>

                <Card className="border-slate-200/80 shadow-xs bg-white">
                    <CardContent className="p-5 flex items-center justify-between">
                        <div>
                            <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Full Day Completed</p>
                            <p className="text-2xl font-bold text-blue-600 mt-1">{fullDayCount}</p>
                            <p className="text-xs text-slate-500 mt-0.5">&ge; 8.0 effective hours</p>
                        </div>
                        <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center">
                            <CheckCircle2 className="w-6 h-6" />
                        </div>
                    </CardContent>
                </Card>
            </div>

            {/* Active Event Projects & Crew Readiness (Event Management Vertical) */}
            {(businessType === 'event_management' || eventProjects.length > 0) && (
                <Card className="border-rose-200/80 shadow-xs bg-white">
                    <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                        <div>
                            <CardTitle className="text-base font-bold text-slate-900">
                                Active Event Projects &amp; Operations Readiness
                            </CardTitle>
                            <CardDescription className="text-xs text-slate-500">
                                Live events, BEO timelines, vendor commitments, and confirmed crew counts.
                            </CardDescription>
                        </div>
                        <Link href="/events" className="text-xs font-bold text-rose-600 hover:underline">
                            Open Events &amp; BEO Hub →
                        </Link>
                    </CardHeader>
                    <CardContent>
                        {eventProjects.length === 0 ? (
                            <p className="text-xs text-slate-500 py-2">
                                No saved event projects yet. Open Events &amp; BEO Hub to create or sync your first event.
                            </p>
                        ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                {eventProjects.slice(0, 4).map((evt) => (
                                    <div key={evt.id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70 space-y-1.5 text-xs">
                                        <div className="flex items-start justify-between gap-2">
                                            <div>
                                                <p className="font-bold text-slate-900">{evt.name}</p>
                                                <p className="text-[11px] text-slate-500">{evt.clientName} • {evt.venue}</p>
                                            </div>
                                            <span className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-semibold text-slate-700 shrink-0">
                                                {evt.startDate}
                                            </span>
                                        </div>
                                        <div className="flex items-center justify-between pt-1 text-[11px] text-slate-600">
                                            <span>{evt.vendors.length} vendors • {evt.crew.length} crew</span>
                                            <span className="font-bold text-emerald-700">₹{Math.round(evt.quotedRevenue).toLocaleString('en-IN')}</span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </CardContent>
                </Card>
            )}

            {/* Live WFH vs In-Office Breakdown */}
            <Card className="border-slate-200/80 shadow-xs bg-white">
                <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div>
                        <CardTitle className="text-base font-bold text-slate-900">
                            Today&apos;s Work Mode Breakdown (WFH vs In-Office)
                        </CardTitle>
                        <CardDescription className="text-xs text-slate-500">
                            Live attendance synced from employee virtual punches and EOD task summaries.
                        </CardDescription>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
                        <span className="px-3 py-1 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                            WFH: {workModeSummary.wfhCount}
                        </span>
                        <span className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                            In-Office: {workModeSummary.officeCount}
                        </span>
                        <span className="px-3 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200">
                            Not Punched In: {workModeSummary.notPunchedInCount}
                        </span>
                    </div>
                </CardHeader>
                <CardContent>
                    {workModeSummary.records.length === 0 ? (
                        <p className="text-xs text-slate-500 py-2">
                            No employee punches recorded yet today.
                        </p>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-xs border-collapse">
                                <thead>
                                    <tr className="border-b border-slate-200 text-slate-500 font-semibold uppercase tracking-wider">
                                        <th className="py-2.5 px-3">Employee</th>
                                        <th className="py-2.5 px-3">Mode</th>
                                        <th className="py-2.5 px-3">Check-In</th>
                                        <th className="py-2.5 px-3">Check-Out</th>
                                        <th className="py-2.5 px-3">IP</th>
                                        <th className="py-2.5 px-3">EOD Summary</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {workModeSummary.records.map((rec) => (
                                        <tr key={rec.employeeId} className="hover:bg-slate-50/70">
                                            <td className="py-2.5 px-3 font-semibold text-slate-900">
                                                {rec.name} <span className="text-slate-400 font-normal">({rec.employeeCode})</span>
                                            </td>
                                            <td className="py-2.5 px-3">
                                                <span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                                    rec.workMode === 'wfh'
                                                        ? 'bg-blue-100 text-blue-700'
                                                        : 'bg-emerald-100 text-emerald-700'
                                                }`}>
                                                    {rec.workMode === 'wfh' ? 'WFH' : 'In-Office'}
                                                </span>
                                            </td>
                                            <td className="py-2.5 px-3 text-slate-700">{rec.checkIn || '—'}</td>
                                            <td className="py-2.5 px-3 text-slate-700">{rec.checkOut || 'Active'}</td>
                                            <td className="py-2.5 px-3 font-mono text-[11px] text-slate-500">{rec.ip || '—'}</td>
                                            <td className="py-2.5 px-3 text-slate-600">{rec.eodSummary || '—'}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </CardContent>
            </Card>

            {/* Manager Modules */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {/* Team Attendance Card */}
                <Card className="border-slate-200 shadow-xs bg-white flex flex-col justify-between">
                    <CardHeader className="pb-3">
                        <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-2">
                            <Activity className="w-5 h-5" />
                        </div>
                        <CardTitle className="text-base font-bold text-slate-900">
                            Team Attendance & Transit
                        </CardTitle>
                        <CardDescription className="text-xs text-slate-500">
                            Inspect real-time arrivals, coffee breaks, and departure times.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-2 pt-0">
                        <Link href="/payroll/attendance/movements" className="block p-2.5 rounded-xl hover:bg-slate-50 border border-slate-100 transition-colors">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold text-slate-800">Daily Movements Audit</span>
                                <span className="text-xs text-slate-400">→</span>
                            </div>
                        </Link>
                        <Link href="/payroll/attendance" className="block p-2.5 rounded-xl hover:bg-slate-50 border border-slate-100 transition-colors">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold text-slate-800">Monthly Attendance Grid</span>
                                <span className="text-xs text-slate-400">→</span>
                            </div>
                        </Link>
                        <Link href="/payroll/leaves" className="block p-2.5 rounded-xl hover:bg-slate-50 border border-slate-100 transition-colors">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold text-slate-800">Review Leave Requests</span>
                                <span className="text-xs text-slate-400">→</span>
                            </div>
                        </Link>
                    </CardContent>
                </Card>

                {/* Sales & Billing Card */}
                <Card className="border-slate-200 shadow-xs bg-white flex flex-col justify-between">
                    <CardHeader className="pb-3">
                        <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mb-2">
                            <FileText className="w-5 h-5" />
                        </div>
                        <CardTitle className="text-base font-bold text-slate-900">
                            Invoicing & Customers
                        </CardTitle>
                        <CardDescription className="text-xs text-slate-500">
                            Monitor customer receivables, draft invoices, and GST compliance.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-2 pt-0">
                        <Link href="/invoices" className="block p-2.5 rounded-xl hover:bg-slate-50 border border-slate-100 transition-colors">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold text-slate-800">Invoices & Receivables</span>
                                <span className="text-xs text-slate-400">→</span>
                            </div>
                        </Link>
                        <Link href="/customers" className="block p-2.5 rounded-xl hover:bg-slate-50 border border-slate-100 transition-colors">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold text-slate-800">Customer Directory</span>
                                <span className="text-xs text-slate-400">→</span>
                            </div>
                        </Link>
                        <Link href="/crm" className="block p-2.5 rounded-xl hover:bg-slate-50 border border-slate-100 transition-colors">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold text-slate-800">CRM & Deal Pipeline</span>
                                <span className="text-xs text-slate-400">→</span>
                            </div>
                        </Link>
                    </CardContent>
                </Card>

                {/* Inventory & Operations */}
                <Card className="border-slate-200 shadow-xs bg-white flex flex-col justify-between">
                    <CardHeader className="pb-3">
                        <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center mb-2">
                            <Package className="w-5 h-5" />
                        </div>
                        <CardTitle className="text-base font-bold text-slate-900">
                            Stock & Inventory
                        </CardTitle>
                        <CardDescription className="text-xs text-slate-500">
                            Warehouse stock levels, purchase orders, and vendor supplies.
                        </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-2 pt-0">
                        <Link href="/inventory" className="block p-2.5 rounded-xl hover:bg-slate-50 border border-slate-100 transition-colors">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold text-slate-800">Inventory Stock Levels</span>
                                <span className="text-xs text-slate-400">→</span>
                            </div>
                        </Link>
                        <Link href="/purchase-orders" className="block p-2.5 rounded-xl hover:bg-slate-50 border border-slate-100 transition-colors">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold text-slate-800">Purchase Orders (PO)</span>
                                <span className="text-xs text-slate-400">→</span>
                            </div>
                        </Link>
                        <Link href="/vendors" className="block p-2.5 rounded-xl hover:bg-slate-50 border border-slate-100 transition-colors">
                            <div className="flex items-center justify-between">
                                <span className="text-xs font-semibold text-slate-800">Vendor Directory</span>
                                <span className="text-xs text-slate-400">→</span>
                            </div>
                        </Link>
                    </CardContent>
                </Card>
            </div>

            {/* Team Presence Feed */}
            <Card className="border-slate-200 shadow-xs bg-white">
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                    <div>
                        <CardTitle className="text-base font-bold text-slate-900">Today's Team Presence</CardTitle>
                        <CardDescription className="text-xs text-slate-500">
                            Live attendance detections streamed from office entry cameras.
                        </CardDescription>
                    </div>
                    <Link href="/payroll/attendance/movements">
                        <Button variant="outline" size="sm" className="text-xs border-slate-200 text-slate-700">
                            View All →
                        </Button>
                    </Link>
                </CardHeader>
                <CardContent className="pt-2">
                    {loading ? (
                        <div className="py-8 text-center text-slate-400 text-xs">
                            Loading presence logs...
                        </div>
                    ) : audits.length === 0 ? (
                        <div className="py-8 text-center text-slate-400 text-xs">
                            No team movements recorded yet today.
                        </div>
                    ) : (
                        <div className="divide-y divide-slate-100">
                            {audits.slice(0, 6).map((item) => (
                                <div key={item.employee_id} className="py-3 flex items-center justify-between">
                                    <div className="flex items-center gap-3">
                                        <div className="w-8 h-8 rounded-full bg-slate-100 text-slate-700 font-bold flex items-center justify-center text-xs">
                                            {item.employee_name.charAt(0)}
                                        </div>
                                        <div>
                                            <p className="text-xs font-semibold text-slate-900">{item.employee_name}</p>
                                            <p className="text-[11px] text-slate-400">{item.employee_code} • {item.department}</p>
                                        </div>
                                    </div>

                                    <div className="flex items-center gap-4 text-xs font-mono">
                                        <div>
                                            <span className="text-slate-400 text-[10px] block font-sans">Arrival</span>
                                            <span className="font-semibold text-slate-800">
                                                {item.first_in ? new Date(item.first_in).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '-'}
                                            </span>
                                        </div>

                                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold capitalize font-sans ${
                                            item.status === 'present' 
                                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' 
                                                : item.status === 'incomplete'
                                                ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                                : 'bg-slate-100 text-slate-500'
                                        }`}>
                                            {item.status.replace('_', ' ')}
                                        </span>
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
