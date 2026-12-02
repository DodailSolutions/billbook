'use server'

import { createClient, createAdminClient } from "@/lib/supabase/server"
import { resolveUserPortalContext } from "@/lib/auth-routing"
import { Employee, SalaryStructure, PayrollRun, Payslip, CreateEmployeeInput, UpdateEmployeeInput, AttendanceRecord, LeaveType, LeaveRequest, EmployeeLeaveBalance, SalaryRevision } from "./payroll-types"
import { postPayrollJournalEntry } from "./bookkeeping-actions"
import { revalidatePath } from "next/cache"
import { headers } from "next/headers"
import fs from 'fs'
import path from 'path'

function calculateStatutoryDeductions(basicSalary: number, grossSalary: number) {
    const pfBase = Math.min(basicSalary, 15000)
    const pf = Math.round(pfBase * 0.12)
    const esi = grossSalary <= 21000 ? Math.round(grossSalary * 0.0075) : 0
    let professionalTax = 0
    if (grossSalary > 20000) professionalTax = 200
    else if (grossSalary > 15000) professionalTax = 150
    return { pf, esi, professionalTax }
}

function calculateWorkingDays(month: number, year: number): number {
    const daysInMonth = new Date(year, month, 0).getDate()
    let workingDays = 0
    for (let d = 1; d <= daysInMonth; d++) {
        const date = new Date(year, month - 1, d)
        if (date.getDay() !== 0 && date.getDay() !== 6) {
            workingDays++
        }
    }
    return workingDays
}

async function getEffectiveOrgContext(supabase: Awaited<ReturnType<typeof createClient>>) {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return null
    const admin = await createAdminClient()
    const { data: teamRow } = await admin
        .from('team_members')
        .select('owner_id, role')
        .eq('user_id', user.id)
        .eq('status', 'active')
        .maybeSingle()
    const orgUserId = teamRow?.owner_id || user.id
    const client = teamRow?.owner_id ? admin : supabase
    return { user, orgUserId, client }
}

export async function getEmployees(): Promise<Employee[]> {
    const supabase = await createClient()
    const ctx = await getEffectiveOrgContext(supabase)
    if (!ctx) return []

    const { data: employees, error } = await ctx.client
        .from('employees')
        .select(`
            *,
            salary_structure:salary_structures(*)
        `)
        .eq('user_id', ctx.orgUserId)
        .order('employee_code', { ascending: true })

    if (error) {
        console.error('Error fetching employees:', error)
        return []
    }

    return (employees || []).map(emp => ({
        ...emp,
        salary_structure: Array.isArray(emp.salary_structure) ? emp.salary_structure[0] : emp.salary_structure
    }))
}

export async function getEmployee(id: string): Promise<Employee | null> {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) return null

    const { data, error } = await supabase
        .from('employees')
        .select(`
            *,
            salary_structure:salary_structures(*)
        `)
        .eq('id', id)
        .eq('user_id', user.id)
        .single()

    if (error || !data) return null
    return {
        ...data,
        salary_structure: Array.isArray(data.salary_structure) ? data.salary_structure[0] : data.salary_structure
    } as Employee
}

async function provisionEmployeeAuthAccount(
    supabase: Awaited<ReturnType<typeof createClient>>,
    ownerId: string,
    input: { email: string; password: string; name?: string; role?: string; designation?: string }
): Promise<string | null> {
    let employeeUserId: string | null = null
    const hasServiceKey = !!process.env.SUPABASE_SERVICE_ROLE_KEY
    const roleSlug = (input.role || 'employee').toLowerCase().trim()
    const cleanEmail = input.email.trim().toLowerCase()
    const displayName = input.name?.trim() || cleanEmail.split('@')[0]
    let authCreated = false

    // 1. Try admin client if service role key is configured
    if (hasServiceKey) {
        try {
            const adminSupabase = await createAdminClient()
            const { data: authData, error: authError } = await adminSupabase.auth.admin.createUser({
                email: cleanEmail,
                password: input.password,
                email_confirm: true,
                user_metadata: {
                    role: roleSlug,
                    full_name: displayName
                }
            })

            if (authData?.user) {
                employeeUserId = authData.user.id
                authCreated = true
            } else if (authError) {
                console.warn('admin.createUser warning:', authError.message)
            }
        } catch (adminErr) {
            console.warn('createAdminClient error:', adminErr)
        }
    }

    // 2. Fallback: standard signUp if service key is missing or admin client failed
    if (!authCreated) {
        try {
            const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
                email: cleanEmail,
                password: input.password,
                options: {
                    data: {
                        role: roleSlug,
                        full_name: displayName
                    }
                }
            })
            if (signUpData?.user) {
                employeeUserId = signUpData.user.id
                authCreated = true
            } else if (signUpError) {
                console.warn('signUp fallback warning:', signUpError.message)
            }
        } catch (signUpErr) {
            console.warn('signUp exception:', signUpErr)
        }
    }

    // 3. Fallback: if user already exists in auth, look up their id safely
    if (!employeeUserId) {
        if (hasServiceKey) {
            try {
                const adminSupabase = await createAdminClient()
                const { data: usersData } = await adminSupabase.auth.admin.listUsers({ page: 1, perPage: 1000 })
                const matched = usersData?.users?.find(u => u.email?.toLowerCase() === cleanEmail)
                if (matched?.id) {
                    employeeUserId = matched.id
                }
            } catch {}
        }
        if (!employeeUserId) {
            try {
                const { data: existingProf } = await supabase
                    .from('user_profiles')
                    .select('id')
                    .ilike('business_email', cleanEmail)
                    .maybeSingle()
                if (existingProf?.id) {
                    employeeUserId = existingProf.id
                }
            } catch {}
        }
    }

    if (!employeeUserId) return null

    // Never elevate an org employee's user_profiles.role to platform 'admin'
    const profileRole = roleSlug === 'admin' ? 'employee' : roleSlug

    try {
        const profileClient = hasServiceKey ? await createAdminClient() : supabase
        const { error: pErr } = await profileClient.from('user_profiles').upsert({
            id: employeeUserId,
            role: profileRole,
            status: 'active'
        }, { onConflict: 'id' })
        if (pErr) {
            console.warn('user_profiles upsert warning:', pErr.message)
            await profileClient.from('user_profiles').upsert({
                id: employeeUserId,
                role: 'employee',
                status: 'active'
            }, { onConflict: 'id' })
        }
    } catch (pErr) {
        console.warn('user_profiles upsert warning:', pErr)
    }

    // Bi-directional sync: register in team_members
    try {
        const targetClient = hasServiceKey ? await createAdminClient() : supabase
        const { data: roleRow } = await targetClient
            .from('team_roles')
            .select('id')
            .eq('slug', roleSlug)
            .maybeSingle()

        if (roleRow?.id) {
            const tmPayload = {
                owner_id: ownerId,
                user_id: employeeUserId,
                email: cleanEmail,
                role_id: roleRow.id,
                designation: input.designation || null,
                status: 'active',
                joined_at: new Date().toISOString()
            }

            const { error: tmErr } = await targetClient.from('team_members').upsert(tmPayload, { onConflict: 'owner_id,email' })
            if (tmErr && targetClient !== supabase) {
                await supabase.from('team_members').upsert(tmPayload, { onConflict: 'owner_id,email' })
            }
        }
    } catch (tmErr) {
        console.warn('[provisionEmployeeAuthAccount] team_members sync non-fatal:', tmErr)
    }

    return employeeUserId
}

