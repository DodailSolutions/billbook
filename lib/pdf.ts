'use server'

import type { InvoiceWithDetails } from '@/lib/types'
import type { PurchaseOrder } from '@/lib/po-types'
import { formatDate } from '@/lib/utils'
import { getInvoiceSettings, type InvoiceSettings } from '@/app/(dashboard)/invoices/settings/actions'
import {
    numberToIndianWords,
    buildHsnTaxSummary,
    COPY_LABELS,
    type InvoiceCopyType,
    type InvoicePrintFormat,
} from '@/lib/pdf-utils'

export async function generateInvoicePDF(
    invoice: InvoiceWithDetails,
    overrides?: Partial<InvoiceSettings> & {
        copy?: InvoiceCopyType
        format?: InvoicePrintFormat
    }
): Promise<string> {
    // Get customization settings
    const dbSettings = await getInvoiceSettings()
    const settings = { ...dbSettings, ...overrides }
    
    const primaryColor = settings?.primary_color || '#3B82F6'
    const secondaryColor = settings?.secondary_color || '#8B5CF6'
    const companyName = settings?.company_name || 'Your Company'
    const companyEmail = settings?.company_email || ''
    const companyPhone = settings?.company_phone || ''
    const companyAddress = settings?.company_address || ''
    const companyGstin = settings?.company_gstin || ''
    const companyLogoUrl = settings?.company_logo_url || ''
    const logoSize = settings?.logo_size || 'medium'
    const companyFontFamily = settings?.company_font_family || 'Arial'
    const companyFontSize = settings?.company_font_size || 24
    const companyNameColor = settings?.company_name_color || settings?.primary_color || primaryColor
    const companyFontWeight = settings?.company_font_weight || 'bold'
    const companyDetailsFontFamily = settings?.company_details_font_family || 'Arial'
    const companyDetailsFontSize = settings?.company_details_font_size || 12
    const companyDetailsColor = settings?.company_details_color || '#6b7280'
    const termsFontFamily = settings?.terms_font_family || 'Arial'
    const termsFontSize = settings?.terms_font_size || 12
    const invoiceFontFamily = settings?.invoice_font_family || 'Arial'
    const invoiceFontSize = settings?.invoice_font_size || 12
    const termsAndConditions = settings?.terms_and_conditions || ''
    const paymentInstructions = settings?.payment_instructions || ''
    const footerText = settings?.footer_text || 'Thank you for your business!'
    const showCompanyDetails = settings?.show_company_details ?? true
    const showGstin = settings?.show_gstin ?? true
    const showLogo = settings?.show_logo ?? true
    const paymentQrCodeUrl = settings?.payment_qr_code_url || ''
    const showQrCode = settings?.show_qr_code ?? true
    const digitalSignatureUrl = settings?.digital_signature_url || ''
    const showSignature = settings?.show_signature ?? true
    const companyStampUrl = settings?.company_stamp_url || ''
    const showStamp = settings?.show_stamp ?? true
    const isPaid = invoice.status === 'paid'
    const showBankDetailsWhenPaid = overrides?.show_bank_details_when_paid !== undefined
        ? Boolean(overrides.show_bank_details_when_paid)
        : (invoice as any)?.show_bank_details_when_paid !== undefined && (invoice as any)?.show_bank_details_when_paid !== null
            ? Boolean((invoice as any).show_bank_details_when_paid)
            : Boolean((settings as any)?.show_bank_details_when_paid)

    // Safe fallbacks for customer and items
    const customer = invoice.customer || {
        name: 'Valued Customer',
        email: '',
        phone: '',
        address: '',
        gstin: ''
    }
    const customerName = customer.name || 'Valued Customer'
    const customerEmail = customer.email || ''
    const customerPhone = customer.phone || ''
    const customerAddress = customer.address || ''
    const customerGstin = customer.gstin || ''
    const invoiceItems = Array.isArray(invoice.invoice_items) ? invoice.invoice_items : []
    const copyType: InvoiceCopyType = overrides?.copy && COPY_LABELS[overrides.copy] ? overrides.copy : 'original'
    const copyLabel = COPY_LABELS[copyType]
    const printFormat: InvoicePrintFormat = overrides?.format === 'thermal_80mm' ? 'thermal_80mm' : 'a4'
    const amountInWords = numberToIndianWords(Number(invoice.total || 0))
    const hsnRows = buildHsnTaxSummary(
        invoiceItems,
        Number(invoice.gst_percentage || 0),
        invoice.supply_type || 'intra-state'
    )
    const showHsnSummary = hsnRows.length > 0 && (Number(invoice.gst_percentage || 0) > 0 || hsnRows.some(r => r.hsn !== '—' || r.totalTax > 0))
    const isIntraState = invoice.supply_type !== 'inter-state'
    const placeOfSupply = (customer as any).state || (invoice.supply_type ? invoice.supply_type.replace('-', ' ').toUpperCase() : '')

    if (printFormat === 'thermal_80mm') {
        return `<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <title>Receipt ${invoice.invoice_number}</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body {
            font-family: 'Courier New', Courier, monospace;
            font-size: 11px;
            line-height: 1.35;
            color: #000;
            background: #fff;
            width: 80mm;
            max-width: 300px;
            margin: 0 auto;
            padding: 8px 10px;
        }
        .center { text-align: center; }
        .right { text-align: right; }
        .bold { font-weight: 700; }
        .divider { border-top: 1px dashed #000; margin: 6px 0; }
        .row { display: flex; justify-content: space-between; gap: 6px; }
        table { width: 100%; border-collapse: collapse; margin: 4px 0; }
        th, td { font-size: 10px; padding: 2px 0; text-align: left; vertical-align: top; }
        th.right, td.right { text-align: right; }
        @media print {
            @page { size: 80mm auto; margin: 2mm; }
            body { width: 100%; max-width: none; padding: 0; }
        }
    </style>
</head>
<body>
    <div class="center bold" style="font-size: 14px;">${companyName}</div>
    ${companyAddress ? `<div class="center" style="font-size: 10px;">${companyAddress}</div>` : ''}
    ${companyPhone ? `<div class="center" style="font-size: 10px;">Ph: ${companyPhone}</div>` : ''}
    ${showGstin && companyGstin ? `<div class="center bold" style="font-size: 10px;">GSTIN: ${companyGstin}</div>` : ''}
    <div class="divider"></div>
    <div class="center bold" style="font-size: 11px;">${companyGstin ? 'TAX INVOICE' : 'INVOICE'} (${copyType.toUpperCase()})</div>
    <div class="row"><span>No: ${invoice.invoice_number}</span><span>${formatDate(invoice.invoice_date)}</span></div>
    <div>Bill To: <span class="bold">${customerName}</span></div>
    ${customerPhone ? `<div>Ph: ${customerPhone}</div>` : ''}
    ${customerGstin ? `<div>GSTIN: ${customerGstin}</div>` : ''}
    <div class="divider"></div>
    <table>
        <thead>
            <tr>
                <th>Item</th>
                <th class="right">Qty</th>
                <th class="right">Rate</th>
                <th class="right">Amt</th>
            </tr>
        </thead>
        <tbody>
            ${invoiceItems.map(item => `
            <tr>
                <td>${item.description}${item.hsn_sac_code ? `<div style="font-size:9px;color:#444;">HSN:${item.hsn_sac_code}</div>` : ''}</td>
                <td class="right">${item.quantity}</td>
                <td class="right">${Number(item.unit_price || 0).toFixed(2)}</td>
                <td class="right">${Number(item.amount || 0).toFixed(2)}</td>
            </tr>`).join('')}
        </tbody>
    </table>
    <div class="divider"></div>
    <div class="row"><span>Subtotal</span><span>₹${Number(invoice.subtotal || 0).toFixed(2)}</span></div>
    ${Number(invoice.discount_amount || 0) > 0 ? `<div class="row"><span>Discount</span><span>-₹${Number(invoice.discount_amount || 0).toFixed(2)}</span></div>` : ''}
    ${Number(invoice.gst_percentage || 0) > 0 ? (isIntraState
        ? `<div class="row"><span>CGST (${(Number(invoice.gst_percentage) / 2).toFixed(1)}%)</span><span>₹${Number(invoice.cgst_amount || 0).toFixed(2)}</span></div>
           <div class="row"><span>SGST (${(Number(invoice.gst_percentage) / 2).toFixed(1)}%)</span><span>₹${Number(invoice.sgst_amount || 0).toFixed(2)}</span></div>`
        : `<div class="row"><span>IGST (${invoice.gst_percentage}%)</span><span>₹${Number(invoice.igst_amount || 0).toFixed(2)}</span></div>`) : ''}
    <div class="divider"></div>
    <div class="row bold" style="font-size: 13px;"><span>TOTAL</span><span>₹${Number(invoice.total || 0).toFixed(2)}</span></div>
    <div style="font-size: 9px; margin-top: 4px;">${amountInWords}</div>
    ${isPaid ? `<div class="center bold" style="margin-top: 6px; border: 1px solid #000; padding: 2px;">PAID</div>` : ''}
    <div class="divider"></div>
    <div class="center" style="font-size: 10px;">${footerText}</div>
    <div class="center" style="font-size: 9px; margin-top: 3px;">Powered by BillBooky</div>
</body>
</html>`
    }
    
    // Generate HTML for PDF
    const html = `
<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Invoice ${invoice.invoice_number}</title>
    <style>
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }
        body {
            font-family: '${invoiceFontFamily}', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            font-size: ${invoiceFontSize}px;
            padding: 28px 36px;
            color: #1a1a1a;
            background: white;
        }
        .invoice-container {
            max-width: 800px;
            margin: 0 auto;
            background: white;
        }
        .header {
            display: flex;
            justify-content: space-between;
            margin-bottom: 25px;
            padding-bottom: 20px;
            border-bottom: 3px solid ${primaryColor};
            gap: 40px;
        }
        .company-info {
            flex: 1;
        }
        .header-right {
            flex: 1;
        }
        .company-name {
            font-family: '${companyFontFamily}', sans-serif;
            font-size: ${companyFontSize}px;
            font-weight: ${companyFontWeight};
            color: ${companyNameColor};
            margin-bottom: 8px;
        }
        .company-details {
            font-family: '${companyDetailsFontFamily}', sans-serif;
            font-size: ${companyDetailsFontSize}px;
            color: ${companyDetailsColor};
            line-height: 1.6;
        }
        .invoice-title {
            font-size: 32px;
            font-weight: bold;
            color: ${primaryColor};
            text-align: right;
        }
        .invoice-number {
            font-size: 14px;
            color: #6b7280;
            margin-top: 8px;
            text-align: right;
        }
        .invoice-dates {
            margin-top: 20px;
            margin-bottom: 20px;
        }
        .date-item {
            margin-bottom: 12px;
        }
        .date-label {
            font-size: ${Math.max(10, invoiceFontSize - 2)}px;
            color: #6b7280;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            margin-bottom: 4px;
        }
        .date-value {
            font-size: ${invoiceFontSize + 2}px;
            font-weight: 600;
        }
        .customer-section {
            margin-top: 15px;
        }
        .section-title {
            font-size: 14px;
            font-weight: 600;
            margin-bottom: 8px;
            color: ${primaryColor};
        }
        .customer-details {
            line-height: 1.6;
            color: #4b5563;
            font-size: ${invoiceFontSize}px;
        }
        .customer-name {
            font-weight: 600;
            color: #1f2937;
            font-size: ${invoiceFontSize + 1}px;
        }
        .gstin-highlight {
            background: #fef3c7;
            padding: 2px 6px;
            border-radius: 4px;
            font-weight: 600;
            color: #92400e;
            display: inline-block;
        }
        .items-table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 16px;
            page-break-inside: auto;
        }
        .items-table thead {
            background: linear-gradient(135deg, ${primaryColor}, ${secondaryColor});
            color: white !important;
        }
        .items-table th {
            padding: 12px;
            text-align: left;
            font-size: ${Math.max(10, invoiceFontSize - 1)}px;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            color: white !important;
        }
        .items-table th.text-right {
            text-align: right;
        }
        .items-table td {
            padding: 12px;
            border-bottom: 1px solid #f3f4f6;
            color: #4b5563;
            font-size: ${invoiceFontSize}px;
        }
        .items-table td.text-right {
            text-align: right;
        }
        .totals-section {
            display: flex;
            justify-content: flex-end;
            margin-bottom: 16px;
            page-break-inside: avoid;
        }
        .totals {
            width: 300px;
        }
        .total-row {
            display: flex;
            justify-content: space-between;
            padding: 8px 0;
            color: #4b5563;
            font-size: ${invoiceFontSize}px;
        }
        .total-row.subtotal {
            border-bottom: 1px solid #e5e7eb;
        }
        .total-row.grand-total {
            border-top: 2px solid ${primaryColor};
            padding-top: 12px;
            margin-top: 8px;
            font-size: ${invoiceFontSize + 6}px;
            font-weight: bold;
            color: ${primaryColor};
        }
        .notes-section {
            border-top: 1px solid #e5e7eb;
            padding-top: 14px;
            margin-bottom: 14px;
            page-break-inside: avoid;
        }
        .notes-title {
            font-size: ${invoiceFontSize + 2}px;
            font-weight: 600;
            margin-bottom: 8px;
            color: ${primaryColor};
        }
        .notes-content {
            color: #6b7280;
            line-height: 1.6;
            white-space: pre-wrap;
            font-family: '${termsFontFamily}', sans-serif;
            font-size: ${termsFontSize}px;
        }
        @media print {
            @page {
                margin: 1cm 1.5cm;
                size: A4;
            }
            body {
                margin: 0;
                padding: 20px;
            }
            .invoice-container {
                padding: 0;
            }
            .no-print {
                display: none;
            }
        }
    </style>
</head>
<body>
    <div class="invoice-container">
        <div class="header">
            <div class="company-info">
                ${showLogo && companyLogoUrl && companyLogoUrl.trim() ? `
                <div style="margin-bottom: 12px;">
                    <img src="${companyLogoUrl}" alt="Company Logo" style="height: ${logoSize === 'large' ? '128px' : logoSize === 'small' ? '64px' : '96px'}; width: ${logoSize === 'large' ? '128px' : logoSize === 'small' ? '64px' : '96px'}; object-fit: contain;" onerror="this.style.display='none'" />
                </div>
                ` : ''}
                <div class="company-name">${companyName}</div>
                ${showCompanyDetails ? `
                <div class="company-details">
                    ${companyAddress ? `<div>${companyAddress}</div>` : ''}
                    ${companyEmail ? `<div>Email: ${companyEmail}</div>` : ''}
                    ${companyPhone ? `<div>Phone: ${companyPhone}</div>` : ''}
                    ${showGstin && companyGstin ? `<div>GSTIN: <span class="${customerGstin ? 'gstin-highlight' : ''}">${companyGstin}</span></div>` : ''}
                </div>
                ` : ''}
            </div>
            <div class="header-right">
                <div style="display: inline-block; font-size: 9px; font-weight: 700; letter-spacing: 0.08em; text-transform: uppercase; padding: 3px 8px; border-radius: 4px; background: #f3f4f6; color: #374151; border: 1px solid #d1d5db; margin-bottom: 6px;">${copyLabel}</div>
                <div class="invoice-title">INVOICE</div>
                <div class="invoice-number">${invoice.invoice_number}</div>
                ${placeOfSupply ? `<div style="font-size: 10px; color: #6b7280; margin-top: 2px;">Place of Supply: <strong>${placeOfSupply}</strong></div>` : ''}
                
                <div class="invoice-dates">
                    <div class="date-item">
                        <div class="date-label">Invoice Date</div>
                        <div class="date-value">${formatDate(invoice.invoice_date)}</div>
                    </div>
                    ${invoice.due_date ? `
                    <div class="date-item">
                        <div class="date-label">Due Date</div>
                        <div class="date-value">${formatDate(invoice.due_date)}</div>
                    </div>
                    ` : ''}
                </div>

                <div class="customer-section">
                    <div class="section-title">Bill To:</div>
                    <div class="customer-details">
                        <div class="customer-name">${customerName}</div>
                        ${customerEmail ? `<div>${customerEmail}</div>` : ''}
                        ${customerPhone ? `<div>${customerPhone}</div>` : ''}
                        ${customerAddress ? `<div>${customerAddress}</div>` : ''}
                        ${customerGstin ? `<div>GSTIN: <span class="${companyGstin ? 'gstin-highlight' : ''}">${customerGstin}</span></div>` : ''}
                    </div>
                </div>
            </div>
        </div>

        <table class="items-table">
            <thead>
                <tr>
                    <th>Description</th>
                    <th>HSN/SAC</th>
                    <th class="text-right">Qty</th>
                    <th class="text-right">Price</th>
                    <th class="text-right">Amount</th>
                    ${invoiceItems.some(item => item.gst_rate) ? '<th class="text-right">GST Rate</th><th class="text-right">GST Amount</th>' : ''}
                </tr>
            </thead>
            <tbody>
                ${invoiceItems.map(item => `
                <tr>
                    <td>${item.description}${item.item_details ? `<div style="font-size:${Math.max(9, invoiceFontSize - 2)}px; color:#6b7280; margin-top:4px; white-space:pre-line;">${item.item_details}</div>` : ''}</td>
                    <td style="font-family:monospace">${item.hsn_sac_code ? `${item.hsn_sac_type ? `<span style="font-size:${Math.max(8, invoiceFontSize - 3)}px; color:#9ca3af;">${item.hsn_sac_type} </span>` : ''}${item.hsn_sac_code}` : '<span style="color:#d1d5db">—</span>'}</td>
                    <td class="text-right">${item.quantity}</td>
                    <td class="text-right">₹${item.unit_price.toFixed(2)}</td>
                    <td class="text-right">₹${item.amount.toFixed(2)}</td>
                    ${invoiceItems.some(i => i.gst_rate) ? `<td class="text-right">${item.gst_rate || invoice.gst_percentage}%</td><td class="text-right">₹${(item.item_tax_amount || 0).toFixed(2)}</td>` : ''}
                </tr>
                `).join('')}
            </tbody>
        </table>

        <div class="totals-section">
            <div class="totals">
                ${(() => {
                    const subtotalNum = Number(invoice.subtotal || 0)
                    const gstNum = Number(invoice.gst_amount || 0)
                    const totalNum = Number(invoice.total || 0)
                    const explicitDiscount = Number(invoice.discount_amount || 0)
                    const inferredDiscount = explicitDiscount > 0
                        ? explicitDiscount
                        : Math.max(0, Number((subtotalNum + gstNum - totalNum).toFixed(2)))
                    const effectiveDiscount = explicitDiscount > 0 ? explicitDiscount : (inferredDiscount > 1 ? inferredDiscount : 0)
                    const taxableAmount = Math.max(0, subtotalNum - effectiveDiscount)
                    const discountLabel = invoice.discount_type === 'percentage' && invoice.discount_value
                        ? `Discount (${invoice.discount_value}%)`
                        : 'Discount'

                    return `
                <div class="total-row subtotal">
                    <span>Subtotal:</span>
                    <span>₹${subtotalNum.toFixed(2)}</span>
                </div>
                ${effectiveDiscount > 0 ? `
                <div class="total-row" style="color: #f97316; font-weight: 600;">
                    <span>${discountLabel}:</span>
                    <span>-₹${effectiveDiscount.toFixed(2)}</span>
                </div>
                <div class="total-row" style="color: #4b5563; font-size: ${Math.max(10, invoiceFontSize - 1)}px;">
                    <span>Taxable Value:</span>
                    <span>₹${taxableAmount.toFixed(2)}</span>
                </div>
                ` : ''}
                    `
                })()}
                ${invoice.gst_percentage > 0 ? `
                    ${invoice.supply_type === 'intra-state' ? `
                    <div class="total-row">
                        <span>CGST (${(invoice.gst_percentage / 2).toFixed(2)}%):</span>
                        <span>₹${((invoice.cgst_amount || 0)).toFixed(2)}</span>
                    </div>
                    <div class="total-row">
                        <span>SGST (${(invoice.gst_percentage / 2).toFixed(2)}%):</span>
                        <span>₹${((invoice.sgst_amount || 0)).toFixed(2)}</span>
                    </div>
                    ` : `
                    <div class="total-row">
                        <span>IGST (${invoice.gst_percentage}%):</span>
                        <span>₹${((invoice.igst_amount || 0)).toFixed(2)}</span>
                    </div>
                    `}
                ` : ''}
                ${invoice.reverse_charge_applicable ? `
                <div class="total-row" style="color: #dc2626; font-weight: bold;">
                    <span>Reverse Charge Applicable</span>
                    <span>-</span>
                </div>
                ` : ''}
                <div class="total-row grand-total">
                    <span>Total:</span>
                    <span>₹${invoice.total.toFixed(2)}</span>
                </div>
                ${(invoice.amount_paid && invoice.amount_paid > 0) ? `
                <div class="total-row" style="color: #10b981; font-weight: 600; border-top: 1px solid #e5e7eb; padding-top: 8px; margin-top: 4px;">
                    <span>Amount Paid:</span>
                    <span>₹${invoice.amount_paid.toFixed(2)}</span>
                </div>
                ${invoice.amount_remaining && invoice.amount_remaining > 0 ? `
                <div class="total-row" style="color: #f59e0b; font-weight: 600;">
                    <span>Amount Due:</span>
                    <span>₹${invoice.amount_remaining.toFixed(2)}</span>
                </div>
                ` : ''}
                ` : ''}
            </div>
        </div>

        <div style="margin-bottom: 14px; padding: 8px 12px; background: #f8fafc; border-left: 3px solid ${primaryColor}; border-radius: 4px; font-size: ${Math.max(10, invoiceFontSize - 1)}px; color: #334155; page-break-inside: avoid;">
            <span style="font-weight: 600; color: #64748b; text-transform: uppercase; font-size: 10px; letter-spacing: 0.04em;">Amount in Words: </span>
            <span style="font-weight: 600;">${amountInWords}</span>
        </div>

        ${showHsnSummary ? `
        <div style="margin-bottom: 16px; page-break-inside: avoid;">
            <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: #475569; margin-bottom: 6px;">HSN / SAC Tax Summary</div>
            <table style="width: 100%; border-collapse: collapse; font-size: ${Math.max(10, invoiceFontSize - 2)}px; border: 1px solid #e2e8f0;">
                <thead>
                    <tr style="background: #f1f5f9; color: #334155;">
                        <th style="padding: 6px 8px; text-align: left; border-bottom: 1px solid #e2e8f0;">HSN/SAC</th>
                        <th style="padding: 6px 8px; text-align: right; border-bottom: 1px solid #e2e8f0;">Taxable Value</th>
                        ${isIntraState
                            ? `<th style="padding: 6px 8px; text-align: right; border-bottom: 1px solid #e2e8f0;">CGST</th>
                               <th style="padding: 6px 8px; text-align: right; border-bottom: 1px solid #e2e8f0;">SGST</th>`
                            : `<th style="padding: 6px 8px; text-align: right; border-bottom: 1px solid #e2e8f0;">IGST</th>`
                        }
                        <th style="padding: 6px 8px; text-align: right; border-bottom: 1px solid #e2e8f0;">Total Tax</th>
                    </tr>
                </thead>
                <tbody>
                    ${hsnRows.map(row => `
                    <tr>
                        <td style="padding: 5px 8px; border-bottom: 1px solid #f1f5f9; font-family: monospace;">${row.hsn} (${row.gstRate}%)</td>
                        <td style="padding: 5px 8px; border-bottom: 1px solid #f1f5f9; text-align: right;">₹${row.taxableValue.toFixed(2)}</td>
                        ${isIntraState
                            ? `<td style="padding: 5px 8px; border-bottom: 1px solid #f1f5f9; text-align: right;">₹${row.cgst.toFixed(2)}</td>
                               <td style="padding: 5px 8px; border-bottom: 1px solid #f1f5f9; text-align: right;">₹${row.sgst.toFixed(2)}</td>`
                            : `<td style="padding: 5px 8px; border-bottom: 1px solid #f1f5f9; text-align: right;">₹${row.igst.toFixed(2)}</td>`
                        }
                        <td style="padding: 5px 8px; border-bottom: 1px solid #f1f5f9; text-align: right; font-weight: 600;">₹${row.totalTax.toFixed(2)}</td>
                    </tr>`).join('')}
                </tbody>
            </table>
        </div>
        ` : ''}

        ${invoice.notes ? `
        <div class="notes-section">
            <div class="notes-title">Notes:</div>
            <div class="notes-content">${invoice.notes}</div>
        </div>
        ` : ''}
        
        ${isPaid ? `
        <div style="margin: 14px 0; padding: 12px 16px; background-color: #f0fdf4; border: 1.5px solid #22c55e; border-radius: 8px; display: flex; align-items: center; justify-content: space-between;">
            <div style="font-size: 13px; font-weight: 800; color: #15803d; text-transform: uppercase; letter-spacing: 0.08em;">
                ✓ FULLY PAID
            </div>
            ${(invoice.paid_at || invoice.payment_method) ? `
            <div style="font-size: 11px; color: #166534; font-weight: 500;">
                ${invoice.paid_at ? `Settled on ${new Date(invoice.paid_at).toLocaleDateString('en-IN')}` : ''}
                ${invoice.payment_method ? ` · ${invoice.payment_method.replace('_', ' ').toUpperCase()}` : ''}
            </div>
            ` : ''}
        </div>
        ` : ''}

        ${((!isPaid || showBankDetailsWhenPaid) && (paymentInstructions || (showQrCode && paymentQrCodeUrl))) ? `
        <div class="notes-section" style="page-break-inside: avoid;">
            ${paymentInstructions && (showQrCode && paymentQrCodeUrl) ? `
            <div style="display: flex; gap: 24px; align-items: flex-start;">
                <div style="flex: 1;">
                    <div class="notes-title">Payment Instructions:</div>
                    <div class="notes-content">${paymentInstructions}</div>
                </div>
                <div style="text-align: center; min-width: 150px;">
                    <div class="notes-title" style="text-align: center; margin-bottom: 8px;">Scan to Pay</div>
                    <img src="${paymentQrCodeUrl}" alt="Payment QR Code" style="height: 120px; width: 120px; object-fit: contain; border: 2px solid ${primaryColor}; border-radius: 8px;" onerror="this.style.display='none'" />
                    <div style="color: #6b7280; font-size: 11px; margin-top: 6px;">GPay | PhonePe | Paytm | UPI</div>
                </div>
            </div>
            ` : paymentInstructions ? `
            <div class="notes-title">Payment Instructions:</div>
            <div class="notes-content">${paymentInstructions}</div>
            ` : `
            <div style="text-align: center;">
                <div class="notes-title" style="text-align: center; margin-bottom: 8px;">Scan to Pay</div>
                <img src="${paymentQrCodeUrl}" alt="Payment QR Code" style="height: 120px; width: 120px; object-fit: contain; border: 2px solid ${primaryColor}; border-radius: 8px;" onerror="this.style.display='none'" />
                <div style="color: #6b7280; font-size: 11px; margin-top: 6px;">GPay | PhonePe | Paytm | UPI</div>
            </div>
            `}
        </div>
        ` : ''}
        
        ${termsAndConditions ? `
        <div class="notes-section">
            <div class="notes-title">Terms and Conditions:</div>
            <div class="notes-content">${termsAndConditions}</div>
        </div>
        ` : ''}

        <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; margin-top: 36px; padding-bottom: 16px; border-bottom: 1px solid #e5e7eb; page-break-inside: avoid;">
            <div style="text-align: center; min-width: 160px;">
                <div style="border: 1.5px dashed #d1d5db; border-radius: 6px; height: 65px; margin-bottom: 8px;"></div>
                <div style="font-size: 11px; color: #6b7280;">Customer Signature</div>
            </div>
            ${showStamp && companyStampUrl ? `
            <div style="text-align: center;">
                <img src="${companyStampUrl}" alt="Company Stamp" style="max-height: 110px; max-width: 120px; width: auto; height: auto; object-fit: contain; opacity: 0.85; display: block; margin: 0 auto;" onerror="this.style.display='none'" />
                <div style="font-size: 11px; color: #6b7280; margin-top: 8px;">Company Seal</div>
            </div>
            ` : ''}
            ${showSignature && digitalSignatureUrl ? `
            <div style="text-align: center; min-width: 170px;">
                <div style="height: 65px; display: flex; align-items: flex-end; justify-content: center; margin-bottom: 8px;">
                    <img src="${digitalSignatureUrl}" alt="Signature" style="max-height: 65px; max-width: 190px; width: auto; height: auto; object-fit: contain;" onerror="this.style.display='none'" />
                </div>
                <div style="border-top: 2px solid #374151; padding-top: 5px; font-size: 11px; color: #374151; font-weight: 600;">${companyName}</div>
                <div style="font-size: 10px; color: #6b7280; margin-top: 2px;">Authorized Signatory</div>
            </div>
            ` : ''}
        </div>

        ${footerText ? `
        <div class="notes-section" style="text-align: center; color: #9ca3af; font-size: 12px;">
            ${footerText}
        </div>
        ` : ''}

        <div style="margin-top: 24px; padding-top: 12px; border-top: 1px solid #f3f4f6; text-align: center; page-break-inside: avoid;">
            <div style="display: inline-flex; align-items: center; justify-content: center; gap: 6px; font-size: 11px; font-weight: 500; color: #9ca3af;">
                <img src="/logo-icon.svg" alt="BillBooky" style="width: 14px; height: 14px; vertical-align: middle; display: inline-block;" />
                <span>Created with BillBooky</span>
            </div>
        </div>
    </div>
</body>
</html>
    `

    return html
}

