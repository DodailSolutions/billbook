export type ExternalSourcePlatform =
  | 'TallyPrime'
  | 'Zoho Books'
  | 'Busy Accounting'
  | 'Marg ERP'
  | 'QuickBooks / Xero'
  | 'Excel / CSV'

export interface NormalizedExternalEntry {
  id: string
  entry_date: string
  voucher_type: 'sales' | 'purchase' | 'bank_debit' | 'bank_credit' | 'journal'
  reference_no: string
  party_name: string
  party_gstin?: string
  taxable_amount: number
  tax_amount: number
  total_amount: number
  source_format: 'tally_xml' | 'csv' | 'gst_json'
  flags: string[]
  tds_section?: string
  notes?: string
}

export interface ExternalAuditSummary {
  total_entries: number
  sales_total: number
  purchase_total: number
  bank_inflow: number
  bank_outflow: number
  output_gst: number
  input_gst: number
  net_gst_payable: number
  flagged_count: number
  missing_gstin_count: number
  tds_candidates_count: number
}

function extractTag(block: string, tag: string): string {
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i')
  const match = block.match(re)
  return match ? match[1].trim() : ''
}

function formatTallyDateStr(raw: string): string {
  const digits = raw.replace(/[^0-9]/g, '')
  if (digits.length === 8) {
    return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`
  }
  return raw || new Date().toISOString().slice(0, 10)
}

function detectFlags(entry: Omit<NormalizedExternalEntry, 'flags' | 'tds_section'>): {
  flags: string[]
  tds_section?: string
} {
  const flags: string[] = []
  const d = new Date(entry.entry_date)
  if (!Number.isNaN(d.getTime()) && d.getDay() === 0) {
    flags.push('Weekend Posting')
  }
  if (entry.total_amount >= 100000) {
    flags.push('High Value (>= ₹1L)')
  }
  if (
    (entry.voucher_type === 'sales' || entry.voucher_type === 'purchase') &&
    entry.tax_amount > 0 &&
    !entry.party_gstin
  ) {
    flags.push('Missing Party GSTIN')
  }

  let tds_section: string | undefined
  const desc = `${entry.party_name} ${entry.notes || ''}`.toLowerCase()
  if (
    (entry.voucher_type === 'purchase' || entry.voucher_type === 'bank_debit') &&
    entry.total_amount >= 30000
  ) {
    if (desc.includes('consult') || desc.includes('audit') || desc.includes('legal') || desc.includes('prof')) {
      tds_section = '194J (10%)'
      flags.push('TDS 194J Check')
    } else if (desc.includes('rent') || desc.includes('lease')) {
      tds_section = '194I (10%)'
      flags.push('TDS 194I Check')
    } else if (desc.includes('contract') || desc.includes('logistics') || desc.includes('repair')) {
      tds_section = '194C (2%)'
      flags.push('TDS 194C Check')
    }
  }

  return { flags, tds_section }
}

export function parseTallyXml(xmlText: string): NormalizedExternalEntry[] {
  const voucherBlocks = xmlText.match(/<VOUCHER[\s\S]*?<\/VOUCHER>/gi) || []
  const entries: NormalizedExternalEntry[] = []

  voucherBlocks.forEach((block, idx) => {
    const rawDate = extractTag(block, 'DATE')
    const vTypeRaw = extractTag(block, 'VOUCHERTYPENAME').toLowerCase()
    const refNo = extractTag(block, 'VOUCHERNUMBER') || `TLY-${idx + 1}`
    const partyName =
      extractTag(block, 'PARTYLEDGERNAME') ||
      extractTag(block, 'PARTYNAME') ||
      'Tally Party'
    const gstin = extractTag(block, 'PARTYGSTIN') || undefined
    const narration = extractTag(block, 'NARRATION') || undefined

    const ledgerAmounts = Array.from(block.matchAll(/<AMOUNT[^>]*>([^<]+)<\/AMOUNT>/gi))
      .map((m) => Math.abs(parseFloat(m[1])))
      .filter((n) => !Number.isNaN(n) && n > 0)

    const total = ledgerAmounts[0] || 0
    const gstMatches = Array.from(
      block.matchAll(/<ALLLEDGERENTRIES\.LIST[\s\S]*?<\/ALLLEDGERENTRIES\.LIST>/gi)
    )
      .filter((m) => /cgst|sgst|igst|gst|tax/i.test(extractTag(m[0], 'LEDGERNAME')))
      .map((m) => Math.abs(parseFloat(extractTag(m[0], 'AMOUNT')) || 0))

    const tax = gstMatches.reduce((sum, val) => sum + val, 0)
    const taxable = Math.max(0, total - tax)

    let voucher_type: NormalizedExternalEntry['voucher_type'] = 'journal'
    if (vTypeRaw.includes('sale')) voucher_type = 'sales'
    else if (vTypeRaw.includes('purch')) voucher_type = 'purchase'
    else if (vTypeRaw.includes('pay')) voucher_type = 'bank_debit'
    else if (vTypeRaw.includes('receipt')) voucher_type = 'bank_credit'

    const base = {
      id: `tly-${Date.now()}-${idx}`,
      entry_date: formatTallyDateStr(rawDate),
      voucher_type,
      reference_no: refNo,
      party_name: partyName,
      party_gstin: gstin,
      taxable_amount: Number(taxable.toFixed(2)),
      tax_amount: Number(tax.toFixed(2)),
      total_amount: Number(total.toFixed(2)),
      source_format: 'tally_xml' as const,
      notes: narration,
    }

    const { flags, tds_section } = detectFlags(base)
    entries.push({ ...base, flags, tds_section })
  })

  return entries
}

function splitCsvLine(line: string): string[] {
  const result: string[] = []
  let current = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      inQuotes = !inQuotes
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim())
      current = ''
    } else {
      current += ch
    }
  }
  result.push(current.trim())
  return result
}

export function parseUniversalCsv(
  csvText: string,
  defaultType: NormalizedExternalEntry['voucher_type'] = 'sales'
): NormalizedExternalEntry[] {
  const lines = csvText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)

  if (lines.length < 2) return []

  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase())
  const col = (patterns: string[]) =>
    headers.findIndex((h) => patterns.some((p) => h.includes(p)))

  const dateIdx = col(['date', 'txn', 'posted'])
  const refIdx = col(['invoice', 'voucher', 'ref', 'bill', 'number', 'no'])
  const partyIdx = col(['party', 'customer', 'vendor', 'supplier', 'name', 'description', 'narration'])
  const gstinIdx = col(['gstin', 'gst no', 'tax id'])
  const typeIdx = col(['type', 'voucher type'])
  const taxableIdx = col(['taxable', 'subtotal', 'base'])
  const taxIdx = col(['gst', 'tax', 'igst', 'cgst'])
  const totalIdx = col(['total', 'amount', 'value'])
  const debitIdx = col(['debit', 'withdrawal', 'dr'])
  const creditIdx = col(['credit', 'deposit', 'cr'])

  const parseNum = (val?: string) => {
    if (!val) return 0
    const cleaned = val.replace(/[₹,\s]/g, '')
    const n = parseFloat(cleaned)
    return Number.isNaN(n) ? 0 : Math.abs(n)
  }

  const entries: NormalizedExternalEntry[] = []
  for (let i = 1; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i])
    if (cells.length === 0) continue

    const debit = debitIdx >= 0 ? parseNum(cells[debitIdx]) : 0
    const credit = creditIdx >= 0 ? parseNum(cells[creditIdx]) : 0
    let voucher_type = defaultType

    const explicitType = typeIdx >= 0 ? (cells[typeIdx] || '').toLowerCase() : ''
    if (explicitType.includes('sale')) voucher_type = 'sales'
    else if (explicitType.includes('purch') || explicitType.includes('exp')) voucher_type = 'purchase'
    else if (debit > 0 && credit === 0) voucher_type = 'bank_debit'
    else if (credit > 0 && debit === 0) voucher_type = 'bank_credit'

    const totalRaw = totalIdx >= 0 ? parseNum(cells[totalIdx]) : debit || credit
    const taxRaw = taxIdx >= 0 && taxIdx !== gstinIdx ? parseNum(cells[taxIdx]) : 0
    const taxableRaw =
      taxableIdx >= 0 ? parseNum(cells[taxableIdx]) : Math.max(0, totalRaw - taxRaw)
    const total = totalRaw > 0 ? totalRaw : taxableRaw + taxRaw

    if (total === 0) continue

    const base = {
      id: `csv-${Date.now()}-${i}`,
      entry_date: (dateIdx >= 0 && cells[dateIdx]) || new Date().toISOString().slice(0, 10),
      voucher_type,
      reference_no: (refIdx >= 0 && cells[refIdx]) || `CSV-${i}`,
      party_name: (partyIdx >= 0 && cells[partyIdx]) || `External Entry #${i}`,
      party_gstin: gstinIdx >= 0 && cells[gstinIdx] ? cells[gstinIdx].toUpperCase() : undefined,
      taxable_amount: Number(taxableRaw.toFixed(2)),
      tax_amount: Number(taxRaw.toFixed(2)),
      total_amount: Number(total.toFixed(2)),
      source_format: 'csv' as const,
    }
    const { flags, tds_section } = detectFlags(base)
    entries.push({ ...base, flags, tds_section })
  }

  return entries
}

