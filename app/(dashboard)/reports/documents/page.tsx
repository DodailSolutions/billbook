import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { listVaultDocumentsAction } from '@/lib/ca-vault-actions'
import { DocumentVaultClient } from '@/components/ca/DocumentVaultClient'
import Link from 'next/link'
import { Button } from '@/components/ui/Button'
import { ArrowLeft, FolderOpen } from 'lucide-react'

export default async function ClientReportsDocumentsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const vault = await listVaultDocumentsAction(user.id)

  return (
    <div className="p-4 sm:p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 min-w-0">
          <Link href="/reports" className="shrink-0">
            <Button variant="outline" size="sm">
              <ArrowLeft className="h-4 w-4 mr-2" />
              Back to Reports
            </Button>
          </Link>
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
              <FolderOpen className="h-6 w-6 sm:h-7 sm:w-7 text-blue-600 shrink-0" />
              <span>CA Shared Document Vault</span>
            </h1>
            <p className="text-gray-600 text-sm mt-1">
              Upload bank statements, purchase bills, and retrieve filed GST acknowledgements from your CA.
            </p>
          </div>
        </div>
        <Link href="/settings/ca-access">
          <Button variant="outline" size="sm">Manage CA Access</Button>
        </Link>
      </div>

      <DocumentVaultClient
        clientId={user.id}
        clientLabel="Your Business"
        viewerRole="client"
        initialDocuments={vault.documents}
      />
    </div>
  )
}
