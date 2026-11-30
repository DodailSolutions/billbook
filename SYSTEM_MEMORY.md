# BillBooky System Architecture, Operational Memory & Master Changelog

**Last Updated**: November 30, 2026  
**Environment**: Production (`https://billbooky.dodail.in`) & Staging Ready  
**Repository**: `https://github.com/DodailSolutions/billbook.git` (`main` / `staging`)

---

## 1. System Architecture & Critical Configurations

### Infrastructure & Deployments
- **Hosting**: Vercel (`billbookyapp-3039/billbook`).
- **Database & Auth**: Supabase PostgreSQL with Row Level Security (`bnyiovrvbfrgsoisfbku.supabase.co`).
- **Payments**: Razorpay (INR primary with regional support for USD and AED checkout).
- **Vision / CCTV Bridge**: Local Python FastAPI service in `cctv-bridge/` with OpenCV biometric presence tracking and authenticated MJPEG stream.
- **Client Cache Scoping**: Next.js immutable static chunk caching scoped strictly to production builds (`next start`) to prevent dev cache collisions.

### Key Database Nuances
1. `user_profiles` schema: Key fields are `id`, `business_name`, `business_email`, `role`, `status`, `phone`, `city`, `state`, `created_at`. Does *not* have `plan_type` or plain `email` column.
2. `salary_structures`: Columns include `pf_deduction`, `esi_deduction`, `tds_deduction`, `other_deduction`, `conveyance`, `special_allowance`, `hra`, `basic_salary`, `gross_salary`, `net_salary`. Professional Tax (`PT`) is calculated in-memory during payroll runs according to Indian state brackets.
3. `attendance_records`: Columns are `id`, `user_id`, `employee_id`, `attendance_date`, `status`, `remarks`, `created_at`, `updated_at`. JSON metadata (such as IP address, check-in punch timestamp, and EOD work summary) is persisted inside `remarks`.
4. `team_members`: Organization link linking `user_id` to `owner_id` with foreign key `role_id` to `team_roles`.

---

## 2. Test Account Roster (Automated Testing & QA)

> **Important**: All staged test accounts are securely isolated with password `BillbookyTest!2026` in `.env.test.local`. Test accounts are activated during test runs and can be unbanned or re-banned cleanly.

| Role | Email | Target Dashboard / Route | Status |
| :--- | :--- | :--- | :--- |
| **Owner / Tenant** | `qa-owner@billbooky.test` | `/dashboard` (Invoices, POS, Reports) | Active / Verified |
| **Super Admin** | `qa-superadmin@billbooky.test` | `/admin` (User governance, analytics) | Active / Verified |
| **Employee** | `qa-employee@billbooky.test` | `/employee/dashboard` (WFH, Attendance, Payslips) | Active / Verified |
| **Manager** | `qa-manager@billbooky.test` | `/manager-dashboard` (WFH Breakdown, Leave Sync) | Active / Verified |
| **HR Specialist** | `qa-hr@billbooky.test` | `/payroll/leaves` (Leave approvals, Payroll run) | Active / Verified |
| **Chartered Accountant** | `qa-ca@billbooky.test` | `/ca-dashboard` (Multi-client audit, GST ledgers) | Active / Verified |

---

## 3. Recent Features & Verification Log (November 30, 2026)

### A. Employee & Manager Work From Home (WFH) Sync
- **WFH & In-Office Punch Persistence**: Direct Supabase persistence via `recordEmployeePunch` in `lib/payroll-actions.ts`. Punch mode, IP address, and EOD summary are stored in `attendance_records.remarks`.
- **Manager Live Breakdown**: Real-time summary card on `/manager-dashboard` showing today's count of WFH vs In-Office employees alongside individual statuses and EOD work logs.
- **Verification Status**: Tested and verified live on production build with zero hydration errors.

### B. Leave Application & Multi-Role Org Routing
- **Org Scoping**: Implemented `getEffectiveOrgContext` resolving tenant owner ID through `team_members` for Managers and HRs.
- **Automated Deduction**: Approving leaves via HR/Manager automatically deducts days from `employee_leave_balances`.
- **Verification Status**: Verified leave application -> HR approval -> Manager live headcount sync.

### C. Branding & Indian Compliance
- **Brand Colors**: Standardized strictly on Blue (`blue-600`), Emerald/Green, and Slate. Removed residual purple styling across 22 files.
- **Currency Compliance**: Complete replacement of `DollarSign` with `IndianRupee` (`₹`) across Indian navigation sidebars, SuperAdmin, HR, POS, and CRM, while preserving international USD/AED regional routes.
- **Payslip Branding**: Authenticated PDF payslip generator (`/api/payroll/payslips/[id]/pdf`) pulls company logos, stamps, and signatures using administrative client context.

---

## 4. Phase 30: CA Partner Ecosystem, Marketplace & Referral Engine

### Industry Gap Analysis vs. Competitors (Zoho Books CA Partner, ClearTax, Tally Prime)
1. **Multi-Client Auditing**: CAs require a single login to switch across all business clients without separate credentials.
2. **Read-Only Audit Workpapers**: CAs need read-only access to GST reports (GSTR-1, GSTR-3B, GSTR-2B reconciliation), Trial Balance, and Profit & Loss without risk of altering transaction ledgers.
3. **Marketplace & Hire Workflow**: Business owners can search for specialized CAs by city/state/specialization (GST, Income Tax, ROC, Virtual CFO), request a consultation, and grant scoped audit access.
4. **Partner Referral & Commission Engine**: CAs receive a dedicated partner code (`/signup?ref_ca=CA_CODE`). For every onboarded client subscribing to BillBooky, the CA earns 15–20% recurring monthly/annual commissions.
5. **Super Admin Partner Analytics**: Dedicated `/admin/partners/cas` console tracking:
   - Total registered CAs and verification statuses (ICAI membership).
   - Active client connections.
   - Total business volume & subscription revenue generated by CAs.
   - Commission payout ledger (Pending vs. Paid).

---

## 5. Phase 31: 100% Synced Recurring Invoicing & Real-Time Kanban

1. **1:1 Invoice Schema Synchronization**: Recurring invoice profile generator matches the full `/invoices/new` feature set (item-level CGST/SGST/IGST, HSN, discounts, and custom terms).
2. **Automated Cron Dispatch**: `/api/cron/recurring-invoices` triggers on daily schedule via Vercel Cron, auto-generating sequential invoices and sending automated emails with attached PDFs.
3. **Collaborative Team Kanban**: Task and project board with drag-and-drop status stages, priority flags, deadline alerts, and employee assignment.
4. **Audit Trail & Strict RBAC**: Immutable change logs for accounting and inventory transactions to ensure complete compliance.