export function parseGstJson(jsonText: string): NormalizedExternalEntry[] {
  let parsed: Record<string, unknown>
  try {
    parsed = JSON.parse(jsonText) as Record<string, unknown>
  } catch {
    return []
  }

  const entries: NormalizedExternalEntry[] = []
  const isGstr2b = Boolean((parsed.data as Record<string, unknown> | undefined)?.docdata || parsed.docdata)

  const b2bList = (
    (parsed.b2b as Array<Record<string, unknown>> | undefined) ||
    ((parsed.data as Record<string, unknown> | undefined)?.docdata as Record<string, unknown> | undefined)
      ?.b2b as Array<Record<string, unknown>> | undefined ||
    []
  )

  b2bList.forEach((supplier, sIdx) => {
    const ctin = String(supplier.ctin || '')
    const invs = (supplier.inv as Array<Record<string, unknown>> | undefined) || []
    invs.forEach((inv, iIdx) => {
      const total = Number(inv.val || 0)
      const items = (inv.itms as Array<Record<string, unknown>> | undefined) || []
      let taxable = 0
      let tax = 0
      items.forEach((item) => {
        const det = (item.itm_det as Record<string, unknown> | undefined) || item
        taxable += Number(det.txval || 0)
        tax += Number(det.iamt || 0) + Number(det.camt || 0) + Number(det.samt || 0)
      })
      if (taxable === 0 && total > 0) taxable = Math.max(0, total - tax)

      const base = {
        id: `gst-${Date.now()}-${sIdx}-${iIdx}`,
        entry_date: String(inv.idt || new Date().toISOString().slice(0, 10)),
        voucher_type: (isGstr2b ? 'purchase' : 'sales') as 'purchase' | 'sales',
        reference_no: String(inv.inum || `GST-${sIdx + 1}-${iIdx + 1}`),
        party_name: ctin ? `GSTIN ${ctin}` : 'GST Portal Party',
        party_gstin: ctin || undefined,
        taxable_amount: Number(taxable.toFixed(2)),
        tax_amount: Number(tax.toFixed(2)),
        total_amount: Number(total.toFixed(2)),
        source_format: 'gst_json' as const,
        notes: isGstr2b ? 'Imported from GSTR-2B JSON' : 'Imported from GSTR-1 JSON',
      }
      const { flags, tds_section } = detectFlags(base)
      entries.push({ ...base, flags, tds_section })
    })
  })

  return entries
}

