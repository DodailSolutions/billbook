export const PASSWORD_RECOVERY_COOKIE = 'bb_password_recovery'
export const PASSWORD_RECOVERY_INTENT_COOKIE = 'bb_password_recovery_intent'

/**
 * Safely inspects a Supabase JWT access token for a `recovery` authentication
 * method reference (`amr`) without requiring a JWT secret.
 */
export function isRecoverySessionAccessToken(accessToken?: string | null): boolean {
    if (!accessToken || typeof accessToken !== 'string') return false
    const parts = accessToken.split('.')
    if (parts.length < 2) return false

    try {
        const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
        const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=')
        const json = typeof atob === 'function'
            ? atob(padded)
            : Buffer.from(padded, 'base64').toString('utf8')
        const payload = JSON.parse(json) as { amr?: Array<{ method?: string } | string> }

        if (!Array.isArray(payload?.amr)) return false
        return payload.amr.some((entry) =>
            typeof entry === 'string' ? entry === 'recovery' : entry?.method === 'recovery'
        )
    } catch {
        return false
    }
}
