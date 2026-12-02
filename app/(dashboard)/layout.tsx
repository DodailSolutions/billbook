import { Sidebar } from "@/components/Sidebar"
import { MobileSidebar } from "@/components/MobileSidebar"
import { PlanExpiryChecker } from "@/components/PlanExpiryChecker"
import { SupportChatbot } from "@/components/SupportChatbot"
import { BarcodeRightSidebar } from "@/components/barcode/BarcodeRightSidebar"
import { FirstTimeOnboardingTour } from "@/components/onboarding/FirstTimeOnboardingTour"
import { createClient } from "@/lib/supabase/server"
import { resolveUserPortalContext } from "@/lib/auth-routing"
import { redirect } from "next/navigation"

export default async function DashboardLayout({
    children,
}: {
    children: React.ReactNode
}) {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) {
        redirect('/login')
    }

    const portalCtx = await resolveUserPortalContext(supabase, user)
    if (portalCtx.isEmployeePortalUser) {
        redirect('/employee/dashboard')
    }

    return (
        <div className="min-h-screen relative flex w-full bg-slate-50 dark:bg-slate-950">
            <PlanExpiryChecker />
            
            {/* Mobile Sidebar */}
            <MobileSidebar portalRole={portalCtx.role} />
            
            {/* Desktop Sidebar */}
            <div className="hidden lg:block h-screen sticky top-0 z-80 bg-gray-900">
                <Sidebar portalRole={portalCtx.role} />
            </div>
            
            {/* Main Content */}
            <main className="flex-1 min-w-0 min-h-screen bg-linear-to-br from-slate-50 via-white to-slate-50">
                {/* Add top padding on mobile/tablet for fixed header */}
                <div className="p-4 md:p-8 pt-20 lg:pt-8 pb-24 lg:pb-8">
                    {children}
                </div>
            </main>

            {/* Live Customer Support & Admin Chatbot */}
            <SupportChatbot />

            {/* Quick Barcode & Scanner Right Sidebar */}
            <BarcodeRightSidebar />

            {/* Interactive Step-by-Step Onboarding Walkthrough */}
            <FirstTimeOnboardingTour />
        </div>
    )
}
