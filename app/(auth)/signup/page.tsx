import { SignupPageContent } from "./SignupPageContent"
import { createClient } from "@/lib/supabase/server"
import { resolveUserPortalContext } from "@/lib/auth-routing"
import { PASSWORD_RECOVERY_COOKIE, isRecoverySessionAccessToken } from "@/lib/auth-recovery"
import { cookies } from "next/headers"
import { redirect } from "next/navigation"

export const dynamic = 'force-dynamic'

export default async function SignupPage(props: { 
    searchParams: Promise<{ 
        message?: string; 
        error?: string; 
        error_description?: string; 
        plan?: string; 
        redirect?: string; 
        payment?: string;
        trial?: string;
    }> 
}) {
    const supabase = await createClient()
    const [{ data: { user } }, { data: { session } }, cookieStore] = await Promise.all([
        supabase.auth.getUser(),
        supabase.auth.getSession(),
        cookies(),
    ])

    const inRecovery =
        cookieStore.get(PASSWORD_RECOVERY_COOKIE)?.value === '1' ||
        isRecoverySessionAccessToken(session?.access_token)

    if (user && !inRecovery) {
        const portalCtx = await resolveUserPortalContext(supabase, user)
        redirect(portalCtx.portalRoute)
    }

    const searchParams = await props.searchParams
    const rawError = searchParams.error_description || searchParams.error || searchParams.message
    const errorMessage = rawError && rawError !== '{}' && rawError !== 'null' && rawError !== 'undefined' && rawError.trim() !== ''
        ? rawError
        : undefined

    return <SignupPageContent 
        searchParams={{
            ...searchParams,
            message: errorMessage
        }} 
    />
}
