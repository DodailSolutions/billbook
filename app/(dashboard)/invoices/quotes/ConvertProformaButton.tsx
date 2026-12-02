'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/Button'
import { convertProformaToInvoice } from '@/lib/advanced-invoice-actions'
import { ArrowRight, Loader2 } from 'lucide-react'

export function ConvertProformaButton({ proformaId }: { proformaId: string }) {
    const [loading, setLoading] = useState(false)
    const router = useRouter()

    const handleConvert = async () => {
        setLoading(true)
        try {
            const res = await convertProformaToInvoice(proformaId)
            if (res.success && res.invoice_id) {
                router.push(`/invoices/${res.invoice_id}`)
                router.refresh()
            } else {
                alert(res.error || 'Could not convert proforma invoice')
            }
        } catch {
            alert('An error occurred while converting proforma invoice')
        } finally {
            setLoading(false)
        }
    }

    return (
        <Button
            size="sm"
            onClick={handleConvert}
            disabled={loading}
            className="h-7 px-2.5 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white gap-1"
        >
            {loading ? <Loader2 className="h-3 w-3 animate-spin" /> : <ArrowRight className="h-3 w-3" />}
            Convert to Tax Invoice
        </Button>
    )
}
