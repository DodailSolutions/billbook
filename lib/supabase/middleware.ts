import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { PASSWORD_RECOVERY_COOKIE, isRecoverySessionAccessToken } from '@/lib/auth-recovery'

/**
 * Add security headers to response
 */
function addSecurityHeaders(response: NextResponse): NextResponse {
    // Prevent clickjacking
    response.headers.set('X-Frame-Options', 'DENY')
    
    // Prevent MIME type sniffing
    response.headers.set('X-Content-Type-Options', 'nosniff')
    
    // Enable XSS filter
    response.headers.set('X-XSS-Protection', '1; mode=block')
    
    // Referrer policy
    response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
    
    // Permissions policy - allow camera on self for CCTV biometric kiosk and scanning
    response.headers.set(
        'Permissions-Policy',
        'camera=(self), microphone=(), geolocation=(), interest-cohort=()'
    )
    
    // Content Security Policy (CSP)
    const csp = [
        "default-src 'self'",
        "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://checkout.razorpay.com https://www.googletagmanager.com",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' https://fonts.gstatic.com data:",
        "img-src 'self' data: https: blob:",
        "connect-src 'self' https://*.supabase.co https://api.razorpay.com wss://*.supabase.co https://fonts.googleapis.com https://fonts.gstatic.com",
        "frame-src 'self' https://api.razorpay.com",
        "object-src 'none'",
        "base-uri 'self'",
        "form-action 'self'",
        "frame-ancestors 'none'",
        "upgrade-insecure-requests"
    ].join('; ')
    
    response.headers.set('Content-Security-Policy', csp)
    
    // Strict Transport Security (HTTPS only)
    if (process.env.NODE_ENV === 'production') {
        response.headers.set(
            'Strict-Transport-Security',
            'max-age=31536000; includeSubDomains; preload'
        )
    }
    
    return response
}

export async function updateSession(request: NextRequest) {
    try {
        let supabaseResponse = NextResponse.next({
            request,
        })

        const pathname = request.nextUrl.pathname
        const hasRecoveryCookie = request.cookies.get(PASSWORD_RECOVERY_COOKIE)?.value === '1'
        const isProtectedPortalRoute =
            pathname.startsWith('/dashboard') ||
            pathname.startsWith('/employee') ||
            pathname.startsWith('/hr-dashboard') ||
            pathname.startsWith('/manager-dashboard') ||
            pathname.startsWith('/finance-dashboard') ||
            pathname.startsWith('/sales-dashboard') ||
            pathname.startsWith('/it-dashboard') ||
            pathname.startsWith('/ca-dashboard') ||
            pathname.startsWith('/admin')

        const needsAuthLookup =
            isProtectedPortalRoute ||
            pathname.startsWith('/login') ||
            pathname.startsWith('/signup') ||
            pathname.startsWith('/reset-password')

        // Skip Supabase user lookup for public routes to reduce TTFB.
        if (!needsAuthLookup && !hasRecoveryCookie) {
            return addSecurityHeaders(supabaseResponse)
        }

        const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
        const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

        if (!supabaseUrl || !supabaseKey) {
            console.error('Missing Supabase environment variables')
            return addSecurityHeaders(supabaseResponse)
        }

        const supabase = createServerClient(
            supabaseUrl,
            supabaseKey,
            {
                cookies: {
                    getAll() {
                        return request.cookies.getAll()
                    },
                    setAll(cookiesToSet) {
                        cookiesToSet.forEach(({ name, value }) =>
                            request.cookies.set(name, value)
                        )
                        supabaseResponse = NextResponse.next({
                            request,
                        })
                        cookiesToSet.forEach(({ name, value, options }) =>
                            supabaseResponse.cookies.set(name, value, options)
                        )
                    },
                },
            }
        )

        const {
            data: { user },
        } = await supabase.auth.getUser()

        let inRecovery = hasRecoveryCookie
        if (user && !inRecovery) {
            const { data: { session } } = await supabase.auth.getSession()
            inRecovery = isRecoverySessionAccessToken(session?.access_token)
        }

        // Never allow an uncompleted password-recovery session to auto-enter dashboards or bypass reset-password
        if (user && inRecovery && (isProtectedPortalRoute || pathname.startsWith('/login') || pathname.startsWith('/signup'))) {
            const url = request.nextUrl.clone()
            url.pathname = '/reset-password'
            url.search = ''
            return addSecurityHeaders(NextResponse.redirect(url))
        }

        // Protect /dashboard and /employee portals
        if ((pathname.startsWith('/dashboard') || pathname.startsWith('/employee')) && !user) {
            const url = request.nextUrl.clone()
            url.pathname = '/login'
            return addSecurityHeaders(NextResponse.redirect(url))
        }

        // Note: Authenticated /login and /signup redirects are handled in the page Server Components
        // via resolveUserPortalContext so employees, HR, managers, and CAs route to their proper portals.

        return addSecurityHeaders(supabaseResponse)
    } catch (error) {
        console.error('Middleware error:', error)
        return addSecurityHeaders(NextResponse.next({
            request,
        }))
    }
}
