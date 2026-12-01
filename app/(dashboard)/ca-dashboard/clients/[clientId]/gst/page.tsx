import { createClient } from '@/lib/supabase/server'
import { redirect, notFound } from 'next/navigation'
import { getClientGSTWorkspaceForCA } from '@/lib/ca-portal-actions'
import { CAGstFilingClient } from './CAGstFilingClient'
import Link from 'next/link'
import { Button } from '@/components/ui/Button'
import { ArrowLeft, Shield } from 'lucide-react'

export default async function ClientGSTFilingPage({
  params,
}: {
  params: Promise<{ clientId: string }>
}) {
  const { clientId } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const workspace = await getClientGSTWorkspaceForCA(clientId)
  if (!workspace.authorized) notFound()

  return (
    <div className="p-4 sm:p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 min-w-0">
          <Link href={`/ca-dashboard/clients/${clientId}`} className="shrink-0">
            <Button variant="outline" size="sm">
              <ArrowLeft className="h-4 w-4 mr-2" />
              Back to Client
            </Button>
          </Link>
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
              <Shield className="h-6 w-6 sm:h-7 sm:w-7 text-blue-600 shrink-0" />
              <span>Client GST Filing & Reconciliation</span>
            </h1>
            <p className="text-gray-600 text-sm mt-1">
              Review GSTR-1 & GSTR-3B returns, export JSON, resolve ITC mismatches, and file with ARN.
            </p>
          </div>
        </div>
      </div>

      <CAGstFilingClient
        clientId={clientId}
        canFileReturns={workspace.canFileReturns}
        initialGstr1={workspace.gstr1Records}
        initialGstr3b={workspace.gstr3bRecords}
        initialAlerts={workspace.alerts}
      />
    </div>
  )
}
