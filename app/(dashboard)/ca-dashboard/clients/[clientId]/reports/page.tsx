import { createClient } from '@/lib/supabase/server'
import { redirect, notFound } from 'next/navigation'
import { getClientInvoicesAndReportsForCA } from '@/lib/ca-portal-actions'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import Link from 'next/link'
import { ArrowLeft, BarChart3, Download, IndianRupee } from 'lucide-react'

export default async function CAClientReportsPage({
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

  const totals = res.invoices.reduce(
    (acc, inv: Record<string, unknown>) => {
      acc.taxable += Number(inv.subtotal || 0)
      acc.cgst += Number(inv.cgst_amount || 0)
      acc.sgst += Number(inv.sgst_amount || 0)
      acc.igst += Number(inv.igst_amount || 0)
      acc.gross += Number(inv.total ?? inv.total_amount ?? 0)
      if (inv.status === 'paid') acc.collected += Number(inv.total ?? inv.total_amount ?? 0)
      return acc
    },
    { taxable: 0, cgst: 0, sgst: 0, igst: 0, gross: 0, collected: 0 }
  )

  const totalExpenses = res.expenses.reduce(
    (sum: number, exp: Record<string, unknown>) => sum + Number(exp.amount || exp.total || 0),
    0
  )

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          <Link href={`/ca-dashboard/clients/${clientId}`}>
            <Button variant="outline" size="sm">
              <ArrowLeft className="h-4 w-4 mr-2" />
              Back to Client
            </Button>
          </Link>
          <div>
            <h1 className="text-3xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
              <BarChart3 className="h-7 w-7 text-blue-600" />
              Client Financial & GST Reports
            </h1>
            <p className="text-sm text-gray-600">
              {res.profile?.business_name || res.profile?.business_email || clientId}
            </p>
          </div>
        </div>
        <a href={`/api/bookkeeping/tally-export?clientId=${clientId}`} download>
          <Button className="bg-emerald-600 hover:bg-emerald-700 text-white">
            <Download className="h-4 w-4 mr-2" /> Export Tally Prime XML
          </Button>
        </a>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-gray-600">Gross Turnover</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold flex items-center gap-1">
              <IndianRupee className="h-5 w-5" />
              {totals.gross.toLocaleString('en-IN')}
            </div>
            <p className="text-xs text-gray-500 mt-1">Taxable: ₹{totals.taxable.toLocaleString('en-IN')}</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-gray-600">Collected Revenue</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-emerald-600">
              ₹{totals.collected.toLocaleString('en-IN')}
            </div>
            <p className="text-xs text-gray-500 mt-1">
              Receivable: ₹{(totals.gross - totals.collected).toLocaleString('en-IN')}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-gray-600">Total Output GST</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-blue-600">
              ₹{(totals.cgst + totals.sgst + totals.igst).toLocaleString('en-IN')}
            </div>
            <p className="text-xs text-gray-500 mt-1">
              CGST ₹{totals.cgst.toLocaleString('en-IN')} • SGST ₹{totals.sgst.toLocaleString('en-IN')} • IGST ₹{totals.igst.toLocaleString('en-IN')}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-gray-600">Recorded Expenses</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-orange-600">
              ₹{totalExpenses.toLocaleString('en-IN')}
            </div>
            <p className="text-xs text-gray-500 mt-1">{res.expenses.length} expense entries</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Audit Workpaper Summary</CardTitle>
          <CardDescription>Net operating margin and GST split computed from verified client invoices.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2 text-sm">
          <div className="flex justify-between py-2 border-b">
            <span>Net Taxable Sales</span>
            <span className="font-semibold">₹{totals.taxable.toLocaleString('en-IN')}</span>
          </div>
          <div className="flex justify-between py-2 border-b">
            <span>Less: Recorded Expenses</span>
            <span className="font-semibold">₹{totalExpenses.toLocaleString('en-IN')}</span>
          </div>
          <div className="flex justify-between py-2 font-bold text-base">
            <span>Estimated Operating Surplus</span>
            <span className="text-emerald-700">₹{(totals.taxable - totalExpenses).toLocaleString('en-IN')}</span>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
