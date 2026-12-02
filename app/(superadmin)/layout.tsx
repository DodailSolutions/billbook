import { redirect } from 'next/navigation'
import { checkSuperAdminAccess } from '@/lib/admin-auth'
import { createClient } from '@/lib/supabase/server'
import { resolveUserPortalContext } from '@/lib/auth-routing'
import { AdminSidebar } from "@/components/AdminSidebar"
import { MobileAdminSidebar } from "@/components/MobileAdminSidebar"

export default async function SuperAdminLayout({
    children,
}: {
    children: React.ReactNode
}) {
    const isSuperAdmin = await checkSuperAdminAccess()

    if (!isSuperAdmin) {
        const supabase = await createClient()
        const { data: { user } } = await supabase.auth.getUser()
        if (!user) {
            redirect('/login')
        }
        const portalCtx = await resolveUserPortalContext(supabase, user)
        redirect(portalCtx.portalRoute)
    }

    return (
        <div className="h-full relative flex">
            {/* Mobile Sidebar */}
            <MobileAdminSidebar />
            
            {/* Desktop Sidebar */}
            <div className="hidden lg:block h-screen sticky top-0 z-80">
                <AdminSidebar />
            </div>
            
            {/* Main Content */}
            <main className="flex-1 min-w-0 min-h-screen bg-linear-to-br from-slate-50 via-white to-slate-50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950">
                {/* Mobile/tablet top padding for fixed header */}
                <div className="p-4 md:p-8 pt-20 lg:pt-8 pb-24 lg:pb-8">
                    {children}
                </div>
            </main>
        </div>
    )
}
