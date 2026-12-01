import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { getCAActivityLog } from '@/lib/gst-advanced-actions'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import Link from 'next/link'
import { ArrowLeft, Activity } from 'lucide-react'

export default async function CAClientActivityPage({
  params,
}: {
  params: Promise<{ clientId: string }>
}) {
  const { clientId } = await params
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const logs = await getCAActivityLog(clientId)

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
            <Activity className="h-7 w-7 text-blue-600" />
            Client CA Activity Log
          </h1>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Audit Actions ({logs.length})</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {logs.length === 0 ? (
            <p className="text-sm text-gray-500 py-8 text-center">No activity logged for this client yet.</p>
          ) : (
            logs.map((entry) => (
              <div key={entry.id} className="p-3 border border-gray-200 rounded-lg">
                <p className="text-sm font-medium">{entry.activity_description}</p>
                <p className="text-xs text-gray-500 mt-1">
                  {entry.activity_type} • {new Date(entry.performed_at).toLocaleString()}
                </p>
              </div>
            ))
          )}
        </CardContent>
      </Card>
    </div>
  )
}
