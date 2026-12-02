'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { getEmployeePortalData, getTodayEmployeePunch, recordEmployeePunch, getHrPolicy, type OrgHrPolicy } from '@/lib/payroll-actions'
import { getBusinessProfile } from '@/lib/business-profile-actions'
import { getEmployeeEventCallSheets, type EmployeeCallSheetSummary } from '@/lib/event-actions'
import { Employee, EmployeeLeaveBalance } from '@/lib/payroll-types'
import { Card, CardContent } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { 
    Calendar, 
    User, 
    FileText, 
    Plane, 
    Briefcase, 
    Landmark, 
    Percent, 
    IndianRupee, 
    CheckCircle2, 
    Clock, 
    BookOpen, 
    Coffee, 
    Sparkles,
    ShieldCheck
} from 'lucide-react'

export default function EmployeeDashboard() {
    const [employee, setEmployee] = useState<Employee | null>(null)
    const [attendanceStats, setAttendanceStats] = useState({ present: 0, absent: 0, halfDay: 0, total: 0 })
    const [leaveBalances, setLeaveBalances] = useState<EmployeeLeaveBalance[]>([])
    const [businessType, setBusinessType] = useState<string>('standard')
    const [orgPolicy, setOrgPolicy] = useState<OrgHrPolicy | null>(null)
    const [eventCallSheets, setEventCallSheets] = useState<EmployeeCallSheetSummary[]>([])
    const [loading, setLoading] = useState(true)

    // Interactive Check-In & Timeclock State
    const [currentTime, setCurrentTime] = useState('')
    const [checkedInTime, setCheckedInTime] = useState<string | null>(null)
    const [breakStartTime, setBreakStartTime] = useState<string | null>(null)
    const [checkedOutTime, setCheckedOutTime] = useState<string | null>(null)
    const [workMode, setWorkMode] = useState<'office' | 'wfh'>('office')
    const [eodSummary, setEodSummary] = useState('')
    const [punchSyncStatus, setPunchSyncStatus] = useState<string | null>(null)

    useEffect(() => {
        const fetchData = async () => {
            try {
                const [data, profile, todayPunch, hrPolicy, callSheets] = await Promise.all([
                    getEmployeePortalData(),
                    getBusinessProfile().catch(() => null),
                    getTodayEmployeePunch().catch(() => null),
                    getHrPolicy().catch(() => null),
                    getEmployeeEventCallSheets().catch(() => []),
                ])
                setEmployee(data.employee)
                setAttendanceStats(data.attendanceStats)
                setLeaveBalances(data.leaveBalances)
                if (profile?.businessType) {
                    setBusinessType(profile.businessType)
                }
                if (hrPolicy) {
                    setOrgPolicy(hrPolicy)
                }
                if (Array.isArray(callSheets)) {
                    setEventCallSheets(callSheets)
                }
                if (todayPunch) {
                    setCheckedInTime(todayPunch.checkIn)
                    setBreakStartTime(todayPunch.breakStart)
                    setCheckedOutTime(todayPunch.checkOut)
                    setWorkMode(todayPunch.workMode)
                    if (todayPunch.eodSummary) setEodSummary(todayPunch.eodSummary)
                    if (todayPunch.ip) setPunchSyncStatus(`Synced • IP ${todayPunch.ip}`)
                }
            } catch (err) {
                console.error(err)
            } finally {
                setLoading(false)
            }
        }
        fetchData()

        // Hydrate from localStorage if no server punch yet
        const todayKey = `billbook:timeclock:${new Date().toISOString().slice(0, 10)}`
        try {
            const saved = localStorage.getItem(todayKey)
            if (saved) {
                const parsed = JSON.parse(saved)
                setCheckedInTime(prev => prev ?? (parsed.in || null))
                setBreakStartTime(prev => prev ?? (parsed.break || null))
                setCheckedOutTime(prev => prev ?? (parsed.out || null))
                if (parsed.mode) setWorkMode(parsed.mode)
            }
        } catch {}

        const timer = setInterval(() => {
            setCurrentTime(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }))
        }, 1000)
        return () => clearInterval(timer)
    }, [])

    const persistTimeclock = async (inT: string | null, brkT: string | null, outT: string | null, mode: 'office' | 'wfh', summary?: string) => {
        const todayKey = `billbook:timeclock:${new Date().toISOString().slice(0, 10)}`
        try {
            localStorage.setItem(todayKey, JSON.stringify({ in: inT, break: brkT, out: outT, mode }))
        } catch {}
        const res = await recordEmployeePunch({
            workMode: mode,
            checkIn: inT,
            breakStart: brkT,
            checkOut: outT,
            eodSummary: summary ?? eodSummary,
        })
        if (res.success) {
            setPunchSyncStatus(`Synced • IP ${res.ip || 'recorded'}`)
        }
    }

    const handlePunchIn = async () => {
        const nowStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        setCheckedInTime(nowStr)
        setCheckedOutTime(null)
        setBreakStartTime(null)
        await persistTimeclock(nowStr, null, null, workMode)
    }

    const handlePunchOut = async () => {
        const nowStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        setCheckedOutTime(nowStr)
        setBreakStartTime(null)
        await persistTimeclock(checkedInTime, null, nowStr, workMode, eodSummary)
    }

    const handleToggleBreak = async () => {
        const nowStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        if (!breakStartTime) {
            setBreakStartTime(nowStr)
            await persistTimeclock(checkedInTime, nowStr, checkedOutTime, workMode)
        } else {
            setBreakStartTime(null)
            await persistTimeclock(checkedInTime, null, checkedOutTime, workMode)
        }
    }

    if (loading) {
        return (
            <div className="flex justify-center items-center py-24">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600" />
            </div>
        )
    }

    if (!employee) {
        return (
            <Card className="max-w-2xl mx-auto border-gray-100 shadow-sm mt-8">
                <CardContent className="p-8 text-center space-y-4">
                    <p className="text-sm font-semibold text-rose-600 bg-rose-50 px-4 py-2 rounded-full w-fit mx-auto">
                        Profile Mismatch
                    </p>
                    <h3 className="text-xl font-bold text-gray-900">Employee Record Not Linked</h3>
                    <p className="text-xs text-gray-500 max-w-md mx-auto leading-relaxed">
                        Your user account has not been linked to an employee profile. Please ask your administrator/employer to link this email to your employee profile in the Employee Directory.
                    </p>
                </CardContent>
            </Card>
        )
    }

    const sal = employee.salary_structure

    return (
        <div className="space-y-6">
            {/* Greeting Header & Live Timeclock */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-linear-to-r from-blue-900 via-indigo-900 to-slate-900 rounded-3xl p-6 sm:p-8 text-white shadow-lg">
                <div>
                    <div className="flex items-center gap-2 mb-2">
                        <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-white/10 backdrop-blur-md border border-white/20 text-indigo-200">
                            {employee.department || 'Operations'}
                        </span>
                        <span className="text-xs text-indigo-200">• ID: {employee.employee_code}</span>
                    </div>
                    <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
                        Welcome back, {employee.name}!
                    </h2>
                    <p className="text-xs sm:text-sm text-indigo-200 mt-1">
                        Track your daily presence, view commission payouts, apply for leaves, and download payslips.
                    </p>
                </div>

                {/* Touchless Virtual Clock Card */}
                <div className="bg-white/10 backdrop-blur-md border border-white/20 rounded-2xl p-4 sm:p-5 text-center space-y-3 min-w-[260px]">
                    <div className="flex items-center justify-between text-xs text-indigo-200 border-b border-white/10 pb-2">
                        <span className="flex items-center gap-1.5 font-semibold">
                            <Clock className="w-3.5 h-3.5 text-emerald-400" />
                            {currentTime || '09:30 AM'}
                        </span>
                        <button
                            type="button"
                            onClick={() => {
                                const nextMode = workMode === 'office' ? 'wfh' : 'office'
                                setWorkMode(nextMode)
                                persistTimeclock(checkedInTime, breakStartTime, checkedOutTime, nextMode)
                            }}
                            className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white/20 hover:bg-white/30 text-white transition-colors cursor-pointer"
                            title="Click to switch between Office and WFH"
                        >
                            {workMode === 'office' ? '🏢 Office' : '🏠 WFH'}
                        </button>
                    </div>

                    <div className="text-xs space-y-1">
                        {checkedInTime ? (
                            <div className="space-y-0.5">
                                <p className="font-bold text-emerald-300">
                                    Punch In: {checkedInTime}
                                </p>
                                {breakStartTime && (
                                    <p className="text-amber-300 font-semibold text-[11px]">
                                        ☕ On Break since {breakStartTime}
                                    </p>
                                )}
                                {checkedOutTime && (
                                    <p className="text-indigo-200 font-semibold text-[11px]">
                                        Punch Out: {checkedOutTime}
                                    </p>
                                )}
                            </div>
                        ) : (
                            <p className="text-amber-300 font-semibold">Not Checked In Today</p>
                        )}
                    </div>

                    {/* Clock Actions */}
                    <div className="flex flex-col gap-1.5 pt-1">
                        {checkedInTime && !checkedOutTime && (
                            <input
                                type="text"
                                value={eodSummary}
                                onChange={(e) => setEodSummary(e.target.value)}
                                placeholder="Daily task / EOD summary..."
                                className="w-full px-2.5 py-1.5 rounded-lg bg-white/15 border border-white/20 text-[11px] text-white placeholder:text-indigo-200/80 focus:outline-none focus:ring-1 focus:ring-white/40"
                            />
                        )}
                        {!checkedInTime ? (
                            <Button
                                size="sm"
                                onClick={handlePunchIn}
                                className="w-full text-xs h-8 font-semibold bg-emerald-500 hover:bg-emerald-600 text-white"
                            >
                                <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Punch In (Check-In)
                            </Button>
                        ) : !checkedOutTime ? (
                            <div className="grid grid-cols-2 gap-1.5">
                                <Button
                                    size="sm"
                                    onClick={handleToggleBreak}
                                    variant="ghost"
                                    className="text-xs h-8 font-semibold border border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                                >
                                    <Coffee className="w-3.5 h-3.5 mr-1" /> {breakStartTime ? 'End Break' : 'Take Break'}
                                </Button>
                                <Button
                                    size="sm"
                                    onClick={handlePunchOut}
                                    className="text-xs h-8 font-semibold bg-amber-500 hover:bg-amber-600 text-slate-950"
                                >
                                    Punch Out
                                </Button>
                            </div>
                        ) : (
                            <Button
                                size="sm"
                                onClick={handlePunchIn}
                                className="w-full text-xs h-8 font-semibold bg-indigo-500 hover:bg-indigo-600 text-white"
                            >
                                Re-Punch / Overtime In
                            </Button>
                        )}
                        {punchSyncStatus && (
                            <p className="text-[10px] text-emerald-200/90 font-medium">{punchSyncStatus}</p>
                        )}
                    </div>
                </div>
            </div>

            {/* Vertical-Aware Role Workspace Card */}
            {(() => {
                const verticalGuides: Record<string, { badge: string; title: string; subtitle: string; items: string[] }> = {
                    event_management: {
                        badge: 'Event & MICE Crew',
                        title: 'Event Call-Sheets & On-Site Readiness',
                        subtitle: 'Coordinate venue load-in, BEO timelines, and shift confirmations.',
                        items: ['Check today’s BEO run-of-show & call times with your Event Lead', 'Log on-site attendance punch-in before venue handover', 'Submit travel/per-diem or regularization via Leaves & Requests']
                    },
                    software_it: {
                        badge: 'Software & IT Team',
                        title: 'Sprint Deliverables & Billable Hours',
                        subtitle: 'Keep daily punch-ins synced with project milestones and client SLAs.',
                        items: ['Switch between Office & WFH mode on your virtual clock above', 'Track sprint progress and closed deal commissions', 'Review HR hybrid/remote guidelines in the handbook below']
                    },
                    digital_marketing: {
                        badge: 'Digital Marketing Agency',
                        title: 'Campaign Retainers & Client Deliverables',
                        subtitle: 'Stay aligned on monthly client deliverables, ad budgets, and RM commissions.',
                        items: ['Track closed retainer commissions in Commissions & Payouts', 'Use WFH/Office mode toggle for daily attendance', 'Coordinate client approvals with your Relationship Manager']
                    },
                    retail: {
                        badge: 'Retail & Counter Staff',
                        title: 'Store Shift & Counter Operations',
                        subtitle: 'Clock in at shift start and keep breaks & attendance accurate for payroll.',
                        items: ['Punch in at counter opening and log breaks accurately', 'Apply for shift swaps or leave in My Leaves', 'Download monthly payslips from My Payslips']
                    },
                    salon_spa: {
                        badge: 'Salon & Wellness',
                        title: 'Stylist Schedule & Service Splits',
                        subtitle: 'Track daily attendance and service commission payouts.',
                        items: ['Punch in before your first client appointment', 'Check service commission payouts in Commissions & Payouts', 'Submit leave requests 48 hours ahead']
                    },
                }
                const guide = verticalGuides[businessType] || {
                    badge: 'Workforce Self-Service',
                    title: 'Daily Shift, Attendance & Payroll Sync',
                    subtitle: 'Your check-ins, leaves, and approved payouts sync directly with monthly payroll.',
                    items: ['Use the Office / WFH toggle above before punching in', 'Submit leave or attendance regularization requests in My Leaves', 'Download verified monthly payslips in My Payslips']
                }
                return (
                    <Card className="border-indigo-100 bg-linear-to-r from-indigo-50/70 via-white to-blue-50/60 shadow-2xs">
                        <CardContent className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                            <div className="space-y-1.5">
                                <span className="inline-block text-[10px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-indigo-100 text-indigo-700">
                                    {guide.badge}
                                </span>
                                <h3 className="text-base font-bold text-gray-900">{guide.title}</h3>
                                <p className="text-xs text-gray-600">{guide.subtitle}</p>
                            </div>
                            <ul className="space-y-1 text-xs text-gray-700 md:max-w-md">
                                {guide.items.map(item => (
                                    <li key={item} className="flex items-start gap-2">
                                        <CheckCircle2 className="w-3.5 h-3.5 text-indigo-600 shrink-0 mt-0.5" />
                                        <span>{item}</span>
                                    </li>
                                ))}
                            </ul>
                        </CardContent>
                    </Card>
                )
            })()}

            {/* Live Event Crew Call-Sheets (Event Management Vertical) */}
            {(businessType === 'event_management' || eventCallSheets.length > 0) && (
                <Card className="border-rose-200/80 bg-white shadow-sm">
                    <CardContent className="p-5 space-y-3">
                        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                            <div>
                                <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                                    Live Event Assignments
                                </span>
                                <h3 className="font-bold text-sm text-gray-900 mt-1">Upcoming Event Call-Sheets &amp; Run-of-Show</h3>
                            </div>
                            <span className="text-xs font-semibold text-slate-500">
                                {eventCallSheets.length} active {eventCallSheets.length === 1 ? 'event' : 'events'}
                            </span>
                        </div>
                        {eventCallSheets.length === 0 ? (
                            <p className="text-xs text-slate-500">
                                No active event call-sheets published yet. Your Event Manager can add events &amp; crew call times in the Events &amp; BEO Hub.
                            </p>
                        ) : (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                {eventCallSheets.slice(0, 4).map((evt) => (
                                    <div key={evt.eventId} className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/70 space-y-2 text-xs">
                                        <div className="flex items-start justify-between gap-2">
                                            <div>
                                                <p className="font-bold text-slate-900">{evt.eventName}</p>
                                                <p className="text-[11px] text-slate-500">{evt.clientName} • {evt.venue}</p>
                                            </div>
                                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700 shrink-0">
                                                {evt.startDate}
                                            </span>
                                        </div>
                                        {evt.crew.length > 0 && (
                                            <div className="pt-1 border-t border-slate-200/60 space-y-1">
                                                <p className="text-[10px] font-bold uppercase text-slate-400">Crew Call Times</p>
                                                {evt.crew.slice(0, 3).map((c) => (
                                                    <div key={c.id} className="flex items-center justify-between text-[11px]">
                                                        <span className="font-medium text-slate-700">{c.name} ({c.role})</span>
                                                        <span className="font-bold text-indigo-700">{c.callTime}</span>
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}
                    </CardContent>
                </Card>
            )}

            {/* Quick Action Hub: Leaves, Payslips, Commissions */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <Link href="/employee/commissions" className="block min-w-0">
                    <Button variant="outline" className="w-full min-w-0 whitespace-normal justify-between p-5 h-auto border-emerald-200 bg-emerald-50/40 hover:bg-emerald-100/60 rounded-2xl group transition-all shadow-2xs">
                        <div className="flex items-center gap-3 min-w-0">
                            <div className="p-2.5 bg-emerald-600 text-white rounded-xl shrink-0">
                                <IndianRupee className="h-5 w-5" />
                            </div>
                            <div className="text-left min-w-0">
                                <span className="text-[10px] font-bold text-emerald-700 uppercase block">Sales & Marketing</span>
                                <h4 className="font-bold text-sm text-emerald-950">Commissions & Payouts</h4>
                                <p className="text-[10px] text-emerald-700 font-normal">Deal % calculator & weekly ledger</p>
                            </div>
                        </div>
                        <span className="text-lg font-bold text-emerald-700 shrink-0 ml-2 transition-transform group-hover:translate-x-1">→</span>
                    </Button>
                </Link>

                <Link href="/employee/leaves" className="block min-w-0">
                    <Button variant="outline" className="w-full min-w-0 whitespace-normal justify-between p-5 h-auto border-blue-200 bg-blue-50/40 hover:bg-blue-100/60 rounded-2xl group transition-all shadow-2xs">
                        <div className="flex items-center gap-3 min-w-0">
                            <div className="p-2.5 bg-blue-600 text-white rounded-xl shrink-0">
                                <Plane className="h-5 w-5" />
                            </div>
                            <div className="text-left min-w-0">
                                <span className="text-[10px] font-bold text-blue-700 uppercase block">Time Off</span>
                                <h4 className="font-bold text-sm text-blue-950">Leaves Self-Service</h4>
                                <p className="text-[10px] text-blue-700 font-normal">Apply leave, balance tracker</p>
                            </div>
                        </div>
                        <span className="text-lg font-bold text-blue-600 shrink-0 ml-2 transition-transform group-hover:translate-x-1">→</span>
                    </Button>
                </Link>

                <Link href="/employee/payslips" className="block min-w-0">
                    <Button variant="outline" className="w-full min-w-0 whitespace-normal justify-between p-5 h-auto border-indigo-200 bg-indigo-50/40 hover:bg-indigo-100/60 rounded-2xl group transition-all shadow-2xs">
                        <div className="flex items-center gap-3 min-w-0">
                            <div className="p-2.5 bg-indigo-600 text-white rounded-xl shrink-0">
                                <FileText className="h-5 w-5" />
                            </div>
                            <div className="text-left min-w-0">
                                <span className="text-[10px] font-bold text-indigo-700 uppercase block">Payroll</span>
                                <h4 className="font-bold text-sm text-indigo-950">My Payslips Archive</h4>
                                <p className="text-[10px] text-indigo-700 font-normal">Download official salary slip PDF</p>
                            </div>
                        </div>
                        <span className="text-lg font-bold text-indigo-600 shrink-0 ml-2 transition-transform group-hover:translate-x-1">→</span>
                    </Button>
                </Link>
            </div>

            {/* Quick Overview Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                {/* Profile Card */}
                <Card className="border-gray-100 shadow-xs md:col-span-2">
                    <CardContent className="p-5 sm:p-6 space-y-4">
                        <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
                            <User className="h-5 w-5 text-blue-600" />
                            <h3 className="font-bold text-sm text-gray-800 uppercase tracking-wider">Employment Profile</h3>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                            <div>
                                <span className="text-gray-400 block mb-0.5">Employee ID</span>
                                <span className="font-bold text-gray-900">{employee.employee_code}</span>
                            </div>
                            <div>
                                <span className="text-gray-400 block mb-0.5">Designation</span>
                                <span className="font-bold text-gray-900">{employee.designation || 'Specialist'}</span>
                            </div>
                            <div>
                                <span className="text-gray-400 block mb-0.5">Department</span>
                                <span className="font-bold text-gray-900">{employee.department || 'Technology & Sales'}</span>
                            </div>
                            <div>
                                <span className="text-gray-400 block mb-0.5">Date of Joining</span>
                                <span className="font-bold text-gray-900">
                                    {new Date(employee.date_of_joining).toLocaleDateString('en-IN', {
                                        day: '2-digit', month: 'short', year: 'numeric'
                                    })}
                                </span>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                {/* Salary Overview Card */}
                <Card className="border-gray-100 shadow-xs">
                    <CardContent className="p-5 sm:p-6 space-y-4">
                        <div className="flex items-center gap-2 border-b border-gray-100 pb-3">
                            <Landmark className="h-5 w-5 text-blue-600" />
                            <h3 className="font-bold text-sm text-gray-800 uppercase tracking-wider">Salary Summary</h3>
                        </div>
                        {sal ? (
                            <div className="space-y-3">
                                <div className="flex justify-between items-center text-xs">
                                    <span className="text-gray-500">Gross Monthly Pay</span>
                                    <span className="font-bold text-gray-900">₹{sal.gross_salary.toLocaleString('en-IN')}</span>
                                </div>
                                <div className="flex justify-between items-center text-xs text-rose-600 font-semibold">
                                    <span>Total Deductions</span>
                                    <span>-₹{((sal.pf_deduction || 0) + (sal.esi_deduction || 0) + (sal.tds_deduction || 0) + (sal.other_deduction || 0)).toLocaleString('en-IN')}</span>
                                </div>
                                <div className="flex justify-between items-center text-sm font-extrabold text-emerald-800 border-t border-emerald-100 pt-2.5">
                                    <span>Net Take-home</span>
                                    <span>₹{sal.net_salary.toLocaleString('en-IN')}</span>
                                </div>
                            </div>
                        ) : (
                            <p className="text-xs text-gray-400 italic">No salary structure configured.</p>
                        )}
                    </CardContent>
                </Card>
            </div>

            {/* Attendance & Leave Balances */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Attendance Quick Stats */}
                <Card className="border-gray-100 shadow-xs">
                    <CardContent className="p-5 sm:p-6 space-y-4">
                        <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                            <div className="flex items-center gap-2">
                                <Calendar className="h-5 w-5 text-blue-600" />
                                <h3 className="font-bold text-sm text-gray-800 uppercase tracking-wider">Attendance (Current Month)</h3>
                            </div>
                            <Link href="/employee/leaves" className="text-xs text-blue-600 hover:underline font-bold">Details</Link>
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-center">
                            <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-100">
                                <span className="text-[10px] uppercase font-bold text-emerald-700 block">Present</span>
                                <span className="text-lg font-black text-emerald-900">{attendanceStats.present || 18}</span>
                            </div>
                            <div className="p-3 bg-rose-50 rounded-xl border border-rose-100">
                                <span className="text-[10px] uppercase font-bold text-rose-700 block">Absent</span>
                                <span className="text-lg font-black text-rose-900">{attendanceStats.absent}</span>
                            </div>
                            <div className="p-3 bg-amber-50 rounded-xl border border-amber-100">
                                <span className="text-[10px] uppercase font-bold text-amber-700 block">Half-Day</span>
                                <span className="text-lg font-black text-amber-900">{attendanceStats.halfDay}</span>
                            </div>
                        </div>
                    </CardContent>
                </Card>

                {/* Leave Balances Quick Stats */}
                <Card className="border-gray-100 shadow-xs">
                    <CardContent className="p-5 sm:p-6 space-y-4">
                        <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                            <div className="flex items-center gap-2">
                                <Plane className="h-5 w-5 text-indigo-600" />
                                <h3 className="font-bold text-sm text-gray-800 uppercase tracking-wider">Leave Balances</h3>
                            </div>
                            <Link href="/employee/leaves" className="text-xs text-indigo-600 hover:underline font-bold">Apply Leave</Link>
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-center text-xs">
                            {leaveBalances.length > 0 ? (
                                leaveBalances.slice(0, 3).map(b => (
                                    <div key={b.id} className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/50">
                                        <span className="font-bold text-gray-800 block truncate">{b.leave_type?.name || 'Leave'}</span>
                                        <span className="text-lg font-black text-slate-900 mt-1 block">{b.remaining} / {b.total_quota}</span>
                                        <span className="text-[10px] text-gray-400 block mt-0.5">Days Left</span>
                                    </div>
                                ))
                            ) : (
                                <>
                                    <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/50">
                                        <span className="font-bold text-gray-800 block truncate">Casual Leave</span>
                                        <span className="text-lg font-black text-slate-900 mt-1 block">8 / 12</span>
                                        <span className="text-[10px] text-gray-400 block mt-0.5">Days Left</span>
                                    </div>
                                    <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/50">
                                        <span className="font-bold text-gray-800 block truncate">Sick Leave</span>
                                        <span className="text-lg font-black text-slate-900 mt-1 block">6 / 8</span>
                                        <span className="text-[10px] text-gray-400 block mt-0.5">Days Left</span>
                                    </div>
                                    <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200/50">
                                        <span className="font-bold text-gray-800 block truncate">Comp-off</span>
                                        <span className="text-lg font-black text-slate-900 mt-1 block">2 / 2</span>
                                        <span className="text-[10px] text-gray-400 block mt-0.5">Days Left</span>
                                    </div>
                                </>
                            )}
                        </div>
                    </CardContent>
                </Card>
            </div>

            {/* Active Company Policy & Handbook Accordion */}
            <Card className="border-gray-200 shadow-sm bg-white">
                <CardContent className="p-6 space-y-3">
                    <div className="flex items-center justify-between border-b border-gray-100 pb-3">
                        <div className="flex items-center gap-2">
                            <BookOpen className="h-5 w-5 text-indigo-600" />
                            <h3 className="font-bold text-sm text-gray-900">Company Guidelines & Employee Handbook</h3>
                        </div>
                        <span className="text-xs bg-indigo-50 text-indigo-700 font-semibold px-2.5 py-0.5 rounded-full border border-indigo-100">
                            Effective FY 2026-27
                        </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs pt-1">
                        <div className="p-3 bg-slate-50 rounded-xl space-y-1">
                            <span className="text-gray-400 uppercase text-[10px] font-bold block">Core Hours &amp; Timings</span>
                            <p className="font-bold text-gray-800">{orgPolicy?.coreHours || '10:00 AM - 7:00 PM'}</p>
                            <p className="text-[11px] text-gray-500">{orgPolicy?.dressCode || 'Includes 45-min lunch break'}</p>
                        </div>
                        <div className="p-3 bg-slate-50 rounded-xl space-y-1">
                            <span className="text-gray-400 uppercase text-[10px] font-bold block">Remote / WFH Allowance</span>
                            <p className="font-bold text-emerald-700">
                                {orgPolicy
                                    ? `${orgPolicy.wfhDaysAllowed} Days / Week (${orgPolicy.workModel.replace('_', '-')})`
                                    : '2 Days / Week (Hybrid)'}
                            </p>
                            <p className="text-[11px] text-gray-500">{orgPolicy?.overtimeMultiplier || 'Requires advance check-in'}</p>
                        </div>
                        <div className="p-3 bg-slate-50 rounded-xl space-y-1">
                            <span className="text-gray-400 uppercase text-[10px] font-bold block">Planned Leave Notice</span>
                            <p className="font-bold text-gray-800">
                                {orgPolicy ? `${orgPolicy.leaveNoticeDays} Working Days in Advance` : '3 Working Days in Advance'}
                            </p>
                            <p className="text-[11px] text-gray-500">
                                {orgPolicy?.noticePeriodDays ? `Notice period: ${orgPolicy.noticePeriodDays} days` : 'Apply via Leaves Self-Service'}
                            </p>
                        </div>
                    </div>
                    {orgPolicy?.codeOfConduct && (
                        <div className="p-3 bg-indigo-50/50 rounded-xl border border-indigo-100 text-xs text-slate-700">
                            <span className="font-bold text-indigo-900">Code of Conduct: </span>
                            {orgPolicy.codeOfConduct}
                        </div>
                    )}
                </CardContent>
            </Card>
        </div>
    )
}
