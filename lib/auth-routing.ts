import type { User } from '@supabase/supabase-js'
import { createClient, createAdminClient } from '@/lib/supabase/server'

export type PortalRoute =
    | '/employee/dashboard'
    | '/hr-dashboard'
    | '/manager-dashboard'
    | '/finance-dashboard'
    | '/sales-dashboard'
    | '/it-dashboard'
    | '/ca-dashboard'
    | '/dashboard'

export interface UserPortalContext {
    portalRoute: PortalRoute
    isEmployeePortalUser: boolean
    role: string
    employerId: string | null
    employeeName: string | null
}

const EMPLOYEE_PORTAL_ROLES = new Set(['employee', 'staff', 'relationship_agent'])
const HR_PORTAL_ROLES = new Set(['hr', 'hr_executive'])
const MANAGER_PORTAL_ROLES = new Set(['manager'])
const FINANCE_PORTAL_ROLES = new Set(['accountant', 'finance'])
const SALES_PORTAL_ROLES = new Set(['client_relationship_manager', 'sales_head', 'sales', 'business_development', 'marketing_manager'])
const IT_PORTAL_ROLES = new Set(['it_support', 'it_partner', 'tech_support'])
const NON_EMPLOYEE_TEAM_ROLES = new Set([
    'owner',
    'admin',
    'super_admin',
    'superadmin',
    'client_relationship_manager',
    'sales_head',
    'sales',
    'business_development',
    'marketing_manager',
    'accountant',
    'finance',
    'it_support',
    'it_partner',
    'tech_support',
    'viewer',
])

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>

async function getPrivilegedClient(fallback: SupabaseServerClient) {
    if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
        try {
            return await createAdminClient()
        } catch {
            return fallback
        }
    }
    return fallback
}

/**
 * Resolves the authoritative portal route and employer association for an authenticated user.
 * Checks user_profiles, user_metadata, active employees, active team_members, and ca_professionals
 * so employees (across any business vertical such as event_management) never fall through to the owner dashboard.
 */
