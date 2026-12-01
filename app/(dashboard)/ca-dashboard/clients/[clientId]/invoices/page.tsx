import { createClient } from '@/lib/supabase/server'
import { redirect, notFound } from 'next/navigation'
import { getClientInvoicesAndReportsForCA } from '@/lib/ca-portal-actions'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/Button'
import Link from 'next/link'
import { ArrowLeft, FileText, IndianRupee } from 'lucide-react'

export default async function CAClientInvoicesPage({
  params,
}: {
  params: Promise<{ clientId: string }>
}) {
  const { clientId } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const res = await getClientInvoicesAndReportsForCA(clientId)
  if (!res.authorized) notFound()

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center gap-4">
        <Link href={`/ca-dashboard/clients/${clientId}`}>
          <Button variant="outline" size="sm">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Client
          </Button>
        </Link>
        <div>
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <FileText className="h-7 w-7 text-blue-600" />
            Client Invoice Register
          </h1>
          <p className="text-sm text-gray-600">
            {res.profile?.business_name || res.profile?.business_email || clientId} • {res.invoices.length} invoices
          </p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>All Sales Invoices</CardTitle>
        </CardHeader>
        <CardContent>
          {res.invoices.length === 0 ? (
            <p className="text-sm text-gray-500 py-8 text-center">No invoices recorded for this client yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-gray-500">
                    <th className="py-2.5 px-3">Invoice #</th>
                    <th className="py-2.5 px-3">Date</th>
                    <th className="py-2.5 px-3">Customer</th>
                    <th className="py-2.5 px-3">Taxable</th>
                    <th className="py-2.5 px-3">GST</th>
                    <th className="py-2.5 px-3">Total</th>
                    <th className="py-2.5 px-3">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {res.invoices.map((inv: Record<string, unknown>) => {
                    const customer = inv.customer as { name?: string; gstin?: string } | null
                    return (
                      <tr key={String(inv.id)} className="border-b last:border-0">
                        <td className="py-2.5 px-3 font-medium">{String(inv.invoice_number || '')}</td>
                        <td className="py-2.5 px-3">
                          {inv.invoice_date ? new Date(String(inv.invoice_date)).toLocaleDateString() : '-'}
                        </td>
                        <td className="py-2.5 px-3">
                          <div>{customer?.name || 'Customer'}</div>
                          {customer?.gstin && <div className="text-xs text-gray-500">{customer.gstin}</div>}
                        </td>
                        <td className="py-2.5 px-3">₹{Number(inv.subtotal || 0).toLocaleString('en-IN')}</td>
                        <td className="py-2.5 px-3">₹{Number(inv.gst_amount || 0).toLocaleString('en-IN')}</td>
                        <td className="py-2.5 px-3 font-semibold flex items-center gap-0.5">
                          <IndianRupee className="h-3.5 w-3.5" />
                          {Number(inv.total ?? inv.total_amount ?? 0).toLocaleString('en-IN')}
                        </td>
                        <td className="py-2.5 px-3">
                          <Badge variant={inv.status === 'paid' ? 'default' : 'secondary'}>
                            {String(inv.status || 'draft').toUpperCase()}
                          </Badge>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
