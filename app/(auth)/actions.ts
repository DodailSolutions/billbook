'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { cookies, headers } from 'next/headers'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { resolveUserPortalContext } from '@/lib/auth-routing'
import { PASSWORD_RECOVERY_COOKIE, PASSWORD_RECOVERY_INTENT_COOKIE, isRecoverySessionAccessToken } from '@/lib/auth-recovery'
import { sendWelcomeEmail } from '@/lib/email'
import { INDUSTRY_CATALOG_PRESETS } from '@/lib/industry-catalog-presets'
import type { BusinessType } from '@/lib/business-profile-types'

export async function login(formData: FormData) {
    const supabase = await createClient()

    const email = formData.get('email') as string
    const password = formData.get('password') as string
    const redirectUrl = formData.get('redirect') as string

    if (!email || !password) {
        redirect('/login?message=' + encodeURIComponent('Email and password are required'))
    }

    const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
    })

    if (error) {
        console.error('Login error:', error.message, error.status)
        
        // Provide specific error messages based on error type
        let errorMessage = 'Could not authenticate user'
        
        if (error.message.includes('Invalid login credentials')) {
            errorMessage = 'Invalid email or password. Please check and try again.'
        } else if (error.message.includes('Email not confirmed')) {
            errorMessage = 'Please check your email to confirm your account before logging in.'
        } else if (error.message.includes('User not found')) {
            errorMessage = 'No account found with this email. Please sign up first.'
        } else if (error.message.includes('too many')) {
            errorMessage = 'Too many login attempts. Please try again later.'
        } else {
            errorMessage = error.message || 'Could not authenticate user'
        }
        
        // Propagate redirect URL on login failure too
        const failureRedirectSuffix = redirectUrl ? `&redirect=${encodeURIComponent(redirectUrl)}` : ''
        redirect(`/login?message=${encodeURIComponent(errorMessage)}${failureRedirectSuffix}`)
    }

    if (!data.session) {
        const failureRedirectSuffix = redirectUrl ? `&redirect=${encodeURIComponent(redirectUrl)}` : ''
        redirect(`/login?message=${encodeURIComponent('Please check your email to confirm your account first')}${failureRedirectSuffix}`)
    }

    const cookieStore = await cookies()
    cookieStore.delete(PASSWORD_RECOVERY_COOKIE)
    cookieStore.delete(PASSWORD_RECOVERY_INTENT_COOKIE)

    const portalCtx = await resolveUserPortalContext(supabase, data.user)

    revalidatePath('/', 'layout')
    
    if (redirectUrl) {
        if (portalCtx.isEmployeePortalUser && (redirectUrl === '/dashboard' || redirectUrl === '/')) {
            redirect('/employee/dashboard')
        }
        redirect(redirectUrl)
    } else {
        redirect(portalCtx.portalRoute)
    }
}