export async function resolveUserPortalContext(
    supabase: SupabaseServerClient,
    user: Pick<User, 'id' | 'email' | 'user_metadata'>
): Promise<UserPortalContext> {
    const dataClient = await getPrivilegedClient(supabase)

    const [profileRes, empByIdRes, teamRes] = await Promise.all([
        dataClient
            .from('user_profiles')
            .select('role, business_name, business_type')
            .eq('id', user.id)
            .maybeSingle(),
        dataClient
            .from('employees')
            .select('id, user_id, name, status')
            .eq('employee_user_id', user.id)
            .neq('status', 'terminated')
            .neq('user_id', user.id)
            .limit(1)
            .maybeSingle(),
        dataClient
            .from('team_members')
            .select('id, owner_id, status, team_roles(slug)')
            .eq('user_id', user.id)
            .eq('status', 'active')
            .neq('owner_id', user.id)
            .limit(1)
            .maybeSingle(),
    ])

    let employeeRecord = empByIdRes.data
    let teamMember = teamRes.data

    const profileRole = typeof profileRes.data?.role === 'string'
        ? profileRes.data.role.toLowerCase().trim()
        : ''
    const metaRole = typeof user.user_metadata?.role === 'string'
        ? user.user_metadata.role.toLowerCase().trim()
        : ''

    // Fallback: if employee_user_id was missing due to legacy schema fallback, match by email
    // only when this account is not a standalone business owner or system admin.
    if (!employeeRecord && user.email && !profileRes.data?.business_name && !['admin', 'super_admin', 'superadmin'].includes(profileRole)) {
        const { data: empByEmail } = await dataClient
            .from('employees')
            .select('id, user_id, name, status, employee_user_id')
            .ilike('email', user.email.trim())
            .neq('status', 'terminated')
            .neq('user_id', user.id)
            .limit(1)
            .maybeSingle()

        if (empByEmail && (!empByEmail.employee_user_id || empByEmail.employee_user_id === user.id)) {
            employeeRecord = empByEmail
            if (!empByEmail.employee_user_id) {
                try {
                    await dataClient
                        .from('employees')
                        .update({ employee_user_id: user.id })
                        .eq('id', empByEmail.id)
                } catch {
                    // non-fatal repair
                }
            }
        }
    }

    // Fallback: if team_members row was invited by email (pending/unlinked user_id), match & link by email
    if (!teamMember && user.email && !profileRes.data?.business_name && !['admin', 'super_admin', 'superadmin'].includes(profileRole)) {
        const { data: tmByEmail } = await dataClient
            .from('team_members')
            .select('id, owner_id, status, user_id, team_roles(slug)')
            .ilike('email', user.email.trim())
            .neq('status', 'removed')
            .neq('owner_id', user.id)
            .limit(1)
            .maybeSingle()

        if (tmByEmail && (!tmByEmail.user_id || tmByEmail.user_id === user.id)) {
            teamMember = tmByEmail
            if (!tmByEmail.user_id || tmByEmail.status === 'pending') {
                try {
                    await dataClient
                        .from('team_members')
                        .update({
                            user_id: user.id,
                            ...(tmByEmail.status === 'pending'
                                ? { status: 'active', joined_at: new Date().toISOString() }
                                : {}),
                        })
                        .eq('id', tmByEmail.id)
                } catch {
                    // non-fatal repair
                }
            }
        }
    }

    const teamRoleObj = teamMember?.team_roles
        ? (Array.isArray(teamMember.team_roles) ? teamMember.team_roles[0] : teamMember.team_roles)
        : null
    const teamRoleSlug = typeof teamRoleObj?.slug === 'string' ? teamRoleObj.slug.toLowerCase().trim() : ''

    const isPlatformRole = ['super_admin', 'superadmin', 'admin'].includes(profileRole)
    const specificProfileRole = profileRole && profileRole !== 'user' && profileRole !== 'employee' ? profileRole : ''
    const specificMetaRole = metaRole && metaRole !== 'user' && metaRole !== 'employee' ? metaRole : ''

    const effectiveRole = (
        (isPlatformRole ? profileRole : '') ||
        teamRoleSlug ||
        specificMetaRole ||
        specificProfileRole ||
        metaRole ||
        profileRole ||
        'user'
    ).toLowerCase()

    const employerId = employeeRecord?.user_id || teamMember?.owner_id || null
    const employeeName = employeeRecord?.name || null

    if (HR_PORTAL_ROLES.has(effectiveRole)) {
        return {
            portalRoute: '/hr-dashboard',
            isEmployeePortalUser: false,
            role: effectiveRole,
            employerId,
            employeeName,
        }
    }

    if (MANAGER_PORTAL_ROLES.has(effectiveRole)) {
        return {
            portalRoute: '/manager-dashboard',
            isEmployeePortalUser: false,
            role: effectiveRole,
            employerId,
            employeeName,
        }
    }

    if (FINANCE_PORTAL_ROLES.has(effectiveRole)) {
        return {
            portalRoute: '/finance-dashboard',
            isEmployeePortalUser: false,
            role: effectiveRole,
            employerId,
            employeeName,
        }
    }

    if (SALES_PORTAL_ROLES.has(effectiveRole)) {
        return {
            portalRoute: '/sales-dashboard',
            isEmployeePortalUser: false,
            role: effectiveRole,
            employerId,
            employeeName,
        }
    }

    if (IT_PORTAL_ROLES.has(effectiveRole)) {
        return {
            portalRoute: '/it-dashboard',
            isEmployeePortalUser: false,
            role: effectiveRole,
            employerId,
            employeeName,
        }
    }

    if (EMPLOYEE_PORTAL_ROLES.has(effectiveRole)) {
        return {
            portalRoute: '/employee/dashboard',
            isEmployeePortalUser: true,
            role: effectiveRole,
            employerId,
            employeeName,
        }
    }

    // Non-terminated employee record (not promoted to HR/manager/admin/CRM) belongs in the Employee Portal
    const hasElevatedRole = ['admin', 'super_admin', 'superadmin', 'client_relationship_manager'].includes(effectiveRole)
    if (employeeRecord && employeeRecord.status !== 'terminated' && !hasElevatedRole) {
        return {
            portalRoute: '/employee/dashboard',
            isEmployeePortalUser: true,
            role: effectiveRole === 'user' ? 'employee' : effectiveRole,
            employerId,
            employeeName,
        }
    }

    // Active team member with an employee-tier or unspecified role (not owner/admin/CRM/accountant/viewer)
    if (teamMember && !hasElevatedRole && !NON_EMPLOYEE_TEAM_ROLES.has(teamRoleSlug)) {
        return {
            portalRoute: '/employee/dashboard',
            isEmployeePortalUser: true,
            role: teamRoleSlug || 'employee',
            employerId,
            employeeName,
        }
    }

    // Check if the user is a Chartered Accountant
    const { data: caProfile } = await dataClient
        .from('ca_professionals')
        .select('id')
        .eq('user_id', user.id)
        .maybeSingle()

    if (caProfile) {
        return {
            portalRoute: '/ca-dashboard',
            isEmployeePortalUser: false,
            role: effectiveRole,
            employerId: null,
            employeeName: null,
        }
    }

    return {
        portalRoute: '/dashboard',
        isEmployeePortalUser: false,
        role: effectiveRole,
        employerId,
        employeeName,
    }
}