export async function createEmployee(input: CreateEmployeeInput): Promise<{ success: boolean; id?: string; error?: string }> {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) return { success: false, error: 'Unauthorized' }

    let employeeUserId: string | null = null

    if (input.allow_login && input.email && input.password) {
        try {
            employeeUserId = await provisionEmployeeAuthAccount(supabase, user.id, {
                email: input.email,
                password: input.password,
                name: input.name,
                role: input.role,
                designation: input.designation,
            })
        } catch (e: any) {
            console.warn("Non-fatal employee auth setup warning:", e)
        }
    }

    let finalEmpCode = input.employee_code

    // Base payload guaranteed by original employees schema
    const basePayload: any = {
        user_id: user.id,
        employee_code: finalEmpCode,
        name: input.name,
        email: input.email || null,
        phone: input.phone || null,
        designation: input.designation || null,
        department: input.department || null,
        date_of_joining: input.date_of_joining,
        pan_number: input.pan_number || null,
        bank_account_number: input.bank_account_number || null,
        ifsc_code: input.ifsc_code || null,
        status: 'active'
    }
    if (employeeUserId) basePayload.employee_user_id = employeeUserId

    // Extended columns that may be present if full migration was executed
    const fullPayload: any = { ...basePayload }
    if (input.bank_name) fullPayload.bank_name = input.bank_name
    if (input.bank_branch) fullPayload.bank_branch = input.bank_branch
    if (input.address) fullPayload.address = input.address

    let emp: any = null
    let empError: any = null

    // 1. Attempt insert with full payload
    const res1 = await supabase.from('employees').insert(fullPayload).select().maybeSingle()
    emp = res1.data
    empError = res1.error

    // 2. Fallback: If missing columns in schema cache (e.g. 'address' does not exist in DB), retry with base schema
    if (empError && (empError.message?.includes('schema cache') || empError.message?.includes('column'))) {
        console.warn('Retrying employee insert with base columns due to schema difference:', empError.message)
        const safeBase = { ...basePayload }
        if (empError.message?.includes('employee_user_id')) {
            delete safeBase.employee_user_id
        }
        const res2 = await supabase.from('employees').insert(safeBase).select().maybeSingle()
        emp = res2.data
        empError = res2.error
    }

    // 3. Fallback: Handle duplicate employee_code gracefully
    if (empError && (empError.code === '23505' || empError.message?.includes('duplicate'))) {
        finalEmpCode = `EMP-${Date.now().toString().slice(-6)}${Math.floor(10 + Math.random() * 90)}`
        const retryPayload = { ...basePayload, employee_code: finalEmpCode }
        const res3 = await supabase.from('employees').insert(retryPayload).select().maybeSingle()
        emp = res3.data
        empError = res3.error
    }

    if (empError || !emp) {
        console.error('Employee insert error:', empError)
        return { success: false, error: empError?.message || 'Failed to create employee' }
    }

    if (input.salary_structure) {
        const sal = input.salary_structure
        const gross = (sal.basic_salary || 0) + (sal.hra || 0) + (sal.conveyance || 0) + (sal.special_allowance || 0) + (sal.medical_allowance || 0) + (sal.travel_allowance || 0)
        const deductions = (sal.pf_deduction || 0) + (sal.esi_deduction || 0) + (sal.tds_deduction || 0) + (sal.other_deduction || 0)
        const net = gross - deductions

        await supabase
            .from('salary_structures')
            .insert({
                employee_id: emp.id,
                user_id: user.id,
                basic_salary: sal.basic_salary || 0,
                hra: sal.hra || 0,
                conveyance: sal.conveyance || 0,
                special_allowance: sal.special_allowance || 0,
                medical_allowance: sal.medical_allowance || 0,
                travel_allowance: sal.travel_allowance || 0,
                pf_deduction: sal.pf_deduction || 0,
                esi_deduction: sal.esi_deduction || 0,
                tds_deduction: sal.tds_deduction || 0,
                other_deduction: sal.other_deduction || 0,
                gross_salary: gross,
                net_salary: net
            })
    }

    revalidatePath('/payroll')
    return { success: true, id: emp.id }
}

