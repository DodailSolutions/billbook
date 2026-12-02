'use server'

import { revalidatePath } from 'next/cache'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { resolveUserPortalContext } from '@/lib/auth-routing'
import type { BusinessType } from './business-profile-types'
import { BUSINESS_VERTICALS, normalizeBusinessType } from './business-profile-types'
import { INDUSTRY_CATALOG_PRESETS } from './industry-catalog-presets'

/**
 * Get active business vertical and configuration for current organization
 */
export async function getBusinessProfile(): Promise<{
    businessType: BusinessType
    metadata: Record<string, any>
    config: typeof BUSINESS_VERTICALS[BusinessType]
}> {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()

        if (!user) {
            return {
                businessType: 'services',
                metadata: {},
                config: BUSINESS_VERTICALS.services
            }
        }

        const portalCtx = await resolveUserPortalContext(supabase, user)
        const targetUserId = portalCtx.employerId || user.id
        const dataClient = (portalCtx.employerId && process.env.SUPABASE_SERVICE_ROLE_KEY)
            ? await createAdminClient()
            : supabase

        const [settingsRes, profileRes] = await Promise.all([
            dataClient
                .from('invoice_settings')
                .select('business_type, business_metadata')
                .eq('user_id', targetUserId)
                .maybeSingle(),
            dataClient
                .from('user_profiles')
                .select('business_type, role')
                .eq('id', targetUserId)
                .maybeSingle()
        ])

        const metadata = settingsRes.data?.business_metadata || {}
        // Prefer specific vertical over generic 'services' or legal entity strings
        let rawCandidate = profileRes.data?.business_type
        if (!rawCandidate || rawCandidate === 'services' || rawCandidate.toLowerCase().includes('proprietor') || rawCandidate.toLowerCase().includes('pvt') || rawCandidate.toLowerCase().includes('llp')) {
            rawCandidate = metadata?.vertical || metadata?.industry || settingsRes.data?.business_type || rawCandidate
        }
        const validProfile = normalizeBusinessType(rawCandidate)

        return {
            businessType: validProfile,
            metadata,
            config: BUSINESS_VERTICALS[validProfile] || BUSINESS_VERTICALS.services
        }
    } catch {
        return {
            businessType: 'services',
            metadata: {},
            config: BUSINESS_VERTICALS.services
        }
    }
}

/**
 * Switch or update business vertical and seed starter items if catalog is empty
 */
export async function updateBusinessProfile(
    businessType: BusinessType,
    metadata?: Record<string, any>,
    seedStarterItems = true
): Promise<{ success: boolean; error?: string }> {
    try {
        const supabase = await createClient()
        const { data: { user }, error: authError } = await supabase.auth.getUser()
        if (authError || !user) return { success: false, error: 'Unauthorized' }

        // Only allow Super Admin or System Admin to change business vertical
        const { data: userProfile } = await supabase
            .from('user_profiles')
            .select('role')
            .eq('id', user.id)
            .maybeSingle()

        const isSuperAdmin = userProfile?.role === 'superadmin' || userProfile?.role === 'super_admin' || userProfile?.role === 'admin'
        if (!isSuperAdmin) {
            return { 
                success: false, 
                error: 'Business vertical is permanently locked. Only Super Admin can modify business types.' 
            }
        }

        const normalizedType = normalizeBusinessType(businessType)

        // Update invoice_settings
        const { error: settingsError } = await supabase
            .from('invoice_settings')
            .upsert({
                user_id: user.id,
                business_type: normalizedType,
                business_metadata: {
                    ...(metadata || {}),
                    industry: normalizedType,
                    vertical: normalizedType
                },
                updated_at: new Date().toISOString()
            }, { onConflict: 'user_id' })

        if (settingsError) {
            console.error('Error updating business profile in settings:', settingsError)
            return { success: false, error: settingsError.message }
        }

        // Also update user_profiles
        try {
            await supabase
                .from('user_profiles')
                .update({
                    business_type: normalizedType,
                    updated_at: new Date().toISOString()
                })
                .eq('id', user.id)
        } catch {
            // non-blocking
        }

        // Optionally seed industry starter catalog if user has 0 items
        if (seedStarterItems) {
            const { count } = await supabase
                .from('saved_items')
                .select('*', { count: 'exact', head: true })
                .eq('user_id', user.id)

            if (!count || count === 0) {
                const presets = INDUSTRY_CATALOG_PRESETS[businessType] || []
                if (presets.length > 0) {
                    const toInsert = presets.map(p => ({
                        user_id: user.id,
                        name: p.name,
                        unit_price: p.unit_price,
                        gst_rate: p.gst_rate,
                        hsn_sac_code: p.hsn_sac_code || null,
                        description: p.description || p.name
                    }))

                    await supabase.from('saved_items').insert(toInsert)
                }
            }
        }

        revalidatePath('/', 'layout')
        return { success: true }
    } catch (err: any) {
        console.error('Failed to update business profile:', err)
        return { success: false, error: err?.message || 'Update failed' }
    }
}

/**
 * Staff / Stylist Commission Engine
 */
export async function getStaffSplits(businessType?: string) {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return []

    let query = supabase
        .from('staff_revenue_splits')
        .select('*')
        .eq('user_id', user.id)

    if (businessType) query = query.eq('business_type', businessType)

    const { data } = await query.order('created_at', { ascending: false })
    return data || []
}

export async function saveStaffSplit(input: {
    id?: string
    staffMemberId: string
    staffName: string
    businessType: BusinessType
    serviceCommissionPercent: number
    retailCommissionPercent?: number
    chairRentDaily?: number
    fixedStipend?: number
}) {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Unauthorized' }

    const payload = {
        user_id: user.id,
        staff_member_id: input.staffMemberId,
        staff_name: input.staffName,
        business_type: input.businessType,
        service_commission_percent: input.serviceCommissionPercent,
        retail_commission_percent: input.retailCommissionPercent ?? 10.00,
        chair_rent_daily: input.chairRentDaily ?? 0,
        fixed_stipend: input.fixedStipend ?? 0,
        updated_at: new Date().toISOString()
    }

    if (input.id) {
        const { error } = await supabase
            .from('staff_revenue_splits')
            .update(payload)
            .eq('id', input.id)
            .eq('user_id', user.id)
        if (error) return { success: false, error: error.message }
    } else {
        const { error } = await supabase
            .from('staff_revenue_splits')
            .insert(payload)
        if (error) return { success: false, error: error.message }
    }

    revalidatePath('/team')
    return { success: true }
}

/**
 * PMS Units & Stays (Resorts, Farmhouses, Camping)
 */
export async function getPmsUnits() {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return []

    const { data } = await supabase
        .from('pms_units')
        .select('*')
        .eq('user_id', user.id)
        .order('unit_number', { ascending: true })

    return data || []
}

export async function updatePmsUnitStatus(unitId: string, status: 'open' | 'occupied' | 'cleaning' | 'maintenance') {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Unauthorized' }

    const { error } = await supabase
        .from('pms_units')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('id', unitId)
        .eq('user_id', user.id)

    if (error) return { success: false, error: error.message }
    revalidatePath('/hospitality/pms')
    return { success: true }
}