export async function signup(formData: FormData) {
    try {
        const supabase = await createClient()

        const email = formData.get('email') as string
        const password = formData.get('password') as string
        const fullName = formData.get('fullName') as string
        const businessType = formData.get('businessType') as string
        const businessName = formData.get('businessName') as string
        const ownerName = formData.get('ownerName') as string
        const businessAddress = formData.get('businessAddress') as string
        const businessPhone = formData.get('businessPhone') as string
        const businessEmail = formData.get('businessEmail') as string
        const gstin = formData.get('gstin') as string
        const selectedPlan = formData.get('selectedPlan') as string
        const redirectAfter = formData.get('redirectAfter') as string
        const isTrial = formData.get('isTrial') === 'true' || (selectedPlan && selectedPlan !== 'free' && redirectAfter !== 'checkout')

        // Log for debugging
        console.log('Signup attempt for:', email, 'with plan:', selectedPlan, 'redirect:', redirectAfter)

        if (!email || !password || !fullName) {
            return redirect('/signup?message=' + encodeURIComponent('Missing required fields'))
        }

        const { data, error } = await supabase.auth.signUp({
            email,
            password,
            options: {
                data: {
                    full_name: fullName,
                    business_type: businessType,
                    business_name: businessName,
                    owner_name: ownerName || fullName,
                    business_address: businessAddress,
                    business_phone: businessPhone,
                    business_email: businessEmail || email,
                    gstin: gstin,
                    selected_plan: selectedPlan || 'free',
                    is_trial: isTrial,
                },
                emailRedirectTo: `${process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL || 'https://billbooky.dodail.com'}/auth/callback`
            }
        })

        if (error) {
            console.error('Supabase signup error:', error)
            const errorMsg = error.message && error.message !== '{}' ? error.message : 'Signup failed. Please check your details and try again.'
            return redirect('/signup?message=' + encodeURIComponent(errorMsg))
        }

        // Check if email confirmation is required
        if (data?.user?.identities?.length === 0) {
            return redirect('/login?message=' + encodeURIComponent('User already exists. Please login.'))
        }

        // If user is created, store business profile & trial subscription (using admin client to bypass RLS)
        if (data?.user) {
            const userId = data.user.id
            console.log('User created successfully:', userId)
            
            try {
                let dbClient = supabase
                try {
                    if (process.env.SUPABASE_SERVICE_ROLE_KEY) {
                        dbClient = await createAdminClient()
                    }
                } catch (adminClientErr) {
                    console.warn('Could not init adminClient for signup, falling back to user client:', adminClientErr)
                }

                const { error: profileError } = await dbClient
                    .from('user_profiles')
                    .upsert({
                        id: userId,
                        role: 'user',
                        business_name: businessName || undefined,
                        business_type: businessType || undefined,
                        owner_name: ownerName || fullName || undefined,
                        business_address: businessAddress || undefined,
                        business_phone: businessPhone || undefined,
                        business_email: businessEmail || email || undefined,
                        gstin: gstin || undefined,
                        status: 'active',
                        plan_name: selectedPlan || 'free'
                    }, { onConflict: 'id' })

                if (profileError) {
                    console.error('Profile creation error:', profileError)
                } else {
                    console.log('Profile created successfully')
                }

                // Initialize invoice_settings with the chosen business_type & seed initial catalog
                try {
                    await dbClient
                        .from('invoice_settings')
                        .upsert({
                            user_id: userId,
                            business_type: businessType || 'retail',
                            updated_at: new Date().toISOString()
                        }, { onConflict: 'user_id' })

                    const verticalKey: BusinessType = (businessType && businessType in INDUSTRY_CATALOG_PRESETS) 
                        ? (businessType as BusinessType) 
                        : 'retail'
                    const starterItems = INDUSTRY_CATALOG_PRESETS[verticalKey]
                    if (starterItems && starterItems.length > 0) {
                        const itemsToInsert = starterItems.map(p => ({
                            user_id: userId,
                            name: p.name,
                            unit_price: p.unit_price,
                            gst_rate: p.gst_rate,
                            hsn_sac_code: p.hsn_sac_code || null,
                            description: p.description || p.name
                        }))
                        await dbClient.from('saved_items').insert(itemsToInsert)
                    }
                } catch (settingsInitErr) {
                    console.warn('Could not auto-seed invoice settings and catalog on signup:', settingsInitErr)
                }

                // If this is a trial or free signup, create subscription record immediately
                if (selectedPlan && selectedPlan !== 'free' && isTrial) {
                    try {
                        const { data: planData } = await dbClient
                            .from('subscription_plans')
                            .select('id')
                            .eq('slug', selectedPlan)
                            .maybeSingle()

                        if (planData?.id) {
                            const now = new Date()
                            const trialEnd = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000)
                            await dbClient.from('user_subscriptions').upsert({
                                user_id: userId,
                                plan_id: planData.id,
                                status: 'trial',
                                start_date: now.toISOString(),
                                end_date: trialEnd.toISOString(),
                                trial_ends_at: trialEnd.toISOString(),
                                payment_method: 'free_trial'
                            }, { onConflict: 'user_id' })
                        }
                    } catch (subErr) {
                        console.warn('Could not auto-create trial subscription on signup:', subErr)
                    }
                }

                // Send welcome email (non-blocking - don't fail signup if email fails)
                try {
                    console.log('📧 Attempting to send welcome email to:', email)
                    const emailResult = await sendWelcomeEmail({
                        to: email,
                        name: fullName || ownerName || email.split('@')[0],
                        businessName: businessName || undefined,
                        businessType: businessType || undefined
                    })
                    
                    if (emailResult.success) {
                        console.log('✅ Welcome email sent successfully')
                    } else {
                        console.warn('⚠️ Welcome email failed to send, but signup continues:', emailResult.error)
                    }
                } catch (emailError) {
                    console.error('⚠️ Error sending welcome email (non-blocking):', emailError)
                    // Continue anyway - don't fail signup if email fails
                }
            } catch (err) {
                console.error('Profile creation exception:', err)
                // Continue anyway - profile can be created later
            }
        }

        // If paid plan selected and session exists, redirect to payment
        // OR if redirectAfter is 'checkout', go to checkout even without session (for paid plans)
        if ((data?.session || redirectAfter === 'checkout') && selectedPlan && selectedPlan !== 'free') {
            console.log('Redirecting to checkout for plan:', selectedPlan)
            return redirect(`/pricing?checkout=${selectedPlan}`)
        }

        // If email confirmation is required, show message
        if (data?.user && !data?.session) {
            return redirect('/login?message=' + encodeURIComponent('Check your email to confirm your account before logging in.'))
        }

        revalidatePath('/', 'layout')
        if (redirectAfter) {
            return redirect(redirectAfter)
        }
        return redirect('/dashboard')
    } catch (error) {
        // All redirect() calls throw NEXT_REDIRECT errors - we must let them through
        // Check if this is a Next.js redirect (don't catch these)
        if (error && typeof error === 'object' && 'digest' in error) {
            // This is a redirect, re-throw it to complete the navigation
            throw error
        }
        
        // Only catch and handle actual errors
        console.error('Signup exception:', error)
        let errorMessage = error instanceof Error ? error.message : 'An error occurred during signup'
        if (!errorMessage || errorMessage === '{}' || typeof errorMessage !== 'string') {
            errorMessage = 'An error occurred during signup. Please try again.'
        }
        return redirect('/signup?message=' + encodeURIComponent(errorMessage))
    }
}

