'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card'
import { Input } from '@/components/ui/Input'
import { Lock, AlertCircle, Eye, EyeOff } from 'lucide-react'
import { updatePassword, markPasswordRecoverySession } from '../actions'
import { useFormStatus } from 'react-dom'
import { createClient } from '@/lib/supabase/client'

interface ResetPasswordFormProps {
    message?: string
}

function SubmitButton({ disabled }: { disabled?: boolean }) {
    const { pending } = useFormStatus()
    
    return (
        <Button 
            type="submit" 
            className="w-full bg-blue-600 hover:bg-blue-700"
            disabled={pending || disabled}
        >
            {pending ? (
                <>
                    <Lock className="h-4 w-4 mr-2 animate-pulse" />
                    Updating Password...
                </>
            ) : (
                'Update Password'
            )}
        </Button>
    )
}

export function ResetPasswordForm({ message }: ResetPasswordFormProps) {
    const [clientError, setClientError] = useState('')
    const [showPassword, setShowPassword] = useState(false)
    const [showConfirmPassword, setShowConfirmPassword] = useState(false)
    const [sessionState, setSessionState] = useState<'checking' | 'ready' | 'missing'>('checking')

    useEffect(() => {
        let active = true
        const initRecoverySession = async () => {
            try {
                const supabase = createClient()
                const hash = typeof window !== 'undefined' ? window.location.hash : ''

                if (hash && hash.length > 1) {
                    const hashParams = new URLSearchParams(hash.substring(1))
                    const hashError = hashParams.get('error_description') || hashParams.get('error')
                    const accessToken = hashParams.get('access_token')
                    const refreshToken = hashParams.get('refresh_token')

                    if (hashError) {
                        if (active) {
                            setClientError(hashError)
                            setSessionState('missing')
                        }
                        return
                    }

                    if (accessToken && refreshToken) {
                        const { error: setSessionErr } = await supabase.auth.setSession({
                            access_token: accessToken,
                            refresh_token: refreshToken,
                        })
                        if (typeof window !== 'undefined') {
                            window.history.replaceState(null, '', window.location.pathname + window.location.search)
                        }
                        if (!setSessionErr) {
                            await markPasswordRecoverySession().catch(() => {})
                            if (active) setSessionState('ready')
                            return
                        }
                    }
                }

                const { data: { user } } = await supabase.auth.getUser()
                if (user) {
                    await markPasswordRecoverySession().catch(() => {})
                }
                if (active) {
                    setSessionState(user ? 'ready' : 'missing')
                }
            } catch {
                if (active) setSessionState('missing')
            }
        }

        initRecoverySession()
        return () => { active = false }
    }, [])

    return (
        <Card className="max-w-md mx-auto">
            <CardHeader className="space-y-1">
                <div className="flex items-center gap-2">
                    <Lock className="h-6 w-6 text-blue-600" />
                    <CardTitle className="text-2xl font-bold">Reset Password</CardTitle>
                </div>
                <CardDescription>
                    Enter your new password below.
                </CardDescription>
            </CardHeader>
            <CardContent>
                {message && (
                    <div className={`mb-4 p-3 rounded-lg text-sm flex gap-2 ${
                        message.includes('success') || message.includes('updated')
                            ? 'bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 text-blue-800 dark:text-blue-200'
                            : 'bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200'
                    }`}>
                        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                        <span>{message}</span>
                    </div>
                )}

                {clientError && (
                    <div className="mb-4 p-3 rounded-lg text-sm bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-800 dark:text-red-200 flex gap-2">
                        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                        <span>{clientError}</span>
                    </div>
                )}

                {sessionState === 'missing' && (
                    <div className="mb-4 p-4 rounded-lg text-sm bg-amber-50 border border-amber-200 text-amber-900 space-y-2">
                        <p className="font-semibold">Reset link expired or not verified</p>
                        <p className="text-xs text-amber-800">
                            Please open the latest password reset link from your email or request a new one.
                        </p>
                        <Link href="/forgot-password" className="inline-block text-xs font-bold text-blue-700 hover:underline">
                            Request a new reset link →
                        </Link>
                    </div>
                )}

                <form 
                    action={async (formData) => {
                        const password = formData.get('password') as string
                        const confirmPassword = formData.get('confirmPassword') as string

                        if (!password || password.length < 6) {
                            setClientError('Password must be at least 6 characters long')
                            return
                        }

                        if (password !== confirmPassword) {
                            setClientError('Passwords do not match')
                            return
                        }

                        setClientError('')
                        await updatePassword(formData)
                    }}
                    className="space-y-4"
                >
                    <div className="space-y-2">
                        <label htmlFor="password" className="text-sm font-medium leading-none">
                            New Password
                        </label>
                        <div className="relative">
                            <Input 
                                id="password" 
                                name="password" 
                                type={showPassword ? 'text' : 'password'}
                                placeholder="Enter new password (min 6 characters)" 
                                required 
                                minLength={6}
                                className="pr-10"
                                disabled={sessionState === 'missing'}
                            />
                            <button
                                type="button"
                                onClick={() => setShowPassword(!showPassword)}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                                tabIndex={-1}
                            >
                                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            </button>
                        </div>
                    </div>

                    <div className="space-y-2">
                        <label htmlFor="confirmPassword" className="text-sm font-medium leading-none">
                            Confirm Password
                        </label>
                        <div className="relative">
                            <Input 
                                id="confirmPassword" 
                                name="confirmPassword" 
                                type={showConfirmPassword ? 'text' : 'password'}
                                placeholder="Confirm new password" 
                                required 
                                minLength={6}
                                className="pr-10"
                                disabled={sessionState === 'missing'}
                            />
                            <button
                                type="button"
                                onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1"
                                tabIndex={-1}
                            >
                                {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                            </button>
                        </div>
                    </div>

                    <SubmitButton disabled={sessionState === 'checking' || sessionState === 'missing'} />
                </form>
            </CardContent>
        </Card>
    )
}
