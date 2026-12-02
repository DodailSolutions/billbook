import { redirect } from "next/navigation"
import { createClient } from "@/lib/supabase/server"
import { resolveUserPortalContext } from "@/lib/auth-routing"
import { getDashboardStats } from "./actions"
import { DashboardTabs } from "./DashboardTabs"

export default async function DashboardPage() {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (user) {
        const portalCtx = await resolveUserPortalContext(supabase, user)
        if (portalCtx.portalRoute !== '/dashboard' && portalCtx.portalRoute !== '/ca-dashboard') {
            redirect(portalCtx.portalRoute)
        }
    }

    const stats = await getDashboardStats()

    return (
        <DashboardTabs stats={stats} />
    )
}