export async function generatePurchaseOrderPDF(po: PurchaseOrder): Promise<string> {
    // Get customization settings
    const settings = await getInvoiceSettings()
    
    const primaryColor = settings?.primary_color || '#3B82F6'
    const secondaryColor = settings?.secondary_color || '#8B5CF6'
    const companyName = settings?.company_name || 'Your Company'
    const companyEmail = settings?.company_email || ''
    const companyPhone = settings?.company_phone || ''
    const companyAddress = settings?.company_address || ''
    const companyGstin = settings?.company_gstin || ''
    const companyLogoUrl = settings?.company_logo_url || ''
    const logoSize = settings?.logo_size || 'medium'
    const companyFontFamily = settings?.company_font_family || 'Arial'
    const companyFontSize = settings?.company_font_size || 24
    const companyNameColor = settings?.company_name_color || settings?.primary_color || primaryColor
    const companyFontWeight = settings?.company_font_weight || 'bold'
    const companyDetailsFontFamily = settings?.company_details_font_family || 'Arial'
    const companyDetailsFontSize = settings?.company_details_font_size || 12
    const companyDetailsColor = settings?.company_details_color || '#6b7280'
    const termsFontFamily = settings?.terms_font_family || 'Arial'
    const termsFontSize = settings?.terms_font_size || 12
    const invoiceFontFamily = settings?.invoice_font_family || 'Arial'
    const invoiceFontSize = settings?.invoice_font_size || 12
    const termsAndConditions = po.terms || settings?.terms_and_conditions || ''
    const footerText = settings?.footer_text || 'Thank you for your business!'
    const showCompanyDetails = settings?.show_company_details ?? true
    const showGstin = settings?.show_gstin ?? true
    const showLogo = settings?.show_logo ?? true
    const digitalSignatureUrl = settings?.digital_signature_url || ''
    const showSignature = settings?.show_signature ?? true
    const companyStampUrl = settings?.company_stamp_url || ''
    const showStamp = settings?.show_stamp ?? true
    
    // Determine if Intra-State (CGST+SGST) or Inter-State (IGST) transaction based on state codes
    const buyerStateCode = companyGstin ? companyGstin.trim().slice(0, 2) : '';
    const sellerStateCode = po.vendor?.gstin ? po.vendor.gstin.trim().slice(0, 2) : (po.vendor?.state_code || '');
    const isIntraState = buyerStateCode && sellerStateCode ? buyerStateCode === sellerStateCode : true;

    // Generate HTML for PO PDF
    const html = `
<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Purchase Order ${po.po_number}</title>
    <style>
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }
        body {
            font-family: '${invoiceFontFamily}', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
            font-size: ${invoiceFontSize}px;
            padding: 28px 36px;
            color: #1a1a1a;
            background: white;
        }
        .po-container {
            max-width: 800px;
            margin: 0 auto;
            background: white;
        }
        .header {
            display: flex;
            justify-content: space-between;
            margin-bottom: 25px;
            padding-bottom: 20px;
            border-bottom: 3px solid ${primaryColor};
            gap: 40px;
        }
        .company-info {
            flex: 1;
        }
        .header-right {
            flex: 1;
        }
        .company-name {
            font-family: '${companyFontFamily}', sans-serif;
            font-size: ${companyFontSize}px;
            font-weight: ${companyFontWeight};
            color: ${companyNameColor};
            margin-bottom: 8px;
        }
        .company-details {
            font-family: '${companyDetailsFontFamily}', sans-serif;
            font-size: ${companyDetailsFontSize}px;
            color: ${companyDetailsColor};
            line-height: 1.6;
        }
        .po-title {
            font-size: 28px;
            font-weight: bold;
            color: ${primaryColor};
            text-align: right;
            text-transform: uppercase;
            letter-spacing: 0.5px;
        }
        .po-number {
            font-size: 14px;
            color: #6b7280;
            margin-top: 8px;
            text-align: right;
            font-family: monospace;
            font-weight: bold;
        }
        .po-status {
            text-align: right;
            margin-top: 6px;
        }
        .status-badge {
            display: inline-block;
            font-size: 10px;
            font-weight: bold;
            padding: 3px 8px;
            border-radius: 4px;
            text-transform: uppercase;
            letter-spacing: 0.5px;
        }
        .status-draft { background: #f3f4f6; color: #374151; border: 1px solid #d1d5db; }
        .status-issued { background: #fef3c7; color: #d97706; border: 1px solid #fcd34d; }
        .status-partially_received { background: #eff6ff; color: #2563eb; border: 1px solid #bfdbfe; }
        .status-received { background: #ecfdf5; color: #059669; border: 1px solid #a7f3d0; }
        .status-cancelled { background: #fef2f2; color: #dc2626; border: 1px solid #fca5a5; }

        .po-dates {
            margin-top: 20px;
            margin-bottom: 20px;
        }
        .date-item {
            margin-bottom: 12px;
        }
        .date-label {
            font-size: ${Math.max(10, invoiceFontSize - 2)}px;
            color: #6b7280;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            margin-bottom: 4px;
        }
        .date-value {
            font-size: ${invoiceFontSize + 2}px;
            font-weight: 600;
        }
        .section-title {
            font-size: 11px;
            font-weight: 700;
            margin-bottom: 8px;
            color: ${primaryColor};
            text-transform: uppercase;
            letter-spacing: 0.8px;
            border-bottom: 1px solid #f3f4f6;
            padding-bottom: 4px;
        }
        .gstin-highlight {
            background: #fef3c7;
            padding: 2px 6px;
            border-radius: 4px;
            font-weight: 600;
            color: #92400e;
            display: inline-block;
        }
        .items-table {
            width: 100%;
            border-collapse: collapse;
            margin-bottom: 16px;
            page-break-inside: auto;
        }
        .items-table thead {
            background: linear-gradient(135deg, ${primaryColor}, ${secondaryColor});
            color: white !important;
        }
        .items-table th {
            padding: 12px;
            text-align: left;
            font-size: ${Math.max(10, invoiceFontSize - 1)}px;
            font-weight: 600;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            color: white !important;
        }
        .items-table th.text-right {
            text-align: right;
        }
        .items-table th.text-center {
            text-align: center;
        }
        .items-table td {
            padding: 12px;
            border-bottom: 1px solid #f3f4f6;
            color: #4b5563;
            font-size: ${invoiceFontSize}px;
        }
        .items-table td.text-right {
            text-align: right;
        }
        .items-table td.text-center {
            text-align: center;
        }
        .totals-section {
            display: flex;
            justify-content: flex-end;
            margin-bottom: 16px;
            page-break-inside: avoid;
        }
        .totals {
            width: 300px;
        }
        .total-row {
            display: flex;
            justify-content: space-between;
            padding: 8px 0;
            color: #4b5563;
            font-size: ${invoiceFontSize}px;
        }
        .total-row.subtotal {
            border-bottom: 1px solid #e5e7eb;
        }
        .total-row.grand-total {
            border-top: 2px solid ${primaryColor};
            padding-top: 12px;
            margin-top: 8px;
            font-size: ${invoiceFontSize + 6}px;
            font-weight: bold;
            color: ${primaryColor};
        }
        .notes-section {
            border-top: 1px solid #e5e7eb;
            padding-top: 14px;
            margin-bottom: 14px;
            page-break-inside: avoid;
        }
        .notes-title {
            font-size: ${invoiceFontSize + 2}px;
            font-weight: 600;
            margin-bottom: 8px;
            color: ${primaryColor};
        }
        .notes-content {
            color: #6b7280;
            line-height: 1.6;
            white-space: pre-wrap;
            font-family: '${termsFontFamily}', sans-serif;
            font-size: ${termsFontSize}px;
        }
        @media print {
            @page {
                margin: 1cm 1.5cm;
                size: A4;
            }
            body {
                margin: 0;
                padding: 20px;
                background: white;
            }
            .po-container {
                padding: 0;
                max-width: 100% !important;
                width: 100% !important;
                margin: 0 !important;
            }
            .no-print {
                display: none !important;
            }
        }
    </style>
</head>
<body>
    <div class="po-container">
        <div class="header">
            <div class="company-info">
                ${showLogo && companyLogoUrl && companyLogoUrl.trim() ? `
                <div style="margin-bottom: 12px;">
                    <img src="${companyLogoUrl}" alt="Company Logo" style="height: ${logoSize === 'large' ? '128px' : logoSize === 'small' ? '64px' : '96px'}; width: ${logoSize === 'large' ? '128px' : logoSize === 'small' ? '64px' : '96px'}; object-fit: contain;" onerror="this.style.display='none'" />
                </div>
                ` : ''}
                <div class="company-name">${companyName}</div>
                ${showCompanyDetails ? `
                <div class="company-details">
                    ${companyAddress ? `<div>${companyAddress}</div>` : ''}
                    ${companyEmail ? `<div>Email: ${companyEmail}</div>` : ''}
                    ${companyPhone ? `<div>Phone: ${companyPhone}</div>` : ''}
                    ${showGstin && companyGstin ? `<div>GSTIN: <span class="gstin-highlight">${companyGstin}</span></div>` : ''}
                </div>
                ` : ''}
            </div>
            <div class="header-right">
                <div class="po-title">PURCHASE ORDER</div>
                <div class="po-number">${po.po_number}</div>
                <div class="po-status">
                    <span class="status-badge status-${po.status}">
                        ${po.status.replace('_', ' ')}
                    </span>
                </div>
                
                <div class="po-dates">
                    <div class="date-item">
                        <div class="date-label">Order Date</div>
                        <div class="date-value">${formatDate(po.po_date)}</div>
                    </div>
                    ${po.expected_delivery_date ? `
                    <div class="date-item">
                        <div class="date-label">Expected Delivery</div>
                        <div class="date-value">${formatDate(po.expected_delivery_date)}</div>
                    </div>
                    ` : ''}
                </div>
            </div>
        </div>

        <!-- Address Blocks Grid -->
        <div style="display: flex; gap: 32px; margin-bottom: 25px; page-break-inside: avoid;">
            <!-- Vendor Details -->
            <div style="flex: 1; border: 1px solid #e5e7eb; border-radius: 8px; padding: 16px; background-color: #fafafa;">
                <div class="section-title">Vendor / Supplier:</div>
                <div style="font-size: ${invoiceFontSize}px; line-height: 1.5; color: #4b5563;">
                    <div style="font-weight: 700; font-size: ${invoiceFontSize + 2}px; color: #111827; margin-bottom: 6px;">${po.vendor_name}</div>
                    ${po.vendor?.contact_person ? `<div style="margin-bottom: 4px;"><span style="color: #9ca3af; font-weight: 500;">Attn:</span> ${po.vendor.contact_person}</div>` : ''}
                    ${po.vendor?.address ? `<div style="margin-bottom: 6px; white-space: pre-line;">${po.vendor.address}</div>` : ''}
                    ${po.vendor_email ? `<div style="margin-bottom: 4px;"><span style="color: #9ca3af; font-weight: 500;">Email:</span> ${po.vendor_email}</div>` : ''}
                    ${po.vendor?.phone ? `<div style="margin-bottom: 4px;"><span style="color: #9ca3af; font-weight: 500;">Phone:</span> ${po.vendor.phone}</div>` : ''}
                    ${po.vendor?.gstin ? `<div style="margin-top: 8px;"><span style="color: #9ca3af; font-weight: 500;">GSTIN:</span> <span class="gstin-highlight">${po.vendor.gstin}</span></div>` : ''}
                </div>
            </div>
            
            <!-- Bill To & Ship To Details -->
            <div style="flex: 1; display: flex; flex-direction: column; gap: 16px;">
                <!-- Bill To -->
                <div style="border: 1px solid #e5e7eb; border-radius: 8px; padding: 12px 16px; flex: 1;">
                    <div class="section-title">Bill To (Buyer):</div>
                    <div style="font-size: ${invoiceFontSize}px; line-height: 1.4; color: #4b5563;">
                        <strong style="color: #111827; font-size: ${invoiceFontSize + 1}px;">${companyName}</strong>
                        ${companyAddress ? `<div style="margin-top: 3px; font-size: ${invoiceFontSize - 1}px;">${companyAddress}</div>` : ''}
                        ${showGstin && companyGstin ? `<div style="margin-top: 6px; font-size: ${invoiceFontSize - 1}px;"><span style="color: #9ca3af; font-weight: 500;">GSTIN:</span> <span class="gstin-highlight">${companyGstin}</span></div>` : ''}
                    </div>
                </div>
                
                <!-- Ship To -->
                <div style="border: 1px solid #e5e7eb; border-radius: 8px; padding: 12px 16px; flex: 1;">
                    <div class="section-title">Ship To / Delivery Location:</div>
                    <div style="font-size: ${invoiceFontSize}px; line-height: 1.4; color: #4b5563;">
                        <strong style="color: #111827; font-size: ${invoiceFontSize + 1}px;">${companyName}</strong>
                        ${companyAddress ? `<div style="margin-top: 3px; font-size: ${invoiceFontSize - 1}px;">${companyAddress}</div>` : ''}
                    </div>
                </div>
            </div>
        </div>

        <table class="items-table">
            <thead>
                <tr>
                    <th style="width: 60px;" class="text-center">S.No.</th>
                    <th>Item & Description</th>
                    <th class="text-right" style="width: 80px;">Qty</th>
                    <th class="text-right" style="width: 120px;">Unit Price</th>
                    <th class="text-right" style="width: 80px;">GST Rate</th>
                    <th class="text-right" style="width: 120px;">Amount</th>
                </tr>
            </thead>
            <tbody>
                ${po.items ? po.items.map((item, index) => `
                <tr>
                    <td class="text-center">${index + 1}</td>
                    <td>
                        <div style="font-weight: 600; color: #1f2937;">${item.item_name}</div>
                        ${item.description ? `<div style="font-size: ${Math.max(9, invoiceFontSize - 2)}px; color: #6b7280; margin-top: 4px; white-space: pre-wrap;">${item.description}</div>` : ''}
                    </td>
                    <td class="text-right">${item.quantity}</td>
                    <td class="text-right">₹${(item.unit_price || 0).toFixed(2)}</td>
                    <td class="text-right">${item.gst_rate}%</td>
                    <td class="text-right">₹${(item.total_amount || 0).toFixed(2)}</td>
                </tr>
                `).join('') : `<tr><td colspan="6" class="text-center">No items ordered</td></tr>`}
            </tbody>
        </table>

        <div class="totals-section">
            <div class="totals">
                <div class="total-row subtotal">
                    <span>Subtotal:</span>
                    <span>₹${(po.subtotal || 0).toFixed(2)}</span>
                </div>
                ${(po.tax_total || 0) > 0 ? (
                    isIntraState ? `
                    <div class="total-row">
                        <span>CGST (${(po.items?.[0]?.gst_rate ? po.items[0].gst_rate / 2 : 9).toFixed(1)}%):</span>
                        <span>₹${((po.tax_total || 0) / 2).toFixed(2)}</span>
                    </div>
                    <div class="total-row">
                        <span>SGST (${(po.items?.[0]?.gst_rate ? po.items[0].gst_rate / 2 : 9).toFixed(1)}%):</span>
                        <span>₹${((po.tax_total || 0) / 2).toFixed(2)}</span>
                    </div>
                    ` : `
                    <div class="total-row">
                        <span>IGST (${(po.items?.[0]?.gst_rate || 18).toFixed(1)}%):</span>
                        <span>₹${(po.tax_total || 0).toFixed(2)}</span>
                    </div>
                    `
                ) : `
                <div class="total-row">
                    <span>GST Tax:</span>
                    <span>₹${(po.tax_total || 0).toFixed(2)}</span>
                </div>
                `}
                <div class="total-row grand-total">
                    <span>Total Amount:</span>
                    <span>₹${(po.total_amount || 0).toFixed(2)}</span>
                </div>
            </div>
        </div>

        ${po.notes ? `
        <div class="notes-section">
            <div class="notes-title">Notes / Instructions:</div>
            <div class="notes-content">${po.notes}</div>
        </div>
        ` : ''}
        
        ${termsAndConditions ? `
        <div class="notes-section">
            <div class="notes-title">Terms and Conditions:</div>
            <div class="notes-content">${termsAndConditions}</div>
        </div>
        ` : ''}

        <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; margin-top: 36px; padding-bottom: 16px; border-bottom: 1px solid #e5e7eb; page-break-inside: avoid;">
            <div style="text-align: center; min-width: 200px;">
                <div style="border: 1.5px dashed #d1d5db; border-radius: 6px; height: 65px; margin-bottom: 8px;"></div>
                <div style="font-size: 11px; color: #6b7280; font-weight: 600;">Vendor Acknowledgment</div>
                <div style="font-size: 9px; color: #9ca3af; margin-top: 2px;">(Sign & date to accept this order)</div>
            </div>
            ${showStamp && companyStampUrl ? `
            <div style="text-align: center;">
                <img src="${companyStampUrl}" alt="Company Stamp" style="max-height: 110px; max-width: 120px; width: auto; height: auto; object-fit: contain; opacity: 0.85; display: block; margin: 0 auto;" onerror="this.style.display='none'" />
                <div style="font-size: 11px; color: #6b7280; margin-top: 8px;">Company Seal</div>
            </div>
            ` : ''}
            ${showSignature && digitalSignatureUrl ? `
            <div style="text-align: center; min-width: 170px;">
                <div style="height: 65px; display: flex; align-items: flex-end; justify-content: center; margin-bottom: 8px;">
                    <img src="${digitalSignatureUrl}" alt="Signature" style="max-height: 65px; max-width: 190px; width: auto; height: auto; object-fit: contain;" onerror="this.style.display='none'" />
                </div>
                <div style="border-top: 2px solid #374151; padding-top: 5px; font-size: 11px; color: #374151; font-weight: 600;">${companyName}</div>
                <div style="font-size: 10px; color: #6b7280; margin-top: 2px;">Authorized Buyer Signatory</div>
            </div>
            ` : ''}
        </div>

        ${footerText ? `
        <div class="notes-section" style="text-align: center; color: #9ca3af; font-size: 12px;">
            ${footerText}
        </div>
        ` : ''}

        <div style="margin-top: 24px; padding-top: 12px; border-top: 1px solid #f3f4f6; text-align: center; page-break-inside: avoid;">
            <div style="display: inline-flex; align-items: center; justify-content: center; gap: 6px; font-size: 11px; font-weight: 500; color: #9ca3af;">
                <img src="/logo-icon.svg" alt="BillBooky" style="width: 14px; height: 14px; vertical-align: middle; display: inline-block;" />
                <span>Created with BillBooky</span>
            </div>
        </div>
    </div>
</body>
</html>
    `
    return html
}