export function summarizeExternalEntries(entries: NormalizedExternalEntry[]): ExternalAuditSummary {
  let sales_total = 0
  let purchase_total = 0
  let bank_inflow = 0
  let bank_outflow = 0
  let output_gst = 0
  let input_gst = 0
  let flagged_count = 0
  let missing_gstin_count = 0
  let tds_candidates_count = 0

  for (const e of entries) {
    if (e.voucher_type === 'sales') {
      sales_total += e.total_amount
      output_gst += e.tax_amount
    } else if (e.voucher_type === 'purchase') {
      purchase_total += e.total_amount
      input_gst += e.tax_amount
    } else if (e.voucher_type === 'bank_credit') {
      bank_inflow += e.total_amount
    } else if (e.voucher_type === 'bank_debit') {
      bank_outflow += e.total_amount
    }
    if (e.flags.length > 0) flagged_count++
    if (e.flags.includes('Missing Party GSTIN')) missing_gstin_count++
    if (e.tds_section) tds_candidates_count++
  }

  return {
    total_entries: entries.length,
    sales_total: Number(sales_total.toFixed(2)),
    purchase_total: Number(purchase_total.toFixed(2)),
    bank_inflow: Number(bank_inflow.toFixed(2)),
    bank_outflow: Number(bank_outflow.toFixed(2)),
    output_gst: Number(output_gst.toFixed(2)),
    input_gst: Number(input_gst.toFixed(2)),
    net_gst_payable: Number((output_gst - input_gst).toFixed(2)),
    flagged_count,
    missing_gstin_count,
    tds_candidates_count,
  }
}