export async function signout() {
    const supabase = await createClient()
    const cookieStore = await cookies()
    cookieStore.delete(PASSWORD_RECOVERY_COOKIE)
    cookieStore.delete(PASSWORD_RECOVERY_INTENT_COOKIE)
    await supabase.auth.signOut()
    return redirect('/login')
}

async function getRequestBaseUrl(): Promise<string> {
    try {
        const hdrs = await headers()
        const originHeader = hdrs.get('origin')
        if (originHeader && originHeader.startsWith('http')) {
            return originHeader.replace(/\/+$/, '')
        }
        const host = hdrs.get('x-forwarded-host') || hdrs.get('host')
        if (host) {
            const proto = hdrs.get('x-forwarded-proto') || (host.includes('localhost') || host.startsWith('127.') ? 'http' : 'https')
            return `${proto}://${host}`.replace(/\/+$/, '')
        }
    } catch {
        // Fallback to configured site URL below
    }
    return (process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL || 'https://billbooky.dodail.in').replace(/\/+$/, '')
}

export async function resetPassword(formData: FormData) {
    console.log('🔍 resetPassword action called')
    
    const email = (formData.get('email') as string || '').trim()
    console.log('📧 Email received:', email)

    // Validation
    if (!email) {
        console.log('❌ Email validation failed: empty')
        redirect('/forgot-password?error=' + encodeURIComponent('Please enter your email address'))
    }

    // Basic email format validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!emailRegex.test(email)) {
        console.log('❌ Email validation failed: invalid format')
        redirect('/forgot-password?error=' + encodeURIComponent('Please enter a valid email address'))
    }

    const supabase = await createClient()
    const baseUrl = await getRequestBaseUrl()
    
    // Supabase requires the redirect URL to go through /auth/callback
    // The callback will then redirect to /reset-password
    const redirectUrl = `${baseUrl}/auth/callback?type=recovery&next=/reset-password`
    
    console.log('🚀 Calling Supabase resetPasswordForEmail')
    console.log('📍 Redirect URL:', redirectUrl)

    const { data, error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: redirectUrl
    })

    console.log('📨 Supabase response:', { data, error })

    if (error) {
        console.error('❌ Supabase error:', {
            message: error.message,
            status: error.status,
            code: error.code,
            name: error.name
        })
        
        // Handle specific error cases
        if (error.message.includes('rate limit')) {
            redirect('/forgot-password?error=' + encodeURIComponent('Too many requests. Please try again in a few minutes.'))
        }
        
        if (error.message.includes('Invalid email')) {
            redirect('/forgot-password?error=' + encodeURIComponent('Please enter a valid email address'))
        }
        
        // For user not found, show success anyway (security best practice)
        if (error.message.includes('User not found') || error.status === 400) {
            console.log('✅ User not found - showing success for security')
            return redirect('/forgot-password?success=true&email=' + encodeURIComponent(email))
        }
        
        // Generic error with actual error message for debugging
        redirect('/forgot-password?error=' + encodeURIComponent(`Error: ${error.message}`))
    }

    console.log('✅ Reset email sent successfully')
    const cookieStore = await cookies()
    cookieStore.set(PASSWORD_RECOVERY_INTENT_COOKIE, '1', {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 15,
        secure: process.env.NODE_ENV === 'production',
    })
    // Always show success even if email doesn't exist (security best practice)
    redirect('/forgot-password?success=true&email=' + encodeURIComponent(email))
}

