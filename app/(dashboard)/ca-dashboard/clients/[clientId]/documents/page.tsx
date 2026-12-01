import { createClient } from '@/lib/supabase/server'
import { redirect, notFound } from 'next/navigation'
import { listVaultDocumentsAction } from '@/lib/ca-vault-actions'
import { getCAClients } from '@/lib/gst-advanced-actions'
import { DocumentVaultClient } from '@/components/ca/DocumentVaultClient'
import Link from 'next/link'
import { Button } from '@/components/ui/Button'
import { ArrowLeft, FolderOpen } from 'lucide-react'

export default async function CAClientDocumentsPage({
  params,
}: {
  params: Promise<{ clientId: string }>
}) {
  const { clientId } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const [vault, clients] = await Promise.all([
    listVaultDocumentsAction(clientId),
    getCAClients(),
  ])

  if (!vault.authorized) notFound()
  const client = clients.find((c) => c.client_user_id === clientId)

  return (
    <div className="p-4 sm:p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 min-w-0">
        <Link href={`/ca-dashboard/clients/${clientId}`} className="shrink-0">
          <Button variant="outline" size="sm">
            <ArrowLeft className="h-4 w-4 mr-2" />
            Back to Client
          </Button>
        </Link>
        <div className="min-w-0">
          <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
            <FolderOpen className="h-6 w-6 sm:h-7 sm:w-7 text-blue-600 shrink-0" />
            <span>CA-Client Document Vault</span>
          </h1>
          <p className="text-gray-600 text-sm mt-1">
            Secure workpapers, bank statements, and filed GST acknowledgements for {client?.client_email || clientId}.
          </p>
        </div>
      </div>

      <DocumentVaultClient
        clientId={clientId}
        clientLabel={client?.client_email || 'Client'}
        viewerRole="ca"
        initialDocuments={vault.documents}
      />
    </div>
  )
}