export async function updateEmployee(id: string, input: UpdateEmployeeInput): Promise<{ success: boolean; error?: string }> {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) return { success: false, error: 'Unauthorized' }

    let employeeUserId: string | null = null

    // Check if employee already has a linked login account safely without schema error
    let existingHasAuth = false
    try {
        const { data: existingEmp } = await supabase
            .from('employees')
            .select('*')
            .eq('id', id)
            .maybeSingle()
        if (existingEmp && (existingEmp as any).employee_user_id) {
            existingHasAuth = true
        }
    } catch {}

    if (input.allow_login && input.email && input.password) {
        if (!existingHasAuth) {
            try {
                employeeUserId = await provisionEmployeeAuthAccount(supabase, user.id, {
                    email: input.email,
                    password: input.password,
                    name: input.name,
                    role: input.role,
                    designation: input.designation,
                })
            } catch (e: any) {
                console.warn("Non-fatal update employee auth setup warning:", e)
            }
        }
    }

    const updateData: any = {
        employee_code: input.employee_code,
        name: input.name,
    }
    if (input.email !== undefined) updateData.email = input.email || null
    if (input.phone !== undefined) updateData.phone = input.phone || null
    if (input.designation !== undefined) updateData.designation = input.designation || null
    if (input.department !== undefined) updateData.department = input.department || null
    if (input.date_of_joining !== undefined) updateData.date_of_joining = input.date_of_joining
    if (input.pan_number !== undefined) updateData.pan_number = input.pan_number || null
    if (input.bank_account_number !== undefined) updateData.bank_account_number = input.bank_account_number || null
    if (input.ifsc_code !== undefined) updateData.ifsc_code = input.ifsc_code || null
    if (input.bank_name !== undefined) updateData.bank_name = input.bank_name || null
    if (input.bank_branch !== undefined) updateData.bank_branch = input.bank_branch || null
    if (input.address !== undefined) updateData.address = input.address || null
    if (input.status !== undefined) updateData.status = input.status
    if (employeeUserId) updateData.employee_user_id = employeeUserId

    let { error: empError } = await supabase
        .from('employees')
        .update(updateData)
        .eq('id', id)
        .eq('user_id', user.id)

    // Fallback: If missing columns in schema cache (e.g. 'address' does not exist in DB), strip extended columns and retry
    if (empError && (empError.message?.includes('schema cache') || empError.message?.includes('column'))) {
        console.warn('Retrying employee update with base columns due to schema difference:', empError.message)
        const strippedData = { ...updateData }
        delete strippedData.bank_name
        delete strippedData.bank_branch
        delete strippedData.address
        if (empError.message?.includes('employee_user_id')) {
            delete strippedData.employee_user_id
        }
        const resRetry = await supabase
            .from('employees')
            .update(strippedData)
            .eq('id', id)
            .eq('user_id', user.id)
        empError = resRetry.error
    }

    if (empError) {
        return { success: false, error: empError.message }
    }

    if (input.salary_structure) {
        const sal = input.salary_structure
        const gross = (sal.basic_salary || 0) + (sal.hra || 0) + (sal.conveyance || 0) + (sal.special_allowance || 0) + (sal.medical_allowance || 0) + (sal.travel_allowance || 0)
        const deductions = (sal.pf_deduction || 0) + (sal.esi_deduction || 0) + (sal.tds_deduction || 0) + (sal.other_deduction || 0)
        const net = gross - deductions

        const { data: existingSal } = await supabase
            .from('salary_structures')
            .select('id')
            .eq('employee_id', id)
            .single()

        const salData = {
            basic_salary: sal.basic_salary || 0,
            hra: sal.hra || 0,
            conveyance: sal.conveyance || 0,
            special_allowance: sal.special_allowance || 0,
            medical_allowance: sal.medical_allowance || 0,
            travel_allowance: sal.travel_allowance || 0,
            pf_deduction: sal.pf_deduction || 0,
            esi_deduction: sal.esi_deduction || 0,
            tds_deduction: sal.tds_deduction || 0,
            other_deduction: sal.other_deduction || 0,
            gross_salary: gross,
            net_salary: net
        }

        if (existingSal) {
            await supabase.from('salary_structures').update(salData).eq('id', existingSal.id)
        } else {
            await supabase.from('salary_structures').insert({ employee_id: id, user_id: user.id, ...salData })
        }
    }

    if (input.status && process.env.SUPABASE_SERVICE_ROLE_KEY) {
        try {
            const { data: empRow } = await supabase
                .from('employees')
                .select('employee_user_id, email')
                .eq('id', id)
                .eq('user_id', user.id)
                .maybeSingle()

            if (empRow?.employee_user_id) {
                const admin = await createAdminClient()
                await admin.auth.admin.updateUserById(empRow.employee_user_id, {
                    ban_duration: input.status === 'active' ? 'none' : '876000h',
                })
                await admin
                    .from('team_members')
                    .update({ status: input.status === 'active' ? 'active' : 'suspended' })
                    .eq('owner_id', user.id)
                    .eq('user_id', empRow.employee_user_id)
            }
        } catch (syncErr) {
            console.warn('[updateEmployee] auth/team status sync warning:', syncErr)
        }
    }

    revalidatePath('/payroll')
    revalidatePath('/payroll/employees')
    revalidatePath(`/payroll/employees/${id}`)
    return { success: true }
}

async function syncEmployeeAuthBanAndTeamStatus(
    orgUserId: string,
    employeeUserId: string | null | undefined,
    status: 'active' | 'inactive' | 'terminated'
) {
    if (!employeeUserId || !process.env.SUPABASE_SERVICE_ROLE_KEY) return
    try {
        const admin = await createAdminClient()
        await admin.auth.admin.updateUserById(employeeUserId, {
            ban_duration: status === 'active' ? 'none' : '876000h',
        })
        await admin
            .from('team_members')
            .update({
                status: status === 'active' ? 'active' : status === 'terminated' ? 'removed' : 'suspended',
            })
            .eq('owner_id', orgUserId)
            .eq('user_id', employeeUserId)
    } catch (err) {
        console.warn('[syncEmployeeAuthBanAndTeamStatus] non-fatal:', err)
    }
}

export async function updateEmployeeStatus(id: string, status: 'active' | 'inactive' | 'terminated'): Promise<{ success: boolean; error?: string }> {
    const supabase = await createClient()
    const ctx = await getEffectiveOrgContext(supabase)
    if (!ctx) return { success: false, error: 'Unauthorized' }

    const portalCtx = await resolveUserPortalContext(supabase, ctx.user)
    if (portalCtx.isEmployeePortalUser) {
        return { success: false, error: 'Only administrators or HR can change employee status.' }
    }

    const { data: empRow } = await ctx.client
        .from('employees')
        .select('id, employee_user_id')
        .eq('id', id)
        .eq('user_id', ctx.orgUserId)
        .maybeSingle()

    if (!empRow) return { success: false, error: 'Employee not found' }

    const { error } = await ctx.client
        .from('employees')
        .update({ status })
        .eq('id', id)
        .eq('user_id', ctx.orgUserId)

    if (error) return { success: false, error: error.message }

    await syncEmployeeAuthBanAndTeamStatus(ctx.orgUserId, empRow.employee_user_id, status)

    revalidatePath('/payroll')
    revalidatePath('/payroll/employees')
    return { success: true }
}

export async function changeEmployeePassword(id: string, newPassword: string): Promise<{ success: boolean; error?: string }> {
    if (!newPassword || newPassword.length < 6) {
        return { success: false, error: 'Password must be at least 6 characters.' }
    }
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
        return { success: false, error: 'Admin password reset requires SUPABASE_SERVICE_ROLE_KEY on the server.' }
    }

    const supabase = await createClient()
    const ctx = await getEffectiveOrgContext(supabase)
    if (!ctx) return { success: false, error: 'Unauthorized' }

    const portalCtx = await resolveUserPortalContext(supabase, ctx.user)
    if (portalCtx.isEmployeePortalUser) {
        return { success: false, error: 'Only administrators or HR can change employee passwords.' }
    }

    const { data: empRow } = await ctx.client
        .from('employees')
        .select('id, employee_user_id')
        .eq('id', id)
        .eq('user_id', ctx.orgUserId)
        .maybeSingle()

    if (!empRow) return { success: false, error: 'Employee not found' }
    if (!empRow.employee_user_id) {
        return { success: false, error: 'This employee does not have login credentials configured yet.' }
    }

    const admin = await createAdminClient()
    const { error } = await admin.auth.admin.updateUserById(empRow.employee_user_id, {
        password: newPassword,
    })

    if (error) return { success: false, error: error.message }
    return { success: true }
}

