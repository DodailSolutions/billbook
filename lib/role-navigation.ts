const HR_ALLOWED_ROUTES = new Set([
    '/hr-dashboard',
    '/payroll',
    '/payroll/employees',
    '/payroll/attendance',
    '/payroll/attendance/cctv',
    '/payroll/leaves',
    '/help',
])

const MANAGER_ALLOWED_ROUTES = new Set([
    '/manager-dashboard',
    '/events',
    '/crm',
    '/proposals',
    '/customers',
    '/invoices',
    '/invoices/quotes',
    '/purchase-orders',
    '/vendors',
    '/inventory',
    '/payroll/attendance',
    '/payroll/leaves',
    '/help',
])

const FINANCE_ALLOWED_ROUTES = new Set([
    '/finance-dashboard',
    '/invoices',
    '/invoices/quotes',
    '/invoices/recurring',
    '/invoices/settings',
    '/customers',
    '/purchase-orders',
    '/vendors',
    '/expenses',
    '/bookkeeping',
    '/gst-health',
    '/reports',
    '/reminders',
    '/events',
    '/help',
])

const SALES_ALLOWED_ROUTES = new Set([
    '/sales-dashboard',
    '/crm',
    '/organizations',
    '/customers',
    '/proposals',
    '/invoices/quotes',
    '/events',
    '/whatsapp-crm',
    '/reminders',
    '/analytics',
    '/help',
])

const IT_ALLOWED_ROUTES = new Set([
    '/it-dashboard',
    '/integrations',
    '/crm',
    '/events',
    '/ai-accountant',
    '/proposals',
    '/whatsapp-connect',
    '/settings/email',
    '/payroll/attendance/cctv',
    '/settings/barcode',
    '/audit-trail',
    '/help',
])

export function getDashboardHomeHref(portalRole?: string): string {
    const normalized = (portalRole || '').toLowerCase()
    if (normalized === 'hr' || normalized === 'hr_executive') return '/hr-dashboard'
    if (normalized === 'manager') return '/manager-dashboard'
    if (normalized === 'accountant' || normalized === 'finance') return '/finance-dashboard'
    if (['client_relationship_manager', 'sales_head', 'sales', 'business_development', 'marketing_manager'].includes(normalized)) {
        return '/sales-dashboard'
    }
    if (['it_support', 'it_partner', 'tech_support'].includes(normalized)) {
        return '/it-dashboard'
    }
    return '/dashboard'
}

export function isDashboardRouteVisibleForRole(href: string, portalRole?: string): boolean {
    const normalized = (portalRole || '').toLowerCase()
    if (normalized === 'hr' || normalized === 'hr_executive') {
        return HR_ALLOWED_ROUTES.has(href)
    }
    if (normalized === 'manager') {
        return MANAGER_ALLOWED_ROUTES.has(href)
    }
    if (normalized === 'accountant' || normalized === 'finance') {
        return FINANCE_ALLOWED_ROUTES.has(href)
    }
    if (['client_relationship_manager', 'sales_head', 'sales', 'business_development', 'marketing_manager'].includes(normalized)) {
        return SALES_ALLOWED_ROUTES.has(href)
    }
    if (['it_support', 'it_partner', 'tech_support'].includes(normalized)) {
        return IT_ALLOWED_ROUTES.has(href)
    }
    return true
}