function numberToWords(num: number): string {
    if (num === 0) return 'zero'
    const a = ['', 'one ', 'two ', 'three ', 'four ', 'five ', 'six ', 'seven ', 'eight ', 'nine ', 'ten ', 'eleven ', 'twelve ', 'thirteen ', 'fourteen ', 'fifteen ', 'sixteen ', 'seventeen ', 'eighteen ', 'nineteen ']
    const b = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']
    const n = ('000000000' + num).substr(-9).match(/^(\d{2})(\d{2})(\d{2})(\d{1})(\d{2})$/)
    if (!n) return ''
    let str = ''
    str += (Number(n[1]) != 0) ? (a[Number(n[1])] || b[n[1][0] as any] + ' ' + a[n[1][1] as any]) + 'crore ' : ''
    str += (Number(n[2]) != 0) ? (a[Number(n[2])] || b[n[2][0] as any] + ' ' + a[n[2][1] as any]) + 'lakh ' : ''
    str += (Number(n[3]) != 0) ? (a[Number(n[3])] || b[n[3][0] as any] + ' ' + a[n[3][1] as any]) + 'thousand ' : ''
    str += (Number(n[4]) != 0) ? (a[Number(n[4])] || b[n[4][0] as any] + ' ' + a[n[4][1] as any]) + 'hundred ' : ''
    str += (Number(n[5]) != 0) ? ((str != '') ? 'and ' : '') + (a[Number(n[5])] || b[n[5][0] as any] + ' ' + a[n[5][1] as any]) : ''
    return str.trim()
}

