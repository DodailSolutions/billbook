'use client'

import { useEffect } from 'react'
import { useParams, useRouter } from 'next/navigation'
import { Card } from '@/components/ui/Card'

/**
 * Redirect page for old CA Profile route
 * This page redirects to the new standalone CA Profile at /ca-marketplace/[caId]
 */
export default function CAProfileRedirect() {
  const router = useRouter()
  const params = useParams<{ caId: string }>()
  const caId = params?.caId || ''

  useEffect(() => {
    if (!caId) return
    // Redirect to the new standalone CA profile
    router.replace(`/ca-marketplace/${caId}`)
  }, [router, caId])

  return (
    <div className="container max-w-6xl mx-auto py-16 px-4">
      <Card className="p-12 text-center">
        <div className="inline-block animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600 mb-4" />
        <p className="text-lg text-gray-600">Redirecting to CA Profile...</p>
      </Card>
    </div>
  )
}
