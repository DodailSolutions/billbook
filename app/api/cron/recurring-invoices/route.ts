import { NextResponse } from 'next/server'
import { createAdminClient, createClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

function calculateNextInvoiceDate(currentDateStr: string, frequency: string): string {
    const d = new Date(currentDateStr)
    switch (frequency?.toLowerCase()) {
        case 'daily':
            d.setDate(d.getDate() + 1)
            break
        case 'weekly':
            d.setDate(d.getDate() + 7)
            break
        case 'bi-weekly':
        case 'biweekly':
            d.setDate(d.getDate() + 14)
            break
        case 'quarterly':
            d.setMonth(d.getMonth() + 3)
            break
        case 'semi-annually':
        case 'semiannually':
            d.setMonth(d.getMonth() + 6)
            break
        case 'yearly':
        case 'annually':
            d.setFullYear(d.getFullYear() + 1)
            break
        case 'monthly':
        default:
            d.setMonth(d.getMonth() + 1)
            break
    }
    return d.toISOString().split('T')[0]
}

export async function GET(request: Request) {
    const cronSecret = process.env.CRON_SECRET
    if (cronSecret) {
        const authHeader = request.headers.get('authorization')
        if (authHeader !== `Bearer ${cronSecret}`) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
        }
    }

    try {
        let supabase: any
        try {
            supabase = await createAdminClient()
        } catch {
            supabase = await createClient()
        }

        const today = new Date().toISOString().split('T')[0]

        // Fetch all active recurring profiles due on or before today
        const { data: dueProfiles, error: fetchError } = await supabase
            .from('recurring_invoices')
            .select('*')
            .eq('is_active', true)
            .lte('next_invoice_date', today)

        if (fetchError) {
            console.error('Error fetching due recurring invoices:', fetchError)
            return NextResponse.json({ error: fetchError.message }, { status: 500 })
        }

        const results: Array<{ id: string; invoice_id?: string; next_date?: string; error?: string }> = []

        for (const profile of dueProfiles || []) {
            try {
                // Call database stored procedure to generate formal invoice
                const { data: newInvoiceId, error: rpcError } = await supabase.rpc(
                    'generate_recurring_invoice',
                    { p_recurring_invoice_id: profile.id }
                )

                if (rpcError) {
                    console.error(`Error generating invoice for profile ${profile.id}:`, rpcError)
                    results.push({ id: profile.id, error: rpcError.message })
                    continue
                }

                // Compute next trigger schedule
                const nextDate = calculateNextInvoiceDate(profile.next_invoice_date || today, profile.frequency)

                // Advance profile schedule
                await supabase
                    .from('recurring_invoices')
                    .update({
                        last_generated_date: today,
                        next_invoice_date: nextDate,
                        updated_at: new Date().toISOString()
                    })
                    .eq('id', profile.id)

                results.push({ id: profile.id, invoice_id: newInvoiceId, next_date: nextDate })
            } catch (itemErr: any) {
                console.error(`Exception processing profile ${profile.id}:`, itemErr)
                results.push({ id: profile.id, error: itemErr?.message || 'Unknown error' })
            }
        }

        return NextResponse.json({
            status: 'success',
            date: today,
            total_due: (dueProfiles || []).length,
            processed: results.filter(r => r.invoice_id).length,
            results
        })
    } catch (error: any) {
        console.error('Cron recurring invoices exception:', error)
        return NextResponse.json(
            { error: error?.message || 'Recurring invoices cron failed' },
            { status: 500 }
        )
    }
}