export async function generatePayslipPDF(payslip: any, ownerSettings?: Partial<InvoiceSettings> | null): Promise<string> {
    const settings = ownerSettings || await getInvoiceSettings()
    
    const primaryColor = settings?.primary_color || '#3B82F6'
    const companyName = settings?.company_name || 'Your Company'
    const companyAddress = settings?.company_address || ''
    const companyLogoUrl = settings?.company_logo_url || ''
    const companyNameColor = settings?.company_name_color || settings?.primary_color || primaryColor
    const companyStampUrl = settings?.company_stamp_url || ''
    const digitalSignatureUrl = settings?.digital_signature_url || ''
    const showStamp = settings?.show_stamp ?? true
    const showSignature = settings?.show_signature ?? true

    const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
    const monthName = monthNames[payslip.month - 1]
    const emp = payslip.employee

    const html = `
<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Payslip ${emp?.name}</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: 12px; padding: 40px; color: #1f2937; background: white; }
        .payslip-container { max-width: 800px; margin: 0 auto; background: white; border: 1px solid #e5e7eb; padding: 40px; border-radius: 8px; }
        .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid ${primaryColor}; padding-bottom: 20px; margin-bottom: 24px; }
        .company-name { font-size: 24px; font-weight: 800; color: ${companyNameColor}; margin-bottom: 4px; }
        .company-address { font-size: 11px; color: #6b7280; max-width: 250px; line-height: 1.5; white-space: pre-wrap; }
        .payslip-title { text-align: right; }
        .payslip-title h1 { font-size: 28px; font-weight: 900; color: #111827; letter-spacing: 1px; margin-bottom: 8px; text-transform: uppercase; }
        .payslip-period { display: inline-block; padding: 4px 12px; background: #f3f4f6; color: #374151; font-weight: 700; font-size: 11px; border-radius: 9999px; }
        
        .emp-details { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; background: #f9fafb; padding: 16px; border-radius: 8px; margin-bottom: 24px; border: 1px solid #f3f4f6; }
        .detail-item { display: flex; flex-direction: column; gap: 4px; }
        .detail-label { font-size: 10px; font-weight: 600; color: #6b7280; text-transform: uppercase; letter-spacing: 0.5px; }
        .detail-value { font-size: 12px; font-weight: 700; color: #111827; }
        
        .attendance-summary { display: flex; gap: 32px; padding: 12px 16px; background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 8px; margin-bottom: 24px; }
        .att-item { display: flex; gap: 8px; align-items: center; font-size: 11px; }
        .att-label { color: #4b5563; font-weight: 600; }
        .att-value { font-weight: 700; color: #1d4ed8; }
        
        .salary-breakdown { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-bottom: 24px; }
        .section-title { font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 12px; padding-bottom: 4px; border-bottom: 2px solid; }
        .earnings-title { color: #047857; border-color: #34d399; }
        .deductions-title { color: #be123c; border-color: #fb7185; }
        
        .line-item { display: flex; justify-content: space-between; padding: 6px 0; font-size: 12px; }
        .line-label { color: #4b5563; }
        .line-val { font-family: monospace; font-weight: 600; font-size: 13px; color: #111827; }
        .deduction-val { color: #be123c; }
        
        .section-total { display: flex; justify-content: space-between; padding: 10px 0; font-weight: 800; font-size: 13px; border-top: 1px solid #e5e7eb; margin-top: 4px; }
        
        .net-pay-banner { background: ${primaryColor}; color: white; padding: 20px; border-radius: 8px; display: flex; justify-content: space-between; align-items: center; margin-bottom: 32px; }
        .net-pay-label { font-size: 12px; font-weight: 600; opacity: 0.9; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 4px; }
        .net-pay-amount { font-size: 28px; font-weight: 900; }
        .net-pay-words { font-size: 11px; font-style: italic; opacity: 0.9; text-transform: capitalize; }
        
        .footer-signatures { display: flex; justify-content: flex-end; gap: 48px; padding-top: 24px; border-top: 1px solid #e5e7eb; margin-top: 40px; page-break-inside: avoid; }
        .sig-box { text-align: center; }
        .sig-line { width: 150px; border-top: 1px solid #9ca3af; padding-top: 8px; margin-top: 60px; font-size: 11px; color: #4b5563; font-weight: 600; }
        .img-container { height: 60px; display: flex; align-items: flex-end; justify-content: center; margin-bottom: -60px; }
        .footer-note { text-align: center; font-size: 10px; color: #9ca3af; margin-top: 24px; }
    </style>
</head>
<body>
    <div class="payslip-container">
        <div class="header">
            <div>
                ${companyLogoUrl ? `<img src="${companyLogoUrl}" alt="Logo" style="max-height: 40px; margin-bottom: 8px;">` : ''}
                <div class="company-name">${companyName}</div>
                <div class="company-address">${companyAddress}</div>
            </div>
            <div class="payslip-title">
                <h1>PAYSLIP</h1>
                <div class="payslip-period">${monthName.toUpperCase()} ${payslip.year}</div>
            </div>
        </div>

        <div class="emp-details">
            <div class="detail-item">
                <span class="detail-label">Employee Name</span>
                <span class="detail-value">${emp?.name}</span>
            </div>
            <div class="detail-item">
                <span class="detail-label">Employee Code</span>
                <span class="detail-value">${emp?.employee_code}</span>
            </div>
            <div class="detail-item">
                <span class="detail-label">Designation</span>
                <span class="detail-value">${emp?.designation || '-'}</span>
            </div>
            <div class="detail-item">
                <span class="detail-label">Department</span>
                <span class="detail-value">${emp?.department || '-'}</span>
            </div>
            <div class="detail-item">
                <span class="detail-label">Date of Joining</span>
                <span class="detail-value">${emp?.date_of_joining ? new Date(emp.date_of_joining).toLocaleDateString() : '-'}</span>
            </div>
            <div class="detail-item">
                <span class="detail-label">PAN Number</span>
                <span class="detail-value">${emp?.pan_number || '-'}</span>
            </div>
            <div class="detail-item">
                <span class="detail-label">Bank Account</span>
                <span class="detail-value">${emp?.bank_account_number || '-'}</span>
            </div>
            <div class="detail-item">
                <span class="detail-label">IFSC Code</span>
                <span class="detail-value">${emp?.ifsc_code || '-'}</span>
            </div>
        </div>

        <div class="attendance-summary">
            <div class="att-item"><span class="att-label">Total Working Days:</span> <span class="att-value">${payslip.working_days || '-'}</span></div>
            <div class="att-item"><span class="att-label">Days Present:</span> <span class="att-value">${payslip.days_present || '-'}</span></div>
            <div class="att-item"><span class="att-label">LOP Days:</span> <span class="att-value" style="color: #be123c;">${payslip.lop_days || 0}</span></div>
        </div>

        <div class="salary-breakdown">
            <div>
                <div class="section-title earnings-title">Earnings</div>
                <div class="line-item"><span class="line-label">Basic Salary</span><span class="line-val">₹${Number(payslip.basic_salary).toFixed(2)}</span></div>
                <div class="line-item"><span class="line-label">House Rent Allowance</span><span class="line-val">₹${Number(payslip.hra).toFixed(2)}</span></div>
                <div class="line-item"><span class="line-label">Conveyance</span><span class="line-val">₹${Number(payslip.conveyance).toFixed(2)}</span></div>
                ${payslip.medical_allowance ? `<div class="line-item"><span class="line-label">Medical Allowance</span><span class="line-val">₹${Number(payslip.medical_allowance).toFixed(2)}</span></div>` : ''}
                ${payslip.travel_allowance ? `<div class="line-item"><span class="line-label">Travel Allowance</span><span class="line-val">₹${Number(payslip.travel_allowance).toFixed(2)}</span></div>` : ''}
                <div class="line-item"><span class="line-label">Special Allowance</span><span class="line-val">₹${Number(payslip.special_allowance).toFixed(2)}</span></div>
                <div class="section-total"><span>Gross Earnings (A)</span><span>₹${Number(payslip.gross_salary).toFixed(2)}</span></div>
            </div>
            <div>
                <div class="section-title deductions-title">Deductions</div>
                <div class="line-item"><span class="line-label">Provident Fund (PF)</span><span class="line-val deduction-val">₹${Number(payslip.pf_deduction).toFixed(2)}</span></div>
                <div class="line-item"><span class="line-label">ESI</span><span class="line-val deduction-val">₹${Number(payslip.esi_deduction).toFixed(2)}</span></div>
                <div class="line-item"><span class="line-label">Professional Tax (PT)</span><span class="line-val deduction-val">₹${Number(payslip.professional_tax || 0).toFixed(2)}</span></div>
                <div class="line-item"><span class="line-label">TDS</span><span class="line-val deduction-val">₹${Number(payslip.tds_deduction).toFixed(2)}</span></div>
                ${payslip.other_deduction > 0 ? `<div class="line-item"><span class="line-label">Other Deductions</span><span class="line-val deduction-val">₹${Number(payslip.other_deduction).toFixed(2)}</span></div>` : ''}
                <div class="section-total"><span>Total Deductions (B)</span><span class="deduction-val">₹${Number(payslip.total_deductions).toFixed(2)}</span></div>
            </div>
        </div>

        <div class="net-pay-banner">
            <div>
                <div class="net-pay-label">Net Take-Home Pay (A - B)</div>
                <div class="net-pay-words">Rupees ${numberToWords(Math.round(payslip.net_salary))} Only</div>
            </div>
            <div class="net-pay-amount">₹${Number(payslip.net_salary).toLocaleString('en-IN', { minimumFractionDigits: 2 })}</div>
        </div>

        ${(showStamp && companyStampUrl) || (showSignature && digitalSignatureUrl) ? `
        <div class="footer-signatures">
            ${showStamp && companyStampUrl ? `
            <div class="sig-box">
                <div class="img-container">
                    <img src="${companyStampUrl}" alt="Company Stamp" style="max-height: 80px; opacity: 0.8;">
                </div>
                <div class="sig-line">Company Seal</div>
            </div>
            ` : ''}
            ${showSignature && digitalSignatureUrl ? `
            <div class="sig-box">
                <div class="img-container">
                    <img src="${digitalSignatureUrl}" alt="Signature" style="max-height: 60px;">
                </div>
                <div class="sig-line">Authorized Signatory</div>
            </div>
            ` : ''}
        </div>
        ` : ''}

        <div class="footer-note">
            This is a computer-generated document. No signature is required.
        </div>
    </div>
</body>
</html>
    `
    return html
}
