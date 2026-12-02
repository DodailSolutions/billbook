import Link from "next/link"
import { ArrowLeft, AlertTriangle } from "lucide-react"
import { Button } from "@/components/ui/Button"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/Card"
import { getCustomers } from "../../customers/actions"
import { getSavedItems } from "../../items/actions"
import { getInventoryItems } from "../../inventory/actions"
import { getOrganizations } from "../../organizations/actions"
import { ImprovedInvoiceForm } from "./ImprovedInvoiceForm"
import { checkInvoiceLimit } from '@/lib/plan-utils'
import { InstantTrialButton } from '@/components/InstantTrialButton'
import { getBusinessProfile } from '@/lib/business-profile-actions'

import type { Customer, InventoryItem, Organization, SavedItem } from "@/lib/types"

interface NewInvoicePageProps {
    searchParams?: Promise<{
        customerId?: string
        amount?: string
        title?: string
        leadId?: string
        organizationId?: string
        type?: string
    }>
}

export default async function NewInvoicePage(props: NewInvoicePageProps) {
    const searchParams = props.searchParams ? await props.searchParams : undefined
    const initialCustomerId = searchParams?.customerId || undefined
    const initialAmount = searchParams?.amount ? parseFloat(searchParams.amount) : undefined
    const initialTitle = searchParams?.title || undefined
    const initialLeadId = searchParams?.leadId || undefined
    const initialOrganizationId = searchParams?.organizationId || undefined
    const initialDocumentType = searchParams?.type === 'proforma' ? 'proforma' : 'standard'

    let customers: Customer[] = []
    let organizations: Organization[] = []
    let savedItems: SavedItem[] = []
    let inventoryItems: InventoryItem[] = []
    let limitStatus = { canCreate: true, count: 0, limit: 50 }
    let businessProfile: any = null

    try {
        const timeoutMs = 2500
        const withTimeout = <T,>(p: Promise<T>, fallback: T): Promise<T> =>
            Promise.race([
                p,
                new Promise<T>((resolve) => setTimeout(() => resolve(fallback), timeoutMs))
            ])

        const [c, orgs, s, inv, lim, bp] = await Promise.all([
            withTimeout(getCustomers().catch(() => [] as Customer[]), [] as Customer[]),
            withTimeout(getOrganizations().catch(() => [] as Organization[]), [] as Organization[]),
            withTimeout(getSavedItems().catch(() => [] as SavedItem[]), [] as SavedItem[]),
            withTimeout(getInventoryItems().catch(() => [] as InventoryItem[]), [] as InventoryItem[]),
            withTimeout(checkInvoiceLimit().catch(() => ({ canCreate: true, count: 0, limit: 50 })), { canCreate: true, count: 0, limit: 50 }),
            withTimeout(getBusinessProfile().catch(() => null), null)
        ])
        customers = c || []
        organizations = orgs || []
        savedItems = s || []
        inventoryItems = inv || []
        limitStatus = lim || { canCreate: true, count: 0, limit: 50 }
        businessProfile = bp
    } catch (err) {
        console.error('Error loading data for NewInvoicePage:', err)
    }

    // Check if user can create invoices
    if (!limitStatus.canCreate) {
        return (
            <div className="space-y-4 max-w-2xl">
                <Link href="/invoices">
                    <Button variant="ghost" className="gap-2">
                        <ArrowLeft className="h-4 w-4" />
                        Back to Invoices
                    </Button>
                </Link>

                <Card className="border-red-200 bg-red-50">
                    <CardHeader>
                        <div className="flex items-center gap-3">
                            <AlertTriangle className="h-6 w-6 text-red-600" />
                            <CardTitle className="text-red-900">Invoice Limit Reached</CardTitle>
                        </div>
                    </CardHeader>
                    <CardContent className="space-y-4">
                        {limitStatus.limit > 0 ? (
                            <>
                                <p className="text-red-800">
                                    You've reached the limit of {limitStatus.limit} invoices on the Free plan. 
                                    Upgrade to continue creating unlimited invoices.
                                </p>
                                <div className="bg-white border border-red-200 rounded-lg p-4">
                                    <p className="text-sm text-gray-700">
                                        <strong>Current usage:</strong> {limitStatus.count} / {limitStatus.limit} invoices
                                    </p>
                                </div>
                            </>
                        ) : (
                            <p className="text-red-800">
                                Your plan has expired or you don't have access to create invoices. 
                                Please upgrade to continue.
                            </p>
                        )}
                        
                        <div className="flex flex-wrap items-center gap-3 pt-2">
                            <InstantTrialButton planSlug="starter" label="Start 14-Day Free Pro Trial" />
                            <Link href="/pricing">
                                <Button variant="outline" className="border-slate-300">
                                    View All Plans
                                </Button>
                            </Link>
                        </div>

                        <div className="pt-4 border-t border-red-200">
                            <p className="text-xs text-gray-600">
                                💡 <strong>Pro tip:</strong> Get lifetime access for just ₹9,999 and never worry about limits again!
                            </p>
                        </div>
                    </CardContent>
                </Card>
            </div>
        )
    }

    return (
        <div className="min-h-screen bg-linear-to-br from-blue-50 via-white to-purple-50">
            <ImprovedInvoiceForm 
                customers={customers} 
                organizations={organizations}
                savedItems={savedItems} 
                inventoryItems={inventoryItems}
                initialCustomerId={initialCustomerId}
                initialOrganizationId={initialOrganizationId}
                initialAmount={initialAmount}
                initialTitle={initialTitle}
                initialLeadId={initialLeadId}
                initialDocumentType={initialDocumentType}
                businessProfile={businessProfile}
            />
        </div>
    )
}
