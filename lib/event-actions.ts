'use server'

import { createClient, createAdminClient } from '@/lib/supabase/server'
import { resolveUserPortalContext } from '@/lib/auth-routing'
import { revalidatePath } from 'next/cache'

export type EventTdsSection = 'none' | '194C_1' | '194C_2' | '194J_10'

export interface EventVendorCostItem {
    id: string
    vendorName: string
    category: 'Venue & Catering' | 'AV & Production' | 'Decor & Floral' | 'Artist & Talent' | 'Logistics & Sub-Rental'
    grossAmount: number
    tdsSection: EventTdsSection
    paid: boolean
}

export interface EventMilestoneTranche {
    id: string
    label: string
    percentage: number
    dueLabel: string
    status: 'pending' | 'invoiced' | 'collected'
}

export interface EventBeoTimelineItem {
    id: string
    time: string
    activity: string
    owner: string
    notes: string
}

export interface EventCrewMember {
    id: string
    name: string
    role: string
    callTime: string
    dayRate: number
    confirmed: boolean
}

export interface EventProjectRecord {
    id: string
    name: string
    clientName: string
    venue: string
    startDate: string
    endDate: string
    pax: number
    quotedRevenue: number
    vendors: EventVendorCostItem[]
    milestones: EventMilestoneTranche[]
    beoTimeline: EventBeoTimelineItem[]
    checklist: { id: string; label: string; done: boolean }[]
    crew: EventCrewMember[]
}

async function getOrgScope() {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return null
    const portalCtx = await resolveUserPortalContext(supabase, user)
    const orgId = portalCtx.employerId || user.id
    const db = (portalCtx.employerId && process.env.SUPABASE_SERVICE_ROLE_KEY)
        ? await createAdminClient()
        : supabase
    return { user, orgId, db, portalCtx }
}

export async function getEventProjects(): Promise<EventProjectRecord[] | null> {
    try {
        const scope = await getOrgScope()
        if (!scope) return null

        const { data } = await scope.db
            .from('invoice_settings')
            .select('business_metadata')
            .eq('user_id', scope.orgId)
            .maybeSingle()

        const metadata = (data?.business_metadata || {}) as Record<string, unknown>
        if (Array.isArray(metadata.event_projects)) {
            return metadata.event_projects as EventProjectRecord[]
        }
        return null
    } catch {
        return null
    }
}

export async function saveEventProjects(projects: EventProjectRecord[]): Promise<{ success: boolean; error?: string }> {
    try {
        const scope = await getOrgScope()
        if (!scope) return { success: false, error: 'Unauthorized' }
        if (scope.portalCtx.isEmployeePortalUser) {
            return { success: false, error: 'Only managers and admins can update event projects.' }
        }

        const { data: existing } = await scope.db
            .from('invoice_settings')
            .select('business_metadata, business_type')
            .eq('user_id', scope.orgId)
            .maybeSingle()

        const existingMeta = (existing?.business_metadata || {}) as Record<string, unknown>
        const { error } = await scope.db
            .from('invoice_settings')
            .upsert({
                user_id: scope.orgId,
                business_type: existing?.business_type || 'event_management',
                business_metadata: {
                    ...existingMeta,
                    event_projects: projects,
                },
                updated_at: new Date().toISOString(),
            }, { onConflict: 'user_id' })

        if (error) return { success: false, error: error.message }
        revalidatePath('/events')
        revalidatePath('/employee/dashboard')
        return { success: true }
    } catch (err: unknown) {
        return { success: false, error: err instanceof Error ? err.message : 'Failed to save event projects' }
    }
}

export interface EmployeeCallSheetSummary {
    eventId: string
    eventName: string
    clientName: string
    venue: string
    startDate: string
    endDate: string
    crew: EventCrewMember[]
    nextTimeline: EventBeoTimelineItem[]
}

export async function getEmployeeEventCallSheets(): Promise<EmployeeCallSheetSummary[]> {
    const projects = await getEventProjects()
    if (!projects || projects.length === 0) return []

    return projects.map((evt) => ({
        eventId: evt.id,
        eventName: evt.name,
        clientName: evt.clientName,
        venue: evt.venue,
        startDate: evt.startDate,
        endDate: evt.endDate,
        crew: Array.isArray(evt.crew) ? evt.crew : [],
        nextTimeline: Array.isArray(evt.beoTimeline) ? evt.beoTimeline.slice(0, 4) : [],
    }))
}
