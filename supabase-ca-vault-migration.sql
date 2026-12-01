-- CA Document Vault & External Client Workspaces Migration
-- Companion SQL schema for indexed document tracking and non-BillBooky external client ingestion.
-- Note: Runtime storage uses the private `ca-vault` Supabase Storage bucket immediately.

CREATE TABLE IF NOT EXISTS ca_client_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  client_user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  external_client_id TEXT,
  category VARCHAR(50) NOT NULL CHECK (category IN (
    'sales_invoices',
    'purchase_bills',
    'bank_statements',
    'gst_returns_arns',
    'audit_workpapers',
    'external_imports'
  )),
  financial_year VARCHAR(16) NOT NULL DEFAULT '2026-27',
  period VARCHAR(16),
  file_name VARCHAR(255) NOT NULL,
  storage_path TEXT NOT NULL,
  mime_type VARCHAR(120),
  size_bytes BIGINT,
  status VARCHAR(30) NOT NULL DEFAULT 'pending_review' CHECK (status IN ('pending_review', 'verified', 'filed')),
  uploaded_by UUID NOT NULL REFERENCES auth.users(id),
  uploaded_by_role VARCHAR(16) NOT NULL CHECK (uploaded_by_role IN ('client', 'ca')),
  notes TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ca_document_access_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  document_id UUID NOT NULL REFERENCES ca_client_documents(id) ON DELETE CASCADE,
  accessed_by UUID NOT NULL REFERENCES auth.users(id),
  action_type VARCHAR(24) NOT NULL CHECK (action_type IN ('upload', 'download', 'status_change', 'delete')),
  ip_address INET,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS ca_external_clients (
  id TEXT PRIMARY KEY,
  ca_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  business_name VARCHAR(255) NOT NULL,
  gstin VARCHAR(15),
  source_platform VARCHAR(64) NOT NULL,
  financial_year VARCHAR(16) NOT NULL DEFAULT '2026-27',
  contact_email VARCHAR(255),
  notes TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'active',
  entries_count INTEGER DEFAULT 0,
  last_imported_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_ca_client_docs_client ON ca_client_documents(client_user_id);
CREATE INDEX IF NOT EXISTS idx_ca_client_docs_external ON ca_client_documents(external_client_id);
CREATE INDEX IF NOT EXISTS idx_ca_external_clients_ca ON ca_external_clients(ca_user_id);
