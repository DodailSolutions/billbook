'use server'

import { createClient, createAdminClient } from '@/lib/supabase/server'
import { checkSuperAdminAccess } from '@/lib/admin-auth'
import { fetchEmployeeLookupMaps, isEmployeeRecord } from '@/lib/admin-employee-utils'

export interface BusinessTypeAnalytics {
    business_type: string
    total_users: number
    active_users: number
    paying_users: number
}

export interface CAPartnerPerformance {
    id: string
    fullName: string
    firmName: string
    email: string
    phone: string
    city: string
    state: string
    verificationStatus: string
    activeClients: number
    totalRevenue: number
    commissionEarned: number
    joinedAt: string
}

export interface CAPartnerSummary {
    totalCAs: number
    verifiedCAs: number
    totalClientsAudited: number
    totalGMV: number
    totalCommissionPool: number
    partners: CAPartnerPerformance[]
}

export async function getCAPartnerAnalytics(): Promise<CAPartnerSummary> {
    try {
        let supabase = await createClient()
        try {
            if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
                supabase = await createAdminClient()
            }
        } catch {
            // Fallback
        }

        const [casRes, engagementsRes] = await Promise.all([
            supabase
                .from('ca_professionals')
                .select('*')
                .order('created_at', { ascending: false }),
            supabase
                .from('ca_engagements')
                .select('*')
        ])

        const cas = casRes.data || []
        const engagements = engagementsRes.data || []

        let totalGMV = 0
        let totalCommissionPool = 0
        const auditedClientsSet = new Set<string>()

        const partners: CAPartnerPerformance[] = cas.map((ca: any) => {
            const caEngagements = engagements.filter((e: any) => e.ca_professional_id === ca.id)
            const activeEngagements = caEngagements.filter((e: any) => e.status === 'active' || e.status === 'completed')
            
            activeEngagements.forEach((e: any) => {
                if (e.user_id) auditedClientsSet.add(e.user_id)
            })

            const caRevenue = caEngagements.reduce((acc: number, e: any) => {
                const paid = Number(e.total_amount_paid || 0)
                const agreed = Number(e.agreed_fee || 0)
                return acc + (paid > 0 ? paid : agreed)
            }, 0)

            // 15% standard partner referral / revenue share
            const commission = Math.round(caRevenue * 0.15)
            totalGMV += caRevenue
            totalCommissionPool += commission

            return {
                id: ca.id,
                fullName: ca.full_name || 'Unnamed CA',
                firmName: ca.firm_name || 'Independent Practice',
                email: ca.email || '',
                phone: ca.phone || '',
                city: ca.city || 'N/A',
                state: ca.state || 'N/A',
                verificationStatus: ca.verification_status || 'pending',
                activeClients: activeEngagements.length || (ca.total_clients || 0),
                totalRevenue: caRevenue,
                commissionEarned: commission,
                joinedAt: ca.created_at
            }
        })

        // Sort by total revenue brought in (highest value-add first)
        partners.sort((a, b) => b.totalRevenue - a.totalRevenue)

        return {
            totalCAs: cas.length,
            verifiedCAs: cas.filter((c: any) => c.verification_status === 'verified').length,
            totalClientsAudited: auditedClientsSet.size,
            totalGMV,
            totalCommissionPool,
            partners
        }
    } catch (error) {
        console.error('Exception in getCAPartnerAnalytics:', error)
        return {
            totalCAs: 0,
            verifiedCAs: 0,
            totalClientsAudited: 0,
            totalGMV: 0,
            totalCommissionPool: 0,
            partners: []
        }
    }
}

export async function getBusinessTypeAnalytics(): Promise<BusinessTypeAnalytics[]> {
    try {
        const supabase = await createClient()
        
        const { data, error } = await supabase
            .from('business_type_analytics')
            .select('*')
            .order('total_users', { ascending: false })

        if (error) {
            console.error('Error fetching business analytics:', error)
            return []
        }

        return data || []
    } catch (error) {
        console.error('Exception fetching business analytics:', error)
        return []
    }
}

export async function getUsersByBusinessType(businessType: string) {
    try {
        const isSuperAdmin = await checkSuperAdminAccess()
        if (!isSuperAdmin) {
            return []
        }

        let supabase = await createClient()
        try {
            if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
                supabase = await createAdminClient()
            }
        } catch {
            // Fallback to standard client
        }

        const [{ data, error }, empMaps] = await Promise.all([
            supabase
                .from('user_profiles')
                .select(`
                    id,
                    role,
                    business_name,
                    owner_name,
                    business_email,
                    business_phone,
                    status,
                    created_at
                `)
                .eq('business_type', businessType)
                .order('created_at', { ascending: false }),
            fetchEmployeeLookupMaps(supabase)
        ])

        if (error) {
            console.error('Error fetching users by business type:', error)
            return []
        }

        return (data || []).filter((u: any) => !isEmployeeRecord(u, empMaps))
    } catch (error) {
        console.error('Exception fetching users:', error)
        return []
    }
}