export async function deleteEmployee(id: string): Promise<{ success: boolean; error?: string }> {
    const supabase = await createClient()
    const ctx = await getEffectiveOrgContext(supabase)
    if (!ctx) return { success: false, error: 'Unauthorized' }

    const portalCtx = await resolveUserPortalContext(supabase, ctx.user)
    if (portalCtx.isEmployeePortalUser) {
        return { success: false, error: 'Only administrators or HR can delete employees.' }
    }

    const { data: empRow } = await ctx.client
        .from('employees')
        .select('id, employee_user_id, email')
        .eq('id', id)
        .eq('user_id', ctx.orgUserId)
        .maybeSingle()

    if (!empRow) return { success: false, error: 'Employee not found' }

    if (empRow.employee_user_id) {
        await ctx.client
            .from('team_members')
            .delete()
            .eq('owner_id', ctx.orgUserId)
            .eq('user_id', empRow.employee_user_id)
    } else if (empRow.email) {
        await ctx.client
            .from('team_members')
            .delete()
            .eq('owner_id', ctx.orgUserId)
            .ilike('email', empRow.email.trim())
    }

    const { error } = await ctx.client
        .from('employees')
        .delete()
        .eq('id', id)
        .eq('user_id', ctx.orgUserId)

    if (error) return { success: false, error: error.message }

    // Clean up standalone employee auth account if they don't own a separate business
    if (empRow.employee_user_id && process.env.SUPABASE_SERVICE_ROLE_KEY) {
        try {
            const admin = await createAdminClient()
            const { data: prof } = await admin
                .from('user_profiles')
                .select('business_name, role')
                .eq('id', empRow.employee_user_id)
                .maybeSingle()

            const isSeparateOwner = Boolean(prof?.business_name) || ['super_admin', 'superadmin'].includes((prof?.role || '').toLowerCase())
            if (!isSeparateOwner) {
                await admin.from('user_profiles').delete().eq('id', empRow.employee_user_id)
                await admin.auth.admin.deleteUser(empRow.employee_user_id)
            }
        } catch (cleanupErr) {
            console.warn('[deleteEmployee] auth cleanup non-fatal:', cleanupErr)
        }
    }

    revalidatePath('/payroll')
    revalidatePath('/payroll/employees')
    revalidatePath('/team')
    return { success: true }
}

export async function markAttendance(records: Partial<AttendanceRecord>[]): Promise<{ success: boolean; error?: string }> {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) return { success: false, error: 'Unauthorized' }

    const toUpsert = records.map(r => ({
        ...r,
        user_id: user.id
    }))

    const { error } = await supabase
        .from('attendance_records')
        .upsert(toUpsert, { onConflict: 'employee_id,attendance_date,user_id' })

    if (error) return { success: false, error: error.message }
    revalidatePath('/payroll/attendance')
    return { success: true }
}

export async function getMonthlyAttendance(month: number, year: number): Promise<AttendanceRecord[]> {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) return []

    const startDate = `${year}-${month.toString().padStart(2, '0')}-01`
    const lastDay = new Date(year, month, 0).getDate()
    const endDate = `${year}-${month.toString().padStart(2, '0')}-${lastDay.toString().padStart(2, '0')}`

    const { data, error } = await supabase
        .from('attendance_records')
        .select('*')
        .eq('user_id', user.id)
        .gte('attendance_date', startDate)
        .lte('attendance_date', endDate)

    if (error) return []
    return data as AttendanceRecord[]
}

export async function getLeaveTypes(): Promise<LeaveType[]> {
    const supabase = await createClient()
    const ctx = await getEffectiveOrgContext(supabase)
    if (!ctx) return []

    let { data, error } = await ctx.client
        .from('leave_types')
        .select('*')
        .eq('user_id', ctx.orgUserId)

    if (!data || data.length === 0) {
        // Auto-init defaults
        const defaults = [
            { user_id: ctx.orgUserId, name: 'Casual Leave', code: 'CL', annual_quota: 12, is_paid: true, is_active: true },
            { user_id: ctx.orgUserId, name: 'Sick Leave', code: 'SL', annual_quota: 12, is_paid: true, is_active: true },
            { user_id: ctx.orgUserId, name: 'Privilege Leave', code: 'PL', annual_quota: 15, is_paid: true, is_active: true }
        ]
        const { data: inserted } = await ctx.client.from('leave_types').insert(defaults).select()
        if (inserted) return inserted as LeaveType[]
    }

    return (data || []) as LeaveType[]
}

export async function applyLeave(data: Partial<LeaveRequest>): Promise<{ success: boolean; error?: string }> {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) return { success: false, error: 'Unauthorized' }

    const { error } = await supabase.from('leave_requests').insert({ ...data, user_id: user.id, status: 'pending' })
    if (error) return { success: false, error: error.message }
    revalidatePath('/payroll/leaves')
    return { success: true }
}

export async function approveLeave(id: string): Promise<{ success: boolean; error?: string }> {
    const supabase = await createClient()
    const ctx = await getEffectiveOrgContext(supabase)
    if (!ctx) return { success: false, error: 'Unauthorized' }

    const { data: leave, error: getErr } = await ctx.client
        .from('leave_requests')
        .select('*')
        .eq('id', id)
        .eq('user_id', ctx.orgUserId)
        .single()
    if (getErr || !leave) return { success: false, error: 'Leave not found' }

    const { error: updErr } = await ctx.client.from('leave_requests').update({
        status: 'approved',
        approved_at: new Date().toISOString()
    }).eq('id', id).eq('user_id', ctx.orgUserId)

    if (updErr) return { success: false, error: updErr.message }

    // Deduct approved days from employee_leave_balances for that year
    const leaveYear = new Date(leave.from_date).getFullYear()
    const { data: bal } = await ctx.client
        .from('employee_leave_balances')
        .select('id, used_days')
        .eq('employee_id', leave.employee_id)
        .eq('leave_type_id', leave.leave_type_id)
        .eq('year', leaveYear)
        .maybeSingle()

    if (bal) {
        await ctx.client
            .from('employee_leave_balances')
            .update({ used_days: Number(bal.used_days || 0) + Number(leave.total_days || 0) })
            .eq('id', bal.id)
    }

    revalidatePath('/payroll/leaves')
    revalidatePath('/employee/leaves')
    revalidatePath('/employee/dashboard')
    return { success: true }
}

