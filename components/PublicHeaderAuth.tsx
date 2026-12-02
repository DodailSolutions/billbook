'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { LayoutDashboard, ArrowRight, PlusCircle } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { createClient } from '@/lib/supabase/client'
import { getPublicAuthPortalState } from '@/app/(auth)/actions'

interface PublicHeaderAuthProps {
    initialAuthenticated?: boolean
    initialPortalRoute?: string
    compact?: boolean
}

export function PublicHeaderAuth({ 
    initialAuthenticated = false,
    initialPortalRoute = '/dashboard',
    compact = false 
}: PublicHeaderAuthProps) {
    const [isAuthenticated, setIsAuthenticated] = useState<boolean>(initialAuthenticated)
    const [portalRoute, setPortalRoute] = useState<string>(initialPortalRoute)

    useEffect(() => {
        try {
            const supabase = createClient()
            if (typeof window !== 'undefined' && window.location.hash.includes('type=recovery')) {
                window.location.replace('/reset-password' + window.location.hash)
                return
            }

            getPublicAuthPortalState().then((state) => {
                setIsAuthenticated(state.authenticated)
                setPortalRoute(state.portalRoute)
            }).catch(() => {})

            const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
                if (event === 'PASSWORD_RECOVERY') {
                    window.location.replace('/reset-password')
                    return
                }
                if (!session?.user) {
                    setIsAuthenticated(false)
                    setPortalRoute('/dashboard')
                } else {
                    getPublicAuthPortalState().then((state) => {
                        setIsAuthenticated(state.authenticated)
                        setPortalRoute(state.portalRoute)
                    }).catch(() => {})
                }
            })

            return () => subscription.unsubscribe()
        } catch (err) {
            console.warn('Could not initialize public auth listener:', err)
        }
    }, [])

    if (isAuthenticated) {
        const isEmployeePortal = portalRoute === '/employee/dashboard'
        return (
            <div className="flex items-center gap-2 sm:gap-3">
                {!isEmployeePortal && (
                    <Link href="/invoices/new" className="hidden sm:inline-flex">
                        <Button 
                            variant="ghost" 
                            className="text-slate-700 hover:text-black hover:bg-slate-100 font-bold min-h-[40px] sm:min-h-[44px] rounded-full px-3.5 sm:px-4 gap-1.5 text-xs sm:text-sm"
                        >
                            <PlusCircle className="h-4 w-4 text-blue-600" />
                            <span>New Invoice</span>
                        </Button>
                    </Link>
                )}
                <Link href={portalRoute}>
                    <Button className="bg-blue-600 hover:bg-blue-700 text-white font-extrabold shadow-md shadow-blue-600/20 min-h-[40px] sm:min-h-[44px] px-4 sm:px-6 rounded-full transition-all duration-300 hover:scale-105 gap-1.5 sm:gap-2 text-xs sm:text-sm">
                        <LayoutDashboard className="h-4 w-4 shrink-0" />
                        <span>{isEmployeePortal ? 'Employee Portal' : 'Dashboard'}</span>
                        <ArrowRight className="h-3.5 w-3.5 hidden sm:inline" />
                    </Button>
                </Link>
            </div>
        )
    }

    return (
        <div className="flex items-center gap-2 sm:gap-3">
            <Link href="/login">
                <Button 
                    variant="ghost" 
                    className="text-slate-700 hover:text-black hover:bg-slate-100 font-bold min-h-[40px] sm:min-h-[44px] rounded-full px-3 sm:px-5 text-xs sm:text-sm"
                >
                    Sign In
                </Button>
            </Link>
            <Link href="/signup">
                <Button className="bg-black hover:bg-slate-900 text-white font-bold shadow-md shadow-black/10 min-h-[40px] sm:min-h-[44px] px-4 sm:px-6 rounded-full transition-all duration-300 hover:scale-105 text-xs sm:text-sm">
                    {compact ? 'Sign Up' : 'Get Started Free'}
                </Button>
            </Link>
        </div>
    )
}
