import { createClient } from '@/lib/supabase/server'
import { redirect, notFound } from 'next/navigation'
import { getExternalClientDetailAction } from '@/lib/ca-external-actions'
import { getGspConfigStatus } from '@/lib/gst-gsp'
import { ExternalWorkspaceClient } from './ExternalWorkspaceClient'
import Link from 'next/link'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/badge'
import { ArrowLeft, FileSpreadsheet } from 'lucide-react'

export default async function ExternalClientWorkspacePage({
  params,
}: {
  params: Promise<{ externalId: string }>
}) {
  const { externalId } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const [detail, gspStatus] = await Promise.all([
    getExternalClientDetailAction(externalId),
    Promise.resolve(getGspConfigStatus()),
  ])

  if (!detail.workspace) notFound()

  return (
    <div className="p-4 sm:p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 min-w-0">
          <Link href="/ca-dashboard/clients" className="shrink-0">
            <Button variant="outline" size="sm">
              <ArrowLeft className="h-4 w-4 mr-2" />
              All Clients
            </Button>
          </Link>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
                <FileSpreadsheet className="h-6 w-6 sm:h-7 sm:w-7 text-emerald-600 shrink-0" />
                <span>{detail.workspace.business_name}</span>
              </h1>
              <Badge className="bg-emerald-100 text-emerald-800">
                {detail.workspace.source_platform}
              </Badge>
              {detail.workspace.gstin && (
                <Badge variant="outline">{detail.workspace.gstin}</Badge>
              )}
            </div>
            <p className="text-sm text-gray-600 mt-1">
              External Client Ingestion & Audit Workbench • FY {detail.workspace.financial_year}
            </p>
          </div>
        </div>
      </div>

      <ExternalWorkspaceClient
        workspace={detail.workspace}
        initialEntries={detail.entries}
        initialSummary={detail.summary}
        initialDocuments={detail.documents}
        gspConfigured={gspStatus.configured}
      />
    </div>
  )
}