export async function rejectLeave(id: string, reason: string): Promise<{ success: boolean; error?: string }> {
    const supabase = await createClient()
    const ctx = await getEffectiveOrgContext(supabase)
    if (!ctx) return { success: false, error: 'Unauthorized' }

    const { error } = await ctx.client.from('leave_requests').update({
        status: 'rejected',
        rejection_reason: reason
    }).eq('id', id).eq('user_id', ctx.orgUserId)

    if (error) return { success: false, error: error.message }
    revalidatePath('/payroll/leaves')
    revalidatePath('/employee/leaves')
    return { success: true }
}

export async function getLeaveRequests(status?: string): Promise<LeaveRequest[]> {
    const supabase = await createClient()
    const ctx = await getEffectiveOrgContext(supabase)
    if (!ctx) return []

    let q = ctx.client.from('leave_requests').select(`*, employee:employees(*), leave_type:leave_types(*)`).eq('user_id', ctx.orgUserId).order('created_at', { ascending: false })
    if (status) q = q.eq('status', status)
    
    const { data } = await q
    return (data || []) as LeaveRequest[]
}

export async function getLeaveBalances(employeeId: string, year: number): Promise<EmployeeLeaveBalance[]> {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) return []

    let { data } = await supabase.from('employee_leave_balances').select('*, leave_type:leave_types(*)').eq('employee_id', employeeId).eq('year', year).eq('user_id', user.id)
    if (!data || data.length === 0) {
        // Auto-init
        const types = await getLeaveTypes()
        const balances = types.map(t => ({
            user_id: user.id,
            employee_id: employeeId,
            leave_type_id: t.id,
            year: year,
            total_quota: t.annual_quota,
            used: 0,
            remaining: t.annual_quota
        }))
        const { data: ins } = await supabase.from('employee_leave_balances').insert(balances).select('*, leave_type:leave_types(*)')
        return (ins || []) as EmployeeLeaveBalance[]
    }
    return data as EmployeeLeaveBalance[]
}

export async function getAllLeaveBalances(year: number): Promise<EmployeeLeaveBalance[]> {
    const supabase = await createClient()
    const ctx = await getEffectiveOrgContext(supabase)
    if (!ctx) return []

    const { data } = await ctx.client.from('employee_leave_balances').select('*, leave_type:leave_types(*)').eq('year', year).eq('user_id', ctx.orgUserId)
    return (data || []) as EmployeeLeaveBalance[]
}

export async function updateEmployeeLeaveBalance(
    balanceId: string, 
    allocatedDays: number, 
    usedDays: number
): Promise<{ success: boolean; error?: string }> {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Unauthorized' }

    const { error } = await supabase
        .from('employee_leave_balances')
        .update({
            allocated_days: allocatedDays,
            used_days: usedDays,
            updated_at: new Date().toISOString()
        })
        .eq('id', balanceId)
        .eq('user_id', user.id)

    if (error) {
        console.error('Error updating leave balance:', error)
        return { success: false, error: error.message }
    }
    revalidatePath('/payroll/leaves')
    return { success: true }
}

export interface CompanyHoliday {
    id: string
    name: string
    date: string
    type: 'national' | 'festival' | 'optional' | 'corporate'
    is_paid: boolean
    description?: string
}

export async function getCompanyHolidays(year: number): Promise<CompanyHoliday[]> {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return []

    const { data } = await supabase
        .from('invoice_settings')
        .select('business_metadata')
        .eq('user_id', user.id)
        .maybeSingle()

    const holidays = (data?.business_metadata?.holidays || []) as CompanyHoliday[]
    if (holidays.length === 0) {
        return [
            { id: 'h1', name: 'New Year Day', date: `${year}-01-01`, type: 'national', is_paid: true, description: 'Statutory Public Holiday' },
            { id: 'h2', name: 'Republic Day', date: `${year}-01-26`, type: 'national', is_paid: true, description: 'National Holiday' },
            { id: 'h3', name: 'Holi / Spring Break', date: `${year}-03-25`, type: 'festival', is_paid: true, description: 'Cultural Festival' },
            { id: 'h4', name: 'May Day / Labor Day', date: `${year}-05-01`, type: 'national', is_paid: true, description: 'International Workers Day' },
            { id: 'h5', name: 'Independence Day', date: `${year}-08-15`, type: 'national', is_paid: true, description: 'National Holiday' },
            { id: 'h6', name: 'Gandhi Jayanti', date: `${year}-10-02`, type: 'national', is_paid: true, description: 'National Holiday' },
            { id: 'h7', name: 'Dussehra / Vijayadashami', date: `${year}-10-12`, type: 'festival', is_paid: true, description: 'Festival Holiday' },
            { id: 'h8', name: 'Diwali / Deepavali', date: `${year}-11-01`, type: 'festival', is_paid: true, description: 'Festival of Lights' },
            { id: 'h9', name: 'Christmas Day', date: `${year}-12-25`, type: 'national', is_paid: true, description: 'Statutory Holiday' }
        ]
    }
    return holidays
}

export async function saveCompanyHolidays(holidays: CompanyHoliday[]): Promise<{ success: boolean; error?: string }> {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Unauthorized' }

    const { data } = await supabase
        .from('invoice_settings')
        .select('business_metadata')
        .eq('user_id', user.id)
        .maybeSingle()

    const metadata = data?.business_metadata || {}
    metadata.holidays = holidays

    const { error } = await supabase
        .from('invoice_settings')
        .upsert({
            user_id: user.id,
            business_metadata: metadata,
            updated_at: new Date().toISOString()
        }, { onConflict: 'user_id' })

    if (error) return { success: false, error: error.message }
    revalidatePath('/payroll/leaves')
    return { success: true }
}


export async function recordSalaryRevision(employeeId: string, newStructure: any, reason: string, effectiveDate: string): Promise<{ success: boolean; error?: string }> {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) return { success: false, error: 'Unauthorized' }

    const { data: existingSal } = await supabase.from('salary_structures').select('*').eq('employee_id', employeeId).single()
    if (!existingSal) return { success: false, error: 'No existing structure' }

    const revision = {
        user_id: user.id,
        employee_id: employeeId,
        effective_date: effectiveDate,
        reason: reason,
        old_basic_salary: existingSal.basic_salary,
        new_basic_salary: newStructure.basic_salary || 0,
        old_hra: existingSal.hra,
        new_hra: newStructure.hra || 0,
        old_conveyance: existingSal.conveyance,
        new_conveyance: newStructure.conveyance || 0,
        old_special_allowance: existingSal.special_allowance,
        new_special_allowance: newStructure.special_allowance || 0,
        old_medical_allowance: existingSal.medical_allowance,
        new_medical_allowance: newStructure.medical_allowance || 0,
        old_travel_allowance: existingSal.travel_allowance,
        new_travel_allowance: newStructure.travel_allowance || 0,
        old_gross_salary: existingSal.gross_salary,
        new_gross_salary: newStructure.gross_salary,
        old_net_salary: existingSal.net_salary,
        new_net_salary: newStructure.net_salary,
        revised_by: user.id
    }

    await supabase.from('salary_revisions').insert(revision)
    await supabase.from('salary_structures').update(newStructure).eq('id', existingSal.id)

    return { success: true }
}