export async function markPasswordRecoverySession() {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return

    const cookieStore = await cookies()
    cookieStore.delete(PASSWORD_RECOVERY_INTENT_COOKIE)
    cookieStore.set(PASSWORD_RECOVERY_COOKIE, '1', {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 60 * 15,
        secure: process.env.NODE_ENV === 'production',
    })
}

export async function updatePassword(formData: FormData) {
    const supabase = await createClient()
    const password = formData.get('password') as string
    const confirmPassword = formData.get('confirmPassword') as string | null

    if (!password) {
        redirect('/reset-password?message=' + encodeURIComponent('Password is required'))
    }

    if (password.length < 6) {
        redirect('/reset-password?message=' + encodeURIComponent('Password must be at least 6 characters'))
    }

    if (confirmPassword !== null && password !== confirmPassword) {
        redirect('/reset-password?message=' + encodeURIComponent('Passwords do not match'))
    }

    const { data: { user }, error: userError } = await supabase.auth.getUser()
    if (userError || !user) {
        redirect('/reset-password?message=' + encodeURIComponent('Your password reset link has expired or is invalid. Please request a new reset link.'))
    }

    const { error } = await supabase.auth.updateUser({
        password: password
    })

    if (error) {
        console.error('Password update error:', error)
        redirect('/reset-password?message=' + encodeURIComponent(error.message))
    }

    // Clear recovery flag and sign out the temporary recovery session so the user
    // is not auto-logged-in and can explicitly sign in with their new password.
    const cookieStore = await cookies()
    cookieStore.delete(PASSWORD_RECOVERY_COOKIE)
    cookieStore.delete(PASSWORD_RECOVERY_INTENT_COOKIE)
    await supabase.auth.signOut()

    redirect('/login?message=' + encodeURIComponent('Password updated successfully! Please login with your new password.'))
}

export async function cancelPasswordRecovery() {
    const supabase = await createClient()
    const cookieStore = await cookies()
    cookieStore.delete(PASSWORD_RECOVERY_COOKIE)
    cookieStore.delete(PASSWORD_RECOVERY_INTENT_COOKIE)
    await supabase.auth.signOut()
    redirect('/login')
}

export async function getPublicAuthPortalState(): Promise<{
    authenticated: boolean
    portalRoute: string
}> {
    try {
        const supabase = await createClient()
        const [{ data: { user } }, { data: { session } }, cookieStore] = await Promise.all([
            supabase.auth.getUser(),
            supabase.auth.getSession(),
            cookies(),
        ])

        const inRecovery =
            cookieStore.get(PASSWORD_RECOVERY_COOKIE)?.value === '1' ||
            isRecoverySessionAccessToken(session?.access_token)

        if (!user || inRecovery) {
            return { authenticated: false, portalRoute: '/dashboard' }
        }

        const portalCtx = await resolveUserPortalContext(supabase, user)
        return { authenticated: true, portalRoute: portalCtx.portalRoute }
    } catch {
        return { authenticated: false, portalRoute: '/dashboard' }
    }
}

export async function resendConfirmationEmail(formData: FormData) {
    const email = formData.get('email') as string

    if (!email || email.trim() === '') {
        redirect('/signup?message=' + encodeURIComponent('Please enter your email address'))
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
    if (!emailRegex.test(email)) {
        redirect('/signup?message=' + encodeURIComponent('Please enter a valid email address'))
    }

    const supabase = await createClient()
    const redirectUrl = `${process.env.NEXT_PUBLIC_APP_URL || process.env.NEXT_PUBLIC_SITE_URL || 'https://billbooky.dodail.com'}/auth/callback`

    const { error } = await supabase.auth.resend({
        type: 'signup',
        email,
        options: {
            emailRedirectTo: redirectUrl
        }
    })

    if (error) {
        console.error('Resend confirmation error:', error)
        redirect('/login?message=' + encodeURIComponent('Could not resend confirmation email. Please try again.'))
    }

    redirect('/login?message=' + encodeURIComponent('Confirmation email sent! Check your inbox to verify your email.'))
}
