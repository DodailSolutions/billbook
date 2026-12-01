import { createClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { getCALeadsWorkspace } from '@/lib/ca-portal-actions'
import { CALeadsClientView } from './CALeadsClientView'
import Link from 'next/link'
import { Button } from '@/components/ui/Button'
import { ArrowLeft, Briefcase } from 'lucide-react'

export default async function CALeadsPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const workspace = await getCALeadsWorkspace()

  return (
    <div className="p-4 sm:p-6 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 min-w-0">
          <Link href="/ca-dashboard" className="shrink-0">
            <Button variant="outline" size="sm">
              <ArrowLeft className="h-4 w-4 mr-2" />
              Back to CA Dashboard
            </Button>
          </Link>
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
              <Briefcase className="h-6 w-6 sm:h-7 sm:w-7 text-blue-600 shrink-0" />
              <span>CA Leads & Work Assignments</span>
            </h1>
            <p className="text-gray-600 text-sm mt-1">
              Respond to incoming marketplace leads, manage proposals, and accept client collaboration invites.
            </p>
          </div>
        </div>
      </div>

      <CALeadsClientView initialData={workspace} />
    </div>
  )
}