export async function getSalaryRevisions(employeeId: string): Promise<SalaryRevision[]> {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) return []

    const { data } = await supabase.from('salary_revisions').select('*').eq('employee_id', employeeId).eq('user_id', user.id).order('created_at', { ascending: false })
    return (data || []) as SalaryRevision[]
}

export async function processPayrollRun(month: number, year: number): Promise<{ success: boolean; runId?: string; error?: string }> {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) return { success: false, error: 'Unauthorized' }

    const { data: existing } = await supabase
        .from('payroll_runs')
        .select('id')
        .eq('user_id', user.id)
        .eq('month', month)
        .eq('year', year)
        .single()

    if (existing) {
        return { success: false, error: `Payroll for month ${month}/${year} has already been processed.` }
    }

    const employees = await getEmployees()
    const activeEmployees = employees.filter(e => e.status === 'active' && e.salary_structure)

    if (activeEmployees.length === 0) {
        return { success: false, error: 'No active employees with configured salary structures found.' }
    }

    const workingDays = calculateWorkingDays(month, year)
    const attendance = await getMonthlyAttendance(month, year)

    let totalGross = 0
    let totalDeductions = 0
    let totalNetPay = 0

    const payslipEntries = activeEmployees.map(emp => {
        const sal = emp.salary_structure!
        
        const empAttendance = attendance.filter(a => a.employee_id === emp.id)
        let daysPresent = 0
        empAttendance.forEach(a => {
            if (a.status === 'present' || a.status === 'holiday' || a.status === 'leave') daysPresent += 1
            if (a.status === 'half_day') daysPresent += 0.5
        })

        const lopDays = Math.max(0, workingDays - daysPresent)
        const prorationFactor = workingDays > 0 ? Math.max(0, (workingDays - lopDays) / workingDays) : 1

        const basic = Number(sal.basic_salary || 0) * prorationFactor
        const hra = Number(sal.hra || 0) * prorationFactor
        const conveyance = Number(sal.conveyance || 0) * prorationFactor
        const special = Number(sal.special_allowance || 0) * prorationFactor
        const medical = Number(sal.medical_allowance || 0) * prorationFactor
        const travel = Number(sal.travel_allowance || 0) * prorationFactor
        
        const gross = basic + hra + conveyance + special + medical + travel
        
        const statutory = calculateStatutoryDeductions(basic, gross)
        const pf = statutory.pf
        const esi = statutory.esi
        const pt = statutory.professionalTax
        
        const tds = gross > 0 ? Number(sal.tds_deduction || 0) : 0
        const other = gross > 0 ? Number(sal.other_deduction || 0) : 0

        const deductions = Math.min(gross, pf + esi + pt + tds + other)
        const net = Math.max(0, gross - deductions)

        totalGross += gross
        totalDeductions += deductions
        totalNetPay += net

        return {
            employee_id: emp.id,
            user_id: user.id,
            month,
            year,
            working_days: workingDays,
            days_present: daysPresent,
            lop_days: lopDays,
            basic_salary: basic,
            hra,
            conveyance,
            special_allowance: special,
            medical_allowance: medical,
            travel_allowance: travel,
            gross_salary: gross,
            pf_deduction: pf,
            esi_deduction: esi,
            professional_tax: pt,
            tds_deduction: tds,
            other_deduction: other,
            total_deductions: deductions,
            net_salary: net,
            payment_status: 'paid',
            paid_at: new Date().toISOString().slice(0, 10)
        }
    })

    const journalRes = await postPayrollJournalEntry('', month, year, totalGross, totalDeductions, totalNetPay)

    const { data: run, error: runError } = await supabase
        .from('payroll_runs')
        .insert({
            user_id: user.id,
            month,
            year,
            total_employees: activeEmployees.length,
            total_gross: totalGross,
            total_deductions: totalDeductions,
            total_net_pay: totalNetPay,
            status: 'processed',
            journal_entry_id: journalRes.entryId || null
        })
        .select()
        .single()

    if (runError || !run) {
        return { success: false, error: runError?.message || 'Failed to process payroll run' }
    }

    const payslipsToInsert = payslipEntries.map(p => ({
        payroll_run_id: run.id,
        ...p
    }))

    await supabase.from('payslips').insert(payslipsToInsert)

    revalidatePath('/payroll')
    revalidatePath('/bookkeeping')
    return { success: true, runId: run.id }
}

export async function getPayrollRuns(): Promise<PayrollRun[]> {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) return []

    const { data, error } = await supabase
        .from('payroll_runs')
        .select(`
            *,
            payslips:payslips(*, employee:employees(*))
        `)
        .eq('user_id', user.id)
        .order('year', { ascending: false })
        .order('month', { ascending: false })

    if (error) {
        console.error('Error fetching payroll runs:', error)
        return []
    }

    return (data || []) as PayrollRun[]
}

export async function getPayslip(id: string): Promise<Payslip | null> {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) return null

    const { data, error } = await supabase
        .from('payslips')
        .select(`
            *,
            employee:employees(*)
        `)
        .eq('id', id)
        .eq('user_id', user.id)
        .single()

    if (error || !data) return null
    return data as Payslip
}

export async function checkMigrationStatus(): Promise<{ migrationRequired: boolean; sql: string }> {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { migrationRequired: false, sql: '' }

    try {
        const { error } = await supabase.from('attendance_records').select('id').limit(1)
        if (error && (error.code === '42P01' || error.message?.includes('does not exist'))) {
            const sqlPath = path.join(process.cwd(), 'supabase-erp-upgrade-migration.sql')
            const sql = fs.existsSync(sqlPath) ? fs.readFileSync(sqlPath, 'utf8') : ''
            return { migrationRequired: true, sql }
        }

        // Check if employee_user_id column exists
        const { error: colError } = await supabase.from('employees').select('employee_user_id').limit(1)
        if (colError && (colError.message?.includes('column') || colError.message?.includes('does not exist'))) {
            const sqlPath = path.join(process.cwd(), 'supabase-employee-login-migration.sql')
            const sql = fs.existsSync(sqlPath) ? fs.readFileSync(sqlPath, 'utf8') : ''
            return { migrationRequired: true, sql }
        }

        return { migrationRequired: false, sql: '' }
    } catch (e) {
        return { migrationRequired: false, sql: '' }
    }
}

export async function getCurrentEmployeePortalAccess(): Promise<{
    authenticated: boolean
    allowed: boolean
    redirectTo: string
    employeeName: string | null
}> {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
        return { authenticated: false, allowed: false, redirectTo: '/login', employeeName: null }
    }

    const portalCtx = await resolveUserPortalContext(supabase, user)
    return {
        authenticated: true,
        allowed: portalCtx.isEmployeePortalUser,
        redirectTo: portalCtx.portalRoute,
        employeeName: portalCtx.employeeName,
    }
}

export async function getEmployeePortalData(): Promise<{ employee: Employee | null; attendanceStats: { present: number; absent: number; halfDay: number; total: number }; leaveBalances: EmployeeLeaveBalance[] }> {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) return { employee: null, attendanceStats: { present: 0, absent: 0, halfDay: 0, total: 0 }, leaveBalances: [] }

    let { data: emp, error } = await supabase
        .from('employees')
        .select(`
            *,
            salary_structure:salary_structures(*)
        `)
        .eq('employee_user_id', user.id)
        .maybeSingle()

    if ((!emp || error) && user.email && process.env.SUPABASE_SERVICE_ROLE_KEY) {
        try {
            const admin = await createAdminClient()
            const { data: adminEmp } = await admin
                .from('employees')
                .select(`
                    *,
                    salary_structure:salary_structures(*)
                `)
                .ilike('email', user.email.trim())
                .neq('status', 'terminated')
                .neq('user_id', user.id)
                .limit(1)
                .maybeSingle()
            if (adminEmp) {
                emp = adminEmp
                error = null
                if (!adminEmp.employee_user_id) {
                    await admin.from('employees').update({ employee_user_id: user.id }).eq('id', adminEmp.id)
                }
            }
        } catch {
            // non-fatal
        }
    }

    if (error || !emp) {
        return { employee: null, attendanceStats: { present: 0, absent: 0, halfDay: 0, total: 0 }, leaveBalances: [] }
    }

    const employee = {
        ...emp,
        salary_structure: Array.isArray(emp.salary_structure) ? emp.salary_structure[0] : emp.salary_structure
    } as Employee

    const now = new Date()
    const month = now.getMonth() + 1
    const year = now.getFullYear()
    const startDate = `${year}-${month.toString().padStart(2, '0')}-01`
    const endDate = `${year}-${month.toString().padStart(2, '0')}-${new Date(year, month, 0).getDate()}`

    const { data: att } = await supabase
        .from('attendance_records')
        .select('*')
        .eq('employee_id', emp.id)
        .gte('attendance_date', startDate)
        .lte('attendance_date', endDate)

    const stats = { present: 0, absent: 0, halfDay: 0, total: 0 }
    if (att) {
        stats.total = att.length
        att.forEach(r => {
            if (r.status === 'present') stats.present++
            else if (r.status === 'absent') stats.absent++
            else if (r.status === 'half_day') stats.halfDay++
        })
    }

    const leaveBalances = await getLeaveBalances(emp.id, year)

    return { employee, attendanceStats: stats, leaveBalances }
}

export async function getEmployeeLeaves(): Promise<LeaveRequest[]> {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return []

    const { data: emp } = await supabase
        .from('employees')
        .select('id')
        .eq('employee_user_id', user.id)
        .single()

    if (!emp) return []

    const { data } = await supabase
        .from('leave_requests')
        .select(`*, leave_type:leave_types(*)`)
        .eq('employee_id', emp.id)
        .order('created_at', { ascending: false })

    return (data || []) as LeaveRequest[]
}

export async function getEmployeePayslips(): Promise<Payslip[]> {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return []

    const { data: emp } = await supabase
        .from('employees')
        .select('id')
        .eq('employee_user_id', user.id)
        .single()

    if (!emp) return []

    const { data } = await supabase
        .from('payslips')
        .select('*')
        .eq('employee_id', emp.id)
        .order('year', { ascending: false })
        .order('month', { ascending: false })

    return (data || []) as Payslip[]
}

export async function applyEmployeeLeave(input: { leaveTypeId: string; fromDate: string; toDate: string; reason?: string }): Promise<{ success: boolean; error?: string }> {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Unauthorized' }

    const { data: emp } = await supabase
        .from('employees')
        .select('id, user_id')
        .eq('employee_user_id', user.id)
        .single()

    if (!emp) return { success: false, error: 'Employee record not found.' }

    const from = new Date(input.fromDate)
    const to = new Date(input.toDate)
    const diffTime = Math.abs(to.getTime() - from.getTime())
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24)) + 1

    const { error } = await supabase
        .from('leave_requests')
        .insert({
            user_id: emp.user_id,
            employee_id: emp.id,
            leave_type_id: input.leaveTypeId,
            from_date: input.fromDate,
            to_date: input.toDate,
            total_days: diffDays,
            reason: input.reason || null,
            status: 'pending'
        })

    if (error) return { success: false, error: error.message }

    revalidatePath('/employee/leaves')
    return { success: true }
}

export interface EmployeePunchState {
    workMode: 'office' | 'wfh'
    checkIn: string | null
    breakStart: string | null
    checkOut: string | null
    ip?: string | null
    eodSummary?: string | null
}

function parseAttendanceMeta(remarks: string | null | undefined): Partial<EmployeePunchState> {
    if (!remarks) return {}
    try {
        const parsed = JSON.parse(remarks)
        if (parsed && typeof parsed === 'object') return parsed
    } catch {
        // Legacy plain-text remarks
    }
    return {}
}

export async function getTodayEmployeePunch(): Promise<EmployeePunchState | null> {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return null

    const { data: emp } = await supabase
        .from('employees')
        .select('id, user_id')
        .eq('employee_user_id', user.id)
        .maybeSingle()

    if (!emp) return null

    const today = new Date().toISOString().slice(0, 10)
    const admin = await createAdminClient()
    const { data: rec } = await admin
        .from('attendance_records')
        .select('remarks')
        .eq('employee_id', emp.id)
        .eq('user_id', emp.user_id)
        .eq('attendance_date', today)
        .maybeSingle()

    if (!rec) return null
    const meta = parseAttendanceMeta(rec.remarks)
    return {
        workMode: meta.workMode === 'wfh' ? 'wfh' : 'office',
        checkIn: meta.checkIn || null,
        breakStart: meta.breakStart || null,
        checkOut: meta.checkOut || null,
        ip: meta.ip || null,
        eodSummary: meta.eodSummary || null,
    }
}

export async function recordEmployeePunch(input: {
    workMode: 'office' | 'wfh'
    checkIn: string | null
    breakStart: string | null
    checkOut: string | null
    eodSummary?: string | null
}): Promise<{ success: boolean; ip?: string | null; error?: string }> {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Unauthorized' }

    const { data: emp } = await supabase
        .from('employees')
        .select('id, user_id')
        .eq('employee_user_id', user.id)
        .maybeSingle()

    if (!emp) return { success: false, error: 'Employee record not found' }

    const hdrs = await headers()
    const rawIp = hdrs.get('x-forwarded-for') || hdrs.get('x-real-ip') || '127.0.0.1'
    const ip = rawIp.split(',')[0]?.trim() || '127.0.0.1'

    const today = new Date().toISOString().slice(0, 10)
    const meta: EmployeePunchState = {
        workMode: input.workMode,
        checkIn: input.checkIn,
        breakStart: input.breakStart,
        checkOut: input.checkOut,
        ip,
        eodSummary: input.eodSummary?.trim() || null,
    }

    const admin = await createAdminClient()
    const { error } = await admin
        .from('attendance_records')
        .upsert({
            user_id: emp.user_id,
            employee_id: emp.id,
            attendance_date: today,
            status: 'present',
            remarks: JSON.stringify(meta),
        }, { onConflict: 'employee_id,attendance_date,user_id' })

    if (error) return { success: false, error: error.message }

    revalidatePath('/employee/dashboard')
    revalidatePath('/manager-dashboard')
    revalidatePath('/hr-dashboard')
    revalidatePath('/payroll/attendance')
    return { success: true, ip }
}

export interface TodayWorkModeBreakdown {
    wfhCount: number
    officeCount: number
    notPunchedInCount: number
    records: Array<{
        employeeId: string
        name: string
        employeeCode: string
        department: string | null
        workMode: 'office' | 'wfh'
        checkIn: string | null
        checkOut: string | null
        ip: string | null
        eodSummary: string | null
    }>
}

export async function getTodayWorkModeSummary(): Promise<TodayWorkModeBreakdown> {
    const supabase = await createClient()
    const ctx = await getEffectiveOrgContext(supabase)
    if (!ctx) return { wfhCount: 0, officeCount: 0, notPunchedInCount: 0, records: [] }

    const today = new Date().toISOString().slice(0, 10)
    const [{ data: emps }, { data: recs }] = await Promise.all([
        ctx.client
            .from('employees')
            .select('id, name, employee_code, department')
            .eq('user_id', ctx.orgUserId)
            .eq('status', 'active'),
        ctx.client
            .from('attendance_records')
            .select('employee_id, status, remarks')
            .eq('user_id', ctx.orgUserId)
            .eq('attendance_date', today)
            .eq('status', 'present'),
    ])

    const empMap = new Map((emps || []).map(e => [e.id, e]))
    const records: TodayWorkModeBreakdown['records'] = []
    let wfhCount = 0
    let officeCount = 0

    for (const r of recs || []) {
        const emp = empMap.get(r.employee_id)
        if (!emp) continue
        const meta = parseAttendanceMeta(r.remarks)
        const mode: 'office' | 'wfh' = meta.workMode === 'wfh' ? 'wfh' : 'office'
        if (mode === 'wfh') wfhCount += 1
        else officeCount += 1

        records.push({
            employeeId: emp.id,
            name: emp.name,
            employeeCode: emp.employee_code,
            department: emp.department || null,
            workMode: mode,
            checkIn: meta.checkIn || null,
            checkOut: meta.checkOut || null,
            ip: meta.ip || null,
            eodSummary: meta.eodSummary || null,
        })
    }

    const totalActive = (emps || []).length
    const notPunchedInCount = Math.max(0, totalActive - records.length)
    return { wfhCount, officeCount, notPunchedInCount, records }
}

export interface OrgHrPolicy {
    businessType: 'it_software' | 'digital_marketing' | 'retail_hospitality' | 'event_management' | 'general'
    workModel: 'hybrid' | 'in_office' | 'remote_first'
    coreHours: string
    wfhDaysAllowed: number
    leaveNoticeDays: number
    overtimeMultiplier: string
    noticePeriodDays: number
    dressCode: string
    codeOfConduct: string
    updatedAt?: string
}

export async function getHrPolicy(): Promise<OrgHrPolicy | null> {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) return null

        const portalCtx = await resolveUserPortalContext(supabase, user)
        const targetUserId = portalCtx.employerId || user.id
        const db = (portalCtx.employerId && process.env.SUPABASE_SERVICE_ROLE_KEY)
            ? await createAdminClient()
            : supabase

        const { data } = await db
            .from('invoice_settings')
            .select('business_metadata')
            .eq('user_id', targetUserId)
            .maybeSingle()

        const meta = (data?.business_metadata || {}) as Record<string, unknown>
        if (meta.hr_policy && typeof meta.hr_policy === 'object') {
            return meta.hr_policy as OrgHrPolicy
        }
        return null
    } catch {
        return null
    }
}

export async function saveHrPolicy(policy: OrgHrPolicy): Promise<{ success: boolean; error?: string }> {
    try {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) return { success: false, error: 'Unauthorized' }

        const portalCtx = await resolveUserPortalContext(supabase, user)
        const targetUserId = portalCtx.employerId || user.id
        const db = (portalCtx.employerId && process.env.SUPABASE_SERVICE_ROLE_KEY)
            ? await createAdminClient()
            : supabase

        const { data: existing } = await db
            .from('invoice_settings')
            .select('business_metadata, business_type')
            .eq('user_id', targetUserId)
            .maybeSingle()

        const existingMeta = (existing?.business_metadata || {}) as Record<string, unknown>
        const { error } = await db
            .from('invoice_settings')
            .upsert({
                user_id: targetUserId,
                business_type: existing?.business_type || 'services',
                business_metadata: {
                    ...existingMeta,
                    hr_policy: {
                        ...policy,
                        updatedAt: new Date().toISOString(),
                    },
                },
                updated_at: new Date().toISOString(),
            }, { onConflict: 'user_id' })

        if (error) return { success: false, error: error.message }
        revalidatePath('/hr-dashboard')
        revalidatePath('/employee/dashboard')
        return { success: true }
    } catch (err: unknown) {
        return { success: false, error: err instanceof Error ? err.message : 'Failed to save HR policy' }
    }
}
