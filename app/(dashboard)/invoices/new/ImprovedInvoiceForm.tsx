'use client'

import { useState, useEffect, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { 
  ArrowLeft, Plus, Trash2, Send, 
  User, Receipt, FileText, 
  AlertCircle, CheckCircle2, ChevronDown, ChevronUp,
  Sparkles, Shield, Clock, X, UserPlus, Download, CheckCircle, Mail, Loader2, ExternalLink,
  Building2, Briefcase, Repeat, MapPin, CalendarDays, Users2, PartyPopper
} from 'lucide-react'
import { createInvoice } from '../actions'
import { createProformaInvoice } from '@/lib/advanced-invoice-actions'
import { linkLeadToInvoice } from '@/lib/crm-actions'
import { saveItemFromInvoice, deleteSavedItem as deleteSavedItemAction } from '../../items/actions'
import { createOrganizationAction } from '@/app/(dashboard)/organizations/actions'
import type { Customer, InventoryItem as InventoryOption, Organization, SavedItem } from '@/lib/types'

interface InvoiceItem {
  id: string
  description: string
  details: string
  inventory_item_id?: string
  inventory_name?: string
  available_stock?: number
  hsn_sac_code: string
  hsn_sac_type: 'HSN' | 'SAC' | ''
  quantity: number
  unit_price: number
  gst_rate: number
  amount: number
  cgst: number
  sgst: number
  igst: number
}

interface MilestoneStage {
  label: string
  percentage: number
}

interface MilestonePreset {
  id: string
  name: string
  badge: string
  stages: MilestoneStage[]
}

const EVENT_MILESTONE_PRESETS: MilestonePreset[] = [
  {
    id: 'standard_20_50_30',
    name: '20 / 50 / 30 Event Standard',
    badge: 'Popular',
    stages: [
      { label: 'Booking Advance', percentage: 20 },
      { label: 'Pre-Event Vendor Lock', percentage: 50 },
      { label: 'Post-Event Settlement', percentage: 30 },
    ],
  },
  {
    id: 'mice_25_35_30_10',
    name: '25 / 35 / 30 / 10 MICE Split',
    badge: 'Corporate',
    stages: [
      { label: 'Booking Deposit', percentage: 25 },
      { label: 'Venue & Production Lock', percentage: 35 },
      { label: 'Event Day Readiness', percentage: 30 },
      { label: 'Post-Event Closure', percentage: 10 },
    ],
  },
  {
    id: 'split_50_50',
    name: '50 / 50 Advance & Balance',
    badge: 'Simple',
    stages: [
      { label: 'Booking Advance', percentage: 50 },
      { label: 'Final Settlement', percentage: 50 },
    ],
  },
]

interface ImprovedInvoiceFormProps {
  customers: Customer[]
  organizations?: Organization[]
  savedItems?: SavedItem[]
  inventoryItems?: InventoryOption[]
  initialCustomerId?: string
  initialOrganizationId?: string
  initialAmount?: number
  initialTitle?: string
  initialLeadId?: string
  initialDocumentType?: 'standard' | 'proforma'
  businessProfile?: {
    businessType: string
    metadata?: Record<string, any>
    config?: any
  } | null
}

export function ImprovedInvoiceForm({ 
  customers: initialCustomers = [], 
  organizations: initialOrganizations = [],
  savedItems: rawSavedItems = [], 
  inventoryItems: rawInventoryItems = [],
  initialCustomerId,
  initialOrganizationId,
  initialAmount,
  initialTitle,
  initialLeadId,
  initialDocumentType = 'standard',
  businessProfile
}: ImprovedInvoiceFormProps) {
  const safeInitialCustomers = initialCustomers || []
  const savedItems = rawSavedItems || []
  const inventoryItems = rawInventoryItems || []
  const [documentKind, setDocumentKind] = useState<'standard' | 'proforma'>(initialDocumentType)
  const [proformaValidUntil, setProformaValidUntil] = useState('')

  // Event Management vertical detection
  const isEventVertical = businessProfile?.businessType === 'event_management' || 
                          businessProfile?.config?.features?.hasEventMilestones === true ||
                          businessProfile?.metadata?.vertical === 'event_management'

  const [eventName, setEventName] = useState('')
  const [eventVenue, setEventVenue] = useState('')
  const [eventStartDate, setEventStartDate] = useState('')
  const [eventEndDate, setEventEndDate] = useState('')
  const [eventPax, setEventPax] = useState('')
  const [selectedMilestonePresetId, setSelectedMilestonePresetId] = useState<string | null>(null)
  const [activeMilestonePct, setActiveMilestonePct] = useState<number | null>(null)

  const router = useRouter()
  const [, startTransition] = useTransition()
  const [currentStep, setCurrentStep] = useState(1)
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [showAddCustomerModal, setShowAddCustomerModal] = useState(false)
  const [customers, setCustomers] = useState<Customer[]>(safeInitialCustomers)
  const [organizations, setOrganizations] = useState<Organization[]>(initialOrganizations || [])
  const [selectedOrganizationId, setSelectedOrganizationId] = useState<string>(initialOrganizationId || '')
  const [showOrgFilterAll, setShowOrgFilterAll] = useState(false)
  const [showQuickOrgModal, setShowQuickOrgModal] = useState(false)
  const [isCreatingOrg, setIsCreatingOrg] = useState(false)
  const [quickOrgName, setQuickOrgName] = useState('')
  const [quickOrgGstin, setQuickOrgGstin] = useState('')
  const [quickOrgCity, setQuickOrgCity] = useState('')

  // Customer modal organization controls
  const [modalOrgMode, setModalOrgMode] = useState<'existing' | 'new' | 'none'>(initialOrganizationId ? 'existing' : 'existing')
  const [modalSelectedOrgId, setModalSelectedOrgId] = useState<string>(initialOrganizationId || '')
  const [modalNewOrgName, setModalNewOrgName] = useState<string>('')
  const [showSuccessModal, setShowSuccessModal] = useState(false)
  const [createdInvoiceId, setCreatedInvoiceId] = useState<string | null>(null)
  const [isDownloading, setIsDownloading] = useState(false)
  const [showSaveItemModal, setShowSaveItemModal] = useState(false)
  const [savedItemToSave, setSavedItemToSave] = useState<InvoiceItem | null>(null)
  const [itemName, setItemName] = useState('')
  const [isSavingItem, setIsSavingItem] = useState(false)
  const [isSendingEmail, setIsSendingEmail] = useState(false)

  // Form state
  const [formData, setFormData] = useState({
    customer_id: initialCustomerId || '',
    invoice_date: new Date().toISOString().split('T')[0],
    due_date: '',
    supply_type: 'intra-state' as 'intra-state' | 'inter-state',
    reverse_charge_applicable: false,
    is_recurring: false,
    recurring_frequency: 'monthly' as 'monthly' | 'yearly',
    recurring_start_date: new Date().toISOString().split('T')[0],
    recurring_end_date: '',
    recurring_never_expires: true,
    notes: initialLeadId ? `Generated from CRM Lead` : '',
    // Discount
    discount_type: 'percentage' as 'percentage' | 'flat',
    discount_value: 0,
    // Payment collection
    mark_as_paid: false,
    payment_amount: 0,
    payment_method: '' as '' | 'cash' | 'bank_transfer' | 'upi' | 'card' | 'cheque',
    payment_date: new Date().toISOString().split('T')[0],
    payment_notes: '',
    show_bank_details_when_paid: false
  })

  const [items, setItems] = useState<InvoiceItem[]>([
    {
      id: crypto.randomUUID(),
      description: initialTitle || '',
      details: initialLeadId ? `Deal: ${initialTitle || ''}` : '',
      hsn_sac_code: '',
      hsn_sac_type: '',
      quantity: 1,
      unit_price: initialAmount || 0,
      gst_rate: 18,
      amount: initialAmount || 0,
      cgst: initialAmount ? (initialAmount * 0.09) : 0,
      sgst: initialAmount ? (initialAmount * 0.09) : 0,
      igst: 0
    }
  ])

  // Recalculate GST breakdown when supply type changes (not on every items change to avoid infinite loop)
  useEffect(() => {
    setItems(prevItems => prevItems.map(item => {
      const gstAmount = (item.amount * item.gst_rate) / 100
      return {
        ...item,
        cgst: formData.supply_type === 'intra-state' ? gstAmount / 2 : 0,
        sgst: formData.supply_type === 'intra-state' ? gstAmount / 2 : 0,
        igst: formData.supply_type === 'inter-state' ? gstAmount : 0
      }
    }))
  }, [formData.supply_type])

  // Calculate totals
  const subtotal = items.reduce((sum, item) => sum + item.amount, 0)
  const discountAmount = formData.discount_type === 'percentage'
    ? (subtotal * Math.min(formData.discount_value, 100)) / 100
    : Math.min(formData.discount_value, subtotal)
  const discountedSubtotal = subtotal - discountAmount
  const totalCGST = formData.supply_type === 'intra-state'
    ? items.reduce((sum, item) => sum + (item.amount / subtotal || 0) * discountedSubtotal * item.gst_rate / 200, 0)
    : 0
  const totalSGST = totalCGST
  const totalIGST = formData.supply_type === 'inter-state'
    ? items.reduce((sum, item) => sum + (item.amount / subtotal || 0) * discountedSubtotal * item.gst_rate / 100, 0)
    : 0
  const gstPercentage = items.length > 0 ? items[0].gst_rate : 18
  const total = discountedSubtotal + totalCGST + totalSGST + totalIGST

  const selectedMilestonePreset = EVENT_MILESTONE_PRESETS.find(p => p.id === selectedMilestonePresetId) || null

  // Auto-update payment amount when total changes, mark_as_paid changes, or milestone percentage changes
  useEffect(() => {
    if (formData.mark_as_paid) {
      const targetAmount = activeMilestonePct !== null
        ? Math.round(total * activeMilestonePct) / 100
        : total
      setFormData(prev => ({
        ...prev,
        payment_amount: targetAmount
      }))
    }
  }, [total, formData.mark_as_paid, activeMilestonePct])

  // Validation
  const validateStep = (step: number): boolean => {
    const newErrors: Record<string, string> = {}

    if (step === 1) {
      if (!formData.customer_id) newErrors.customer_id = 'Please select a customer'
      if (!formData.invoice_date) newErrors.invoice_date = 'Invoice date is required'
    }

    if (step === 2) {
      items.forEach((item, index) => {
        if (!item.description) newErrors[`item-${index}-desc`] = 'Description required'
        if (item.quantity <= 0) newErrors[`item-${index}-qty`] = 'Quantity must be positive'
        if (item.unit_price <= 0) newErrors[`item-${index}-price`] = 'Price must be positive'
      })
    }

    if (step === 3) {
      if (formData.mark_as_paid) {
        if (!formData.payment_method) newErrors.payment_method = 'Please select a payment method'
        if (!formData.payment_amount || formData.payment_amount <= 0) newErrors.payment_amount = 'Payment amount must be greater than 0'
      }
    }

    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  // Add item
  const addItem = () => {
    setItems([...items, {
      id: crypto.randomUUID(),
      description: '',
      details: '',
      hsn_sac_code: '',
      hsn_sac_type: '',
      quantity: 1,
      unit_price: 0,
      gst_rate: 18,
      amount: 0,
      cgst: 0,
      sgst: 0,
      igst: 0
    }])
  }

  // Add a saved item as a new line item
  const addSavedItemToForm = (savedItem: SavedItem) => {
    const gstAmount = savedItem.default_quantity * savedItem.unit_price * (savedItem.gst_rate ?? 18) / 100
    setItems([...items, {
      id: crypto.randomUUID(),
      description: savedItem.description,
      details: savedItem.item_details || '',
      hsn_sac_code: savedItem.hsn_sac_code || '',
      hsn_sac_type: savedItem.hsn_sac_type || '',
      quantity: savedItem.default_quantity,
      unit_price: savedItem.unit_price,
      gst_rate: savedItem.gst_rate ?? 18,
      amount: savedItem.default_quantity * savedItem.unit_price,
      cgst: formData.supply_type === 'intra-state' ? gstAmount / 2 : 0,
      sgst: formData.supply_type === 'intra-state' ? gstAmount / 2 : 0,
      igst: formData.supply_type === 'inter-state' ? gstAmount : 0,
    }])
  }

  const addInventoryItemToForm = (inventoryItem: InventoryOption) => {
    const gstAmount = inventoryItem.selling_price * 18 / 100
    setItems([...items, {
      id: crypto.randomUUID(),
      description: inventoryItem.name,
      details: inventoryItem.description || '',
      inventory_item_id: inventoryItem.id,
      inventory_name: inventoryItem.name,
      available_stock: inventoryItem.current_stock,
      hsn_sac_code: '',
      hsn_sac_type: '',
      quantity: 1,
      unit_price: inventoryItem.selling_price,
      gst_rate: 18,
      amount: inventoryItem.selling_price,
      cgst: formData.supply_type === 'intra-state' ? gstAmount / 2 : 0,
      sgst: formData.supply_type === 'intra-state' ? gstAmount / 2 : 0,
      igst: formData.supply_type === 'inter-state' ? gstAmount : 0,
    }])
  }

  const saveCurrentItem = (item: InvoiceItem) => {
    setSavedItemToSave(item)
    setShowSaveItemModal(true)
  }

  const handleSaveItem = async () => {
    if (!savedItemToSave || !itemName.trim()) return
    setIsSavingItem(true)
    try {
      await saveItemFromInvoice({
        name: itemName.trim(),
        description: savedItemToSave.description,
        item_details: savedItemToSave.details || undefined,
        unit_price: savedItemToSave.unit_price,
        default_quantity: savedItemToSave.quantity,
        hsn_sac_code: savedItemToSave.hsn_sac_code || undefined,
        gst_rate: savedItemToSave.gst_rate,
      })
      setItemName('')
      setShowSaveItemModal(false)
      setSavedItemToSave(null)
      startTransition(() => router.refresh())
    } catch (err) {
      console.error('Failed to save item:', err)
      alert('Failed to save item. Please try again.')
    } finally {
      setIsSavingItem(false)
    }
  }

  const handleDeleteSavedItem = (id: string) => {
    startTransition(async () => {
      try {
        await deleteSavedItemAction(id)
        router.refresh()
      } catch (err) {
        console.error('Failed to delete saved item:', err)
      }
    })
  }

  // Remove item
  const removeItem = (id: string) => {
    if (items.length > 1) {
      setItems(items.filter(item => item.id !== id))
    }
  }

  // Update item - eagerly calculate amount and GST breakdown
  const updateItem = (id: string, field: keyof InvoiceItem, value: string | number) => {
    setItems(items.map(item => {
      if (item.id !== id) return item
      const updatedItem = { ...item, [field]: value }
      if (field === 'inventory_item_id') {
        const linkedInventory = inventoryItems.find(entry => entry.id === value)
        if (linkedInventory) {
          updatedItem.description = linkedInventory.name
          updatedItem.details = linkedInventory.description || updatedItem.details
          updatedItem.unit_price = linkedInventory.selling_price
          updatedItem.inventory_item_id = linkedInventory.id
          updatedItem.inventory_name = linkedInventory.name
          updatedItem.available_stock = linkedInventory.current_stock
        } else {
          updatedItem.inventory_item_id = undefined
          updatedItem.inventory_name = undefined
          updatedItem.available_stock = undefined
        }
      }
      const amount = updatedItem.quantity * updatedItem.unit_price
      const gstAmount = (amount * updatedItem.gst_rate) / 100
      return {
        ...updatedItem,
        amount,
        cgst: formData.supply_type === 'intra-state' ? gstAmount / 2 : 0,
        sgst: formData.supply_type === 'intra-state' ? gstAmount / 2 : 0,
        igst: formData.supply_type === 'inter-state' ? gstAmount : 0
      }
    }))
  }

  // Submit invoice
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    
    if (!validateStep(1) || !validateStep(2) || !validateStep(3)) {
      alert('Please fix all errors before submitting')
      return
    }

    setIsSubmitting(true)

    try {
      const selectedCust = customers.find(c => c.id === formData.customer_id)
      const selectedOrg = organizations.find(o => o.id === selectedOrganizationId) ||
                          organizations.find(o => o.id === selectedCust?.organization_id)

      let compiledNotes = formData.notes || ''
      if (isEventVertical && (eventName || eventVenue || eventStartDate || eventPax)) {
        const eventLines = [
          eventName ? `🎪 Event: ${eventName}` : '',
          eventVenue ? `📍 Venue: ${eventVenue}` : '',
          (eventStartDate || eventEndDate) ? `📅 Dates: ${eventStartDate}${eventEndDate ? ` to ${eventEndDate}` : ''}` : '',
          eventPax ? `👥 Expected Guests / Pax: ${eventPax}` : ''
        ].filter(Boolean).join('\n')
        compiledNotes = compiledNotes ? `${eventLines}\n\n${compiledNotes}` : eventLines
      }
      if (isEventVertical && selectedMilestonePreset) {
        const scheduleLines = [
          `💳 Payment Milestone Schedule (${selectedMilestonePreset.name}):`,
          ...selectedMilestonePreset.stages.map((stage, idx) => {
            const stageAmt = (Math.round(total * stage.percentage) / 100).toFixed(2)
            return `• Stage ${idx + 1} (${stage.percentage}% - ${stage.label}): ₹${stageAmt}`
          })
        ].join('\n')
        compiledNotes = compiledNotes ? `${compiledNotes}\n\n${scheduleLines}` : scheduleLines
      }

      const invoiceData = {
        customer_id: formData.customer_id,
        organization_id: selectedOrg?.id || selectedCust?.organization_id || undefined,
        organization_name: selectedOrg?.name || selectedCust?.organization_name || undefined,
        invoice_date: formData.invoice_date,
        due_date: formData.due_date || undefined,
        gst_percentage: gstPercentage,
        supply_type: formData.supply_type,
        reverse_charge_applicable: formData.reverse_charge_applicable,
        notes: compiledNotes || undefined,
        discount_type: formData.discount_type,
        discount_value: formData.discount_value || undefined,
        items: items.map(item => ({
          description: item.description,
          details: item.details || undefined,
          inventory_item_id: item.inventory_item_id || undefined,
          quantity: item.quantity,
          unit_price: item.unit_price,
          hsn_sac_code: item.hsn_sac_code || undefined,
          hsn_sac_type: (item.hsn_sac_type as 'HSN' | 'SAC') || undefined,
          gst_rate: item.gst_rate
        })),
        is_recurring: formData.is_recurring,
        recurring_frequency: formData.is_recurring ? formData.recurring_frequency : undefined,
        recurring_start_date: formData.is_recurring ? (formData.recurring_start_date || formData.invoice_date) : undefined,
        recurring_end_date: (formData.is_recurring && !formData.recurring_never_expires && formData.recurring_end_date) ? formData.recurring_end_date : undefined,
        // Payment collection
        mark_as_paid: formData.mark_as_paid,
        payment_amount: formData.mark_as_paid ? formData.payment_amount : undefined,
        payment_method: formData.mark_as_paid ? (formData.payment_method as 'cash' | 'bank_transfer' | 'upi' | 'card' | 'cheque' | undefined) : undefined,
        payment_date: formData.mark_as_paid ? formData.payment_date : undefined,
        payment_notes: formData.mark_as_paid && formData.payment_notes ? formData.payment_notes : undefined,
        show_bank_details_when_paid: formData.show_bank_details_when_paid,
      }

      let result: { success: boolean; invoiceId?: string; error?: string }

      if (documentKind === 'proforma') {
        const proformaRes = await createProformaInvoice({
          customer_id: formData.customer_id,
          invoice_date: formData.invoice_date,
          proforma_valid_until: proformaValidUntil || formData.due_date || undefined,
          gst_percentage: gstPercentage,
          supply_type: formData.supply_type,
          notes: compiledNotes || undefined,
          items: items.map(item => ({
            description: item.description,
            quantity: item.quantity,
            unit_price: item.unit_price,
            hsn_sac_code: item.hsn_sac_code || undefined,
            hsn_sac_type: (item.hsn_sac_type as 'HSN' | 'SAC') || undefined,
            gst_rate: item.gst_rate,
          })),
        })
        result = {
          success: proformaRes.success,
          invoiceId: proformaRes.invoice_id,
          error: proformaRes.error,
        }
      } else {
        result = await createInvoice(invoiceData)
      }

      if (result.success && result.invoiceId) {
        if (initialLeadId) {
          linkLeadToInvoice(initialLeadId, result.invoiceId).catch(console.error)
        }
        setCreatedInvoiceId(result.invoiceId)
        setShowSuccessModal(true)
      } else {
        alert(result.error || 'Failed to create invoice')
      }
    } catch (error) {
      console.error('Error creating invoice:', error)
      alert('An unexpected error occurred')
    } finally {
      setIsSubmitting(false)
    }
  }

  // Step navigation
  const nextStep = () => {
    if (validateStep(currentStep)) {
      setCurrentStep(currentStep + 1)
      // Smooth scroll to top of form
      window.scrollTo({ top: 0, behavior: 'smooth' })
    } else {
      // Show first error
      const firstError = Object.keys(errors)[0]
      if (firstError) {
        const errorElement = document.getElementById(firstError)
        if (errorElement) {
          errorElement.scrollIntoView({ behavior: 'smooth', block: 'center' })
        }
      }
    }
  }

  const prevStep = () => {
    setCurrentStep(currentStep - 1)
    // Smooth scroll to top of form
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  // Add customer handler
  const handleAddCustomer = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const formElement = e.currentTarget  // save ref before async (React nullifies currentTarget after dispatch)
    const form = new FormData(formElement)

    const targetOrgId = modalOrgMode === 'existing' ? (modalSelectedOrgId || undefined) : undefined
    const targetOrgName = modalOrgMode === 'new'
      ? (modalNewOrgName.trim() || undefined)
      : (modalOrgMode === 'existing' && modalSelectedOrgId
          ? organizations.find(o => o.id === modalSelectedOrgId)?.name
          : undefined)
    
    try {
      const response = await fetch('/api/customers/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: form.get('name'),
          email: form.get('email'),
          phone: form.get('phone'),
          address: form.get('address'),
          gstin: form.get('gstin'),
          organization_id: targetOrgId,
          organization_name: targetOrgName,
          designation: form.get('designation'),
        })
      })

      const data = await response.json()
      
      if (response.ok && data.customer) {
        setCustomers(prev => [...prev, data.customer])
        setFormData(prev => ({ ...prev, customer_id: data.customer.id }))
        
        if (data.organization) {
          setOrganizations(prev => {
            if (prev.some(o => o.id === data.organization.id)) return prev
            return [{ id: data.organization.id, name: data.organization.name, created_at: new Date().toISOString() } as Organization, ...prev]
          })
          setSelectedOrganizationId(data.organization.id)
        } else if (targetOrgId) {
          setSelectedOrganizationId(targetOrgId)
        }

        setShowAddCustomerModal(false)
        setModalNewOrgName('')
        formElement.reset()
      } else {
        alert(data.error || 'Failed to create customer')
      }
    } catch (error) {
      console.error('Error:', error)
      alert('Failed to create customer')
    }
  }

  // Quick Add Organization handler
  const handleQuickCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!quickOrgName.trim()) {
      alert('Please enter an organization name')
      return
    }
    setIsCreatingOrg(true)
    try {
      const res = await createOrganizationAction({
        name: quickOrgName.trim(),
        gstin: quickOrgGstin.trim() || undefined,
        city: quickOrgCity.trim() || undefined
      })
      if (res.success && res.organization) {
        setOrganizations(prev => [res.organization!, ...prev])
        setSelectedOrganizationId(res.organization.id)
        setShowQuickOrgModal(false)
        setQuickOrgName('')
        setQuickOrgGstin('')
        setQuickOrgCity('')
      } else {
        alert(res.error || 'Failed to create organization')
      }
    } catch (err) {
      console.error('Failed to create organization:', err)
      alert('Error creating organization')
    } finally {
      setIsCreatingOrg(false)
    }
  }

  // Download PDF handler - Direct download with robust print fallback
  const handleDownloadPDF = async () => {
    if (!createdInvoiceId) return
    
    setIsDownloading(true)
    let iframe: HTMLIFrameElement | null = null
    try {
      // Fetch the invoice HTML
      const response = await fetch(`/api/invoices/${createdInvoiceId}/pdf?mode=html`)
      
      if (!response.ok) {
        throw new Error('Failed to fetch invoice preview')
      }
      
      const html = await response.text()
      
      // Extract invoice number from HTML if possible
      const invoiceNumberMatch = html.match(/Invoice[:\s#]*([A-Z0-9-]+)/i)
      const invoiceNumber = invoiceNumberMatch ? invoiceNumberMatch[1] : createdInvoiceId
      
      // Create an isolated iframe to render the HTML without global CSS
      // Positioned with slight opacity in viewport so html2canvas renders layout accurately
      iframe = document.createElement('iframe')
      iframe.style.position = 'fixed'
      iframe.style.top = '0'
      iframe.style.left = '0'
      iframe.style.width = '800px'
      iframe.style.height = '1200px'
      iframe.style.opacity = '0.01'
      iframe.style.pointerEvents = 'none'
      iframe.style.zIndex = '-9999'
      iframe.style.border = 'none'
      document.body.appendChild(iframe)
      
      const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document
      if (!iframeDoc) {
        throw new Error('Failed to access iframe document')
      }
      
      iframeDoc.open()
      iframeDoc.write(html.includes('<!DOCTYPE') ? html : `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="UTF-8">
          <style>
            * { margin: 0; padding: 0; box-sizing: border-box; }
            body { background: white; padding: 40px; }
          </style>
        </head>
        <body>${html}</body>
        </html>
      `)
      iframeDoc.close()
      
      const container = iframeDoc.body
      
      // Wait for images to load with max 2s timeout
      const images = container.getElementsByTagName('img')
      await Promise.race([
        Promise.all(
          Array.from(images).map(img => {
            if (img.complete) return Promise.resolve()
            return new Promise(resolve => {
              img.onload = resolve
              img.onerror = resolve
            })
          })
        ),
        new Promise(resolve => setTimeout(resolve, 2000))
      ])
      
      // Dynamically load client-only PDF generation libraries
      const [{ default: html2canvas }, { default: jsPDF }] = await Promise.all([
        import('html2canvas'),
        import('jspdf')
      ])

      // Convert to canvas
      const canvas = await html2canvas(container, {
        scale: 2,
        useCORS: true,
        allowTaint: true,
        logging: false,
        backgroundColor: '#ffffff',
        windowWidth: 800,
      })
      
      // Calculate dimensions for A4
      const pdf = new jsPDF('p', 'mm', 'a4')
      const pdfWidth = pdf.internal.pageSize.getWidth()
      const pdfHeight = pdf.internal.pageSize.getHeight()
      
      // Calculate with margins
      const maxWidth = pdfWidth - 20
      const maxHeight = pdfHeight - 20
      
      const imgWidth = maxWidth
      const imgHeight = (canvas.height * imgWidth) / (canvas.width || 1)
      
      if (imgHeight <= maxHeight) {
        const topMargin = (pdfHeight - imgHeight) / 2
        pdf.addImage(
          canvas.toDataURL('image/png'),
          'PNG',
          10,
          topMargin,
          imgWidth,
          imgHeight
        )
      } else {
        let heightLeft = imgHeight
        let position = 10
        
        pdf.addImage(
          canvas.toDataURL('image/png'),
          'PNG',
          10,
          position,
          imgWidth,
          imgHeight
        )
        
        heightLeft -= pdfHeight
        
        while (heightLeft > 0) {
          position = heightLeft - imgHeight + 10
          pdf.addPage()
          pdf.addImage(
            canvas.toDataURL('image/png'),
            'PNG',
            10,
            position,
            imgWidth,
            imgHeight
          )
          heightLeft -= pdfHeight
        }
      }
      
      // Download the PDF
      pdf.save(`Invoice-${invoiceNumber}.pdf`)
    } catch (error) {
      console.warn('Client-side jsPDF failed, falling back to native print/PDF viewer:', error)
      // Seamless fallback: open browser print/PDF view
      window.open(`/api/invoices/${createdInvoiceId}/pdf?mode=download`, '_blank')
    } finally {
      if (iframe && iframe.parentNode) {
        iframe.parentNode.removeChild(iframe)
      }
      setIsDownloading(false)
    }
  }

  // Send invoice email to customer
  const handleSendEmail = async () => {
    if (!createdInvoiceId) return
    setIsSendingEmail(true)
    try {
      const res = await fetch(`/api/invoices/${createdInvoiceId}/send-email`, { method: 'POST' })
      const data = await res.json()
      if (res.ok) {
        alert('Invoice emailed to customer successfully!')
      } else {
        alert(data.error || 'Failed to send email')
      }
    } catch {
      alert('Failed to send email. Please try again.')
    } finally {
      setIsSendingEmail(false)
    }
  }

  // Navigate to invoices list
  const handleViewInvoices = () => {
    setShowSuccessModal(false)
    router.push('/invoices')
  }

  return (
    <div className="container max-w-7xl mx-auto px-4 py-8">
      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <Button
          variant="ghost"
          onClick={() => router.back()}
          className="gap-2"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Invoices
        </Button>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 px-3 py-1 bg-green-50 text-green-700 rounded-full text-sm">
            <Shield className="w-3 h-3" />
            Secure
          </div>
          <div className="flex items-center gap-1 px-3 py-1 bg-blue-50 text-blue-700 rounded-full text-sm">
            <Clock className="w-3 h-3" />
            Auto-save
          </div>
        </div>
      </div>

      {/* Progress Steps */}
      <div className="mb-8">
        <div className="flex items-center justify-center gap-4">
          {[
            { num: 1, label: 'Customer Details', icon: User },
            { num: 2, label: 'Add Items', icon: Receipt },
            { num: 3, label: 'Review & Send', icon: Send }
          ].map((step, index) => (
            <div key={step.num} className="flex items-center gap-4">
              <div className="flex flex-col items-center gap-2">
                <div className={`
                  w-12 h-12 rounded-full flex items-center justify-center transition-all duration-300
                  ${currentStep === step.num 
                    ? 'bg-blue-600 text-white scale-110 shadow-lg' 
                    : currentStep > step.num
                    ? 'bg-green-600 text-white'
                    : 'bg-gray-200 text-gray-500'
                  }
                `}>
                  {currentStep > step.num ? (
                    <CheckCircle2 className="w-6 h-6" />
                  ) : (
                    <step.icon className="w-6 h-6" />
                  )}
                </div>
                <span className={`text-sm font-medium ${
                  currentStep === step.num ? 'text-blue-600' : 'text-gray-600'
                }`}>
                  {step.label}
                </span>
              </div>
              {index < 2 && (
                <div className={`w-24 h-0.5 ${
                  currentStep > step.num ? 'bg-green-600' : 'bg-gray-200'
                }`} />
              )}
            </div>
          ))}
        </div>
      </div>

      <form onSubmit={handleSubmit}>
        <div className="grid lg:grid-cols-3 gap-8">
          {/* Main Form */}
          <div className="lg:col-span-2 space-y-6">
            
            {/* Step 1: Customer Details */}
            {currentStep === 1 && (
              <Card className="shadow-lg border-0 bg-white dark:bg-white">
                <CardHeader className="border-b bg-linear-to-r from-blue-50 to-purple-50">
                  <CardTitle className="flex items-center gap-2 text-gray-900">
                    <User className="w-5 h-5 text-blue-600" />
                    Customer & Invoice Details
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-6 space-y-6">
                  
                  {/* B2B Organization & Customer Section */}
                  <div className="bg-slate-50 border border-slate-200/90 rounded-xl p-4 space-y-4">
                    {/* Organization Row */}
                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-sm font-semibold text-gray-900 flex items-center gap-1.5">
                          <Building2 className="w-4 h-4 text-blue-600" />
                          <span>Organization / Company</span>
                          <span className="text-[10px] font-semibold text-blue-700 bg-blue-100 px-1.5 py-0.5 rounded">B2B</span>
                          <span className="text-xs text-gray-500 font-normal">(Optional)</span>
                        </label>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => setShowQuickOrgModal(true)}
                          className="h-7 text-xs text-blue-600 hover:text-blue-700 hover:bg-blue-100/50 gap-1 px-2"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          New Company
                        </Button>
                      </div>
                      <div className="flex gap-2">
                        <select
                          value={selectedOrganizationId}
                          onChange={(e) => {
                            const newOrgId = e.target.value
                            setSelectedOrganizationId(newOrgId)
                            setShowOrgFilterAll(false)
                            if (newOrgId) {
                              const matchingCusts = customers.filter(c => c.organization_id === newOrgId)
                              if (matchingCusts.length > 0 && !matchingCusts.some(c => c.id === formData.customer_id)) {
                                const primary = matchingCusts.find(c => c.is_primary_contact) || matchingCusts[0]
                                setFormData(prev => ({ ...prev, customer_id: primary.id }))
                              }
                            }
                          }}
                          className="flex-1 px-3 py-2.5 border border-gray-300 rounded-md text-gray-900 bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all text-sm"
                        >
                          <option value="">No Organization (Individual / B2C Customer)</option>
                          {organizations.map(org => (
                            <option key={org.id} value={org.id}>
                              {org.name} {org.city ? `(${org.city})` : ''} {org.gstin ? `• GST: ${org.gstin}` : ''}
                            </option>
                          ))}
                        </select>
                        {selectedOrganizationId && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setSelectedOrganizationId('')
                              setShowOrgFilterAll(true)
                            }}
                            className="text-xs text-gray-600 hover:text-red-600"
                            title="Clear organization filter"
                          >
                            <X className="w-3.5 h-3.5" />
                          </Button>
                        )}
                      </div>

                      {/* Selected Org Info Badge */}
                      {(() => {
                        const org = organizations.find(o => o.id === selectedOrganizationId)
                        if (!org) return null
                        const linkedContacts = customers.filter(c => c.organization_id === org.id)
                        return (
                          <div className="mt-2 text-xs bg-white border border-blue-200 rounded-lg p-2.5 flex flex-wrap items-center justify-between gap-2 shadow-xs">
                            <div className="space-y-0.5">
                              <div className="font-semibold text-blue-950 flex items-center gap-1.5">
                                <Building2 className="w-3.5 h-3.5 text-blue-600" />
                                {org.name}
                                {org.legal_name && <span className="text-gray-500 font-normal">({org.legal_name})</span>}
                              </div>
                              <div className="text-gray-600 flex flex-wrap gap-x-3 gap-y-0.5">
                                {org.gstin && <span>GSTIN: <strong className="text-gray-900">{org.gstin}</strong></span>}
                                {org.city && <span>Location: {org.city}{org.state ? `, ${org.state}` : ''}</span>}
                                {org.email && <span>Email: {org.email}</span>}
                              </div>
                            </div>
                            <div className="text-[11px] text-blue-700 bg-blue-50 px-2 py-1 rounded border border-blue-200 font-medium">
                              {linkedContacts.length} contact person(s) linked
                            </div>
                          </div>
                        )
                      })()}
                    </div>

                    {/* Customer / Contact Person Selection */}
                    <div className="pt-3 border-t border-slate-200/80 space-y-2">
                      <div className="flex items-center justify-between">
                        <label className="text-sm font-semibold text-gray-900 flex items-center gap-1.5">
                          <User className="w-4 h-4 text-blue-600" />
                          <span>
                            {selectedOrganizationId
                              ? `Contact Person at ${organizations.find(o => o.id === selectedOrganizationId)?.name || 'Organization'}`
                              : 'Customer / Contact Person'}
                          </span>
                          <span className="text-red-500">*</span>
                        </label>
                        <div className="flex items-center gap-2">
                          {selectedOrganizationId && (
                            <button
                              type="button"
                              onClick={() => setShowOrgFilterAll(!showOrgFilterAll)}
                              className="text-xs text-blue-600 hover:underline"
                            >
                              {showOrgFilterAll ? 'Filter to org contacts' : 'Show all customers'}
                            </button>
                          )}
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              if (selectedOrganizationId) {
                                setModalOrgMode('existing')
                                setModalSelectedOrgId(selectedOrganizationId)
                              }
                              setShowAddCustomerModal(true)
                            }}
                            className="gap-1 text-xs h-7"
                          >
                            <UserPlus className="w-3 h-3" />
                            {selectedOrganizationId ? 'Add Contact Person' : 'Add New Customer'}
                          </Button>
                        </div>
                      </div>

                      {(() => {
                        const orgContacts = selectedOrganizationId
                          ? customers.filter(c => c.organization_id === selectedOrganizationId)
                          : customers
                        const displayList = (selectedOrganizationId && !showOrgFilterAll) ? orgContacts : customers

                        return (
                          <>
                            <select 
                              value={formData.customer_id} 
                              onChange={(e) => {
                                const custId = e.target.value
                                setFormData({...formData, customer_id: custId})
                                const cust = customers.find(c => c.id === custId)
                                if (cust?.organization_id && !selectedOrganizationId) {
                                  setSelectedOrganizationId(cust.organization_id)
                                }
                              }}
                              className={`w-full px-3 py-2.5 border rounded-md text-gray-900 bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all text-sm ${errors.customer_id ? 'border-red-500' : 'border-gray-300'}`}
                            >
                              <option value="" className="text-gray-400">
                                {selectedOrganizationId && !showOrgFilterAll
                                  ? (displayList.length === 0 ? 'No contacts found for this company - click Add Contact Person' : 'Select contact person')
                                  : 'Select a customer'}
                              </option>
                              {displayList.map(customer => (
                                <option key={customer.id} value={customer.id}>
                                  {customer.name} {customer.designation ? `(${customer.designation})` : ''} {customer.organization_name ? `• ${customer.organization_name}` : ''} {customer.phone ? `• ${customer.phone}` : ''}
                                </option>
                              ))}
                            </select>

                            {errors.customer_id && (
                              <p className="text-sm text-red-500 flex items-center gap-1">
                                <AlertCircle className="w-3 h-3" />
                                {errors.customer_id}
                              </p>
                            )}

                            {/* Selected Customer Details Card */}
                            {(() => {
                              const cust = customers.find(c => c.id === formData.customer_id)
                              if (!cust) return null
                              return (
                                <div className="p-3 bg-white border border-gray-200 rounded-lg text-xs space-y-1 shadow-2xs">
                                  <div className="flex items-center justify-between">
                                    <span className="font-semibold text-gray-900 flex items-center gap-1.5">
                                      {cust.name}
                                      {cust.designation && <span className="font-normal text-blue-700 bg-blue-50 px-1.5 py-0.5 rounded text-[11px] border border-blue-200">{cust.designation}</span>}
                                    </span>
                                    <span className="text-green-600 font-medium flex items-center gap-1">
                                      <CheckCircle2 className="w-3 h-3" /> Customer selected
                                    </span>
                                  </div>
                                  <div className="text-gray-600 flex flex-wrap gap-x-4 gap-y-0.5">
                                    {cust.email && <span>Email: {cust.email}</span>}
                                    {cust.phone && <span>Phone: {cust.phone}</span>}
                                    {cust.gstin && <span>GSTIN: <strong className="text-gray-900">{cust.gstin}</strong></span>}
                                  </div>
                                  {cust.address && <div className="text-gray-500">Address: {cust.address}</div>}
                                </div>
                              )
                            })()}
                          </>
                        )
                      })()}
                    </div>
                  </div>

                  {/* Document Type: Tax Invoice vs Quote / Proforma */}
                  <div className="grid grid-cols-2 gap-3 p-1.5 bg-slate-100 rounded-xl border border-slate-200/80">
                    <button
                      type="button"
                      onClick={() => setDocumentKind('standard')}
                      className={`py-2 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        documentKind === 'standard'
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      GST Tax Invoice
                    </button>
                    <button
                      type="button"
                      onClick={() => setDocumentKind('proforma')}
                      className={`py-2 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        documentKind === 'proforma'
                          ? 'bg-indigo-600 text-white shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      Quote / Proforma Invoice
                    </button>
                  </div>

                  {/* Dates */}
                  <div className="grid md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <label className="text-sm font-semibold text-gray-900">
                        {documentKind === 'proforma' ? 'Quote Date' : 'Invoice Date'} <span className="text-red-500">*</span>
                      </label>
                      <Input
                        type="date"
                        value={formData.invoice_date}
                        onChange={(e) => setFormData({...formData, invoice_date: e.target.value})}
                        className={errors.invoice_date ? 'border-red-500' : ''}
                      />
                      {errors.invoice_date && (
                        <p className="text-sm text-red-500 flex items-center gap-1">
                          <AlertCircle className="w-3 h-3" />
                          {errors.invoice_date}
                        </p>
                      )}
                    </div>

                    <div className="space-y-2">
                      <label className="text-sm font-semibold text-gray-900">
                        {documentKind === 'proforma' ? 'Valid Until (Quote Expiry)' : 'Due Date'}
                      </label>
                      <Input
                        type="date"
                        value={documentKind === 'proforma' ? proformaValidUntil : formData.due_date}
                        onChange={(e) =>
                          documentKind === 'proforma'
                            ? setProformaValidUntil(e.target.value)
                            : setFormData({...formData, due_date: e.target.value})
                        }
                        min={formData.invoice_date}
                      />
                      <p className="text-xs text-gray-500 flex items-center gap-1">
                        {documentKind === 'proforma'
                          ? 'Quote validity deadline before conversion to Tax Invoice'
                          : 'Payment deadline for this invoice'}
                      </p>
                    </div>
                  </div>

                  {/* Event Management & MICE Details (Only for event_management vertical) */}
                  {isEventVertical && (
                    <div className="bg-rose-50/50 border border-rose-200/80 rounded-2xl p-4 sm:p-5 space-y-4">
                      <div className="flex items-center justify-between border-b border-rose-100 pb-2.5">
                        <div className="flex items-center gap-2">
                          <div className="w-8 h-8 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center font-bold">
                            🎪
                          </div>
                          <div>
                            <h4 className="text-sm font-bold text-gray-900 flex items-center gap-1.5">
                              Event & Venue Details
                              <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-rose-600 text-white tracking-wider">
                                Event Management
                              </span>
                            </h4>
                            <p className="text-xs text-gray-500">
                              Specify event coordinates, location, dates, and expected guest attendance.
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="grid sm:grid-cols-2 gap-4">
                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-gray-800 uppercase tracking-wider flex items-center gap-1">
                            <PartyPopper className="w-3.5 h-3.5 text-rose-600" />
                            Event / Project Name
                          </label>
                          <Input
                            placeholder="e.g. Annual Corporate MICE Gala 2026"
                            value={eventName}
                            onChange={(e) => setEventName(e.target.value)}
                            className="bg-white border-rose-200 focus:border-rose-500"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-gray-800 uppercase tracking-wider flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-rose-600" />
                            Venue & City
                          </label>
                          <Input
                            placeholder="e.g. Grand Ballroom, Taj Palace, New Delhi"
                            value={eventVenue}
                            onChange={(e) => setEventVenue(e.target.value)}
                            className="bg-white border-rose-200 focus:border-rose-500"
                          />
                        </div>
                      </div>

                      <div className="grid sm:grid-cols-3 gap-4">
                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-gray-800 uppercase tracking-wider flex items-center gap-1">
                            <CalendarDays className="w-3.5 h-3.5 text-rose-600" />
                            Event Start Date
                          </label>
                          <Input
                            type="date"
                            value={eventStartDate}
                            onChange={(e) => setEventStartDate(e.target.value)}
                            className="bg-white border-rose-200 focus:border-rose-500"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-gray-800 uppercase tracking-wider flex items-center gap-1">
                            <CalendarDays className="w-3.5 h-3.5 text-rose-600" />
                            Event End Date
                          </label>
                          <Input
                            type="date"
                            value={eventEndDate}
                            onChange={(e) => setEventEndDate(e.target.value)}
                            min={eventStartDate || undefined}
                            className="bg-white border-rose-200 focus:border-rose-500"
                          />
                        </div>

                        <div className="space-y-1.5">
                          <label className="text-xs font-bold text-gray-800 uppercase tracking-wider flex items-center gap-1">
                            <Users2 className="w-3.5 h-3.5 text-rose-600" />
                            Expected Pax (Guests)
                          </label>
                          <Input
                            type="number"
                            placeholder="e.g. 350"
                            value={eventPax}
                            onChange={(e) => setEventPax(e.target.value)}
                            className="bg-white border-rose-200 focus:border-rose-500"
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Supply Type */}
                  <div className="space-y-2">
                    <label className="text-sm font-semibold text-gray-900">Supply Type</label>
                    <p className="text-xs text-gray-500 mb-2">Select based on customer location</p>
                    <div className="grid grid-cols-2 gap-4">
                      <Button
                        type="button"
                        variant={formData.supply_type === 'intra-state' ? 'default' : 'outline'}
                        onClick={() => setFormData({...formData, supply_type: 'intra-state'})}
                        className="justify-start h-auto py-3"
                      >
                        <div className="text-left">
                          <div className="font-semibold">Intra-State</div>
                          <div className="text-xs opacity-75">CGST + SGST</div>
                        </div>
                      </Button>
                      <Button
                        type="button"
                        variant={formData.supply_type === 'inter-state' ? 'default' : 'outline'}
                        onClick={() => setFormData({...formData, supply_type: 'inter-state'})}
                        className="justify-start h-auto py-3"
                      >
                        <div className="text-left">
                          <div className="font-semibold">Inter-State</div>
                          <div className="text-xs opacity-75">IGST</div>
                        </div>
                      </Button>
                    </div>
                  </div>

                  {/* Advanced Options */}
                  <div>
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => setShowAdvanced(!showAdvanced)}
                      className="w-full justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <Sparkles className="w-4 h-4" />
                        Advanced Options
                      </span>
                      {showAdvanced ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </Button>

                    {showAdvanced && (
                      <div className="mt-4 space-y-4 p-4 bg-gray-50 rounded-lg">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={formData.reverse_charge_applicable}
                            onChange={(e) => setFormData({...formData, reverse_charge_applicable: e.target.checked})}
                            className="w-4 h-4"
                          />
                          <span className="text-sm text-gray-900 font-medium">Reverse Charge Applicable</span>
                        </label>

                        {/* Recurring Invoicing Schedule Drawer */}
                        <div className="border-t border-gray-200 pt-3">
                          <label className="flex items-center justify-between cursor-pointer">
                            <div className="flex items-center gap-2">
                              <input
                                type="checkbox"
                                checked={formData.is_recurring}
                                onChange={(e) => setFormData({...formData, is_recurring: e.target.checked})}
                                className="w-4 h-4 text-blue-600 rounded"
                              />
                              <span className="text-sm text-gray-900 font-semibold flex items-center gap-1.5">
                                <Repeat className="w-4 h-4 text-blue-600" />
                                Make this a Recurring Invoice (Auto-generate schedule)
                              </span>
                            </div>
                            <span className={`text-xs px-2 py-0.5 rounded-full font-bold ${formData.is_recurring ? 'bg-blue-100 text-blue-700' : 'bg-gray-200 text-gray-600'}`}>
                              {formData.is_recurring ? 'Active' : 'Off'}
                            </span>
                          </label>

                          {formData.is_recurring && (
                            <div className="mt-3 p-4 bg-blue-50/70 border border-blue-200 rounded-xl space-y-3.5">
                              <div>
                                <label className="block text-xs font-bold text-gray-700 mb-1.5">
                                  Billing Cadence / Frequency
                                </label>
                                <div className="grid grid-cols-2 gap-2">
                                  <button
                                    type="button"
                                    onClick={() => setFormData({...formData, recurring_frequency: 'monthly'})}
                                    className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 border transition-all ${
                                      formData.recurring_frequency === 'monthly'
                                        ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                                        : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                                    }`}
                                  >
                                    <Clock className="w-3.5 h-3.5" />
                                    <span>Monthly (Every Month)</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setFormData({...formData, recurring_frequency: 'yearly'})}
                                    className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 border transition-all ${
                                      formData.recurring_frequency === 'yearly'
                                        ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                                        : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-50'
                                    }`}
                                  >
                                    <Sparkles className="w-3.5 h-3.5" />
                                    <span>Yearly (Annual Renewal)</span>
                                  </button>
                                </div>
                              </div>

                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                <div>
                                  <label className="block text-xs font-bold text-gray-700 mb-1">
                                    Start Date (First Cycle)
                                  </label>
                                  <Input
                                    type="date"
                                    value={formData.recurring_start_date}
                                    onChange={(e) => setFormData({...formData, recurring_start_date: e.target.value})}
                                    className="bg-white text-xs h-9"
                                  />
                                </div>
                                <div>
                                  <div className="flex items-center justify-between mb-1">
                                    <label className="text-xs font-bold text-gray-700">
                                      End Date (Optional)
                                    </label>
                                    <label className="text-[11px] text-gray-500 flex items-center gap-1 cursor-pointer">
                                      <input
                                        type="checkbox"
                                        checked={formData.recurring_never_expires}
                                        onChange={(e) => setFormData({
                                          ...formData, 
                                          recurring_never_expires: e.target.checked,
                                          recurring_end_date: e.target.checked ? '' : formData.recurring_end_date
                                        })}
                                        className="w-3 h-3 text-blue-600 rounded"
                                      />
                                      <span>Never ends</span>
                                    </label>
                                  </div>
                                  <Input
                                    type="date"
                                    disabled={formData.recurring_never_expires}
                                    value={formData.recurring_end_date}
                                    onChange={(e) => setFormData({...formData, recurring_end_date: e.target.value})}
                                    placeholder={formData.recurring_never_expires ? 'Continuous' : ''}
                                    className={`bg-white text-xs h-9 ${formData.recurring_never_expires ? 'opacity-50 cursor-not-allowed bg-gray-100' : ''}`}
                                  />
                                </div>
                              </div>

                              <div className="pt-1 text-[11px] text-blue-700 flex items-center gap-1.5">
                                <CheckCircle className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                                <span>
                                  A recurring schedule template will be created. Next invoice will auto-generate on{' '}
                                  <strong>
                                    {(() => {
                                      const baseDate = formData.recurring_start_date || formData.invoice_date || new Date().toISOString().split('T')[0]
                                      const d = new Date(baseDate)
                                      if (formData.recurring_frequency === 'yearly') {
                                        d.setFullYear(d.getFullYear() + 1)
                                      } else {
                                        d.setMonth(d.getMonth() + 1)
                                      }
                                      return isNaN(d.getTime()) ? 'next cycle' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
                                    })()}
                                  </strong>.
                                </span>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                </CardContent>
              </Card>
            )}

            {/* Step 2: Items */}
            {currentStep === 2 && (
              <Card className="shadow-lg border-0 bg-white dark:bg-white">
                <CardHeader className="border-b bg-linear-to-r from-blue-50 to-purple-50">
                  <div className="flex items-center justify-between">
                    <CardTitle className="flex items-center gap-2 text-gray-900">
                      <Receipt className="w-5 h-5 text-blue-600" />
                      Invoice Items
                    </CardTitle>
                    <Button type="button" onClick={addItem} size="sm" className="gap-2">
                      <Plus className="w-4 h-4" />
                      Add Item
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="p-6 space-y-4">
                  
                  {/* Saved items chips */}
                  {savedItems.length > 0 && (
                    <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
                      <p className="text-xs font-semibold text-blue-700 mb-2">📦 Saved Items — click to add</p>
                      <div className="flex flex-wrap gap-2">
                        {savedItems.map((savedItem) => (
                          <div key={savedItem.id} className="flex items-center gap-1.5 bg-white px-2.5 py-1 rounded-full border border-blue-200 text-xs">
                            <button
                              type="button"
                              onClick={() => addSavedItemToForm(savedItem)}
                              className="text-blue-600 hover:text-blue-800 font-medium"
                            >
                              + {savedItem.name}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteSavedItem(savedItem.id)}
                              className="text-red-400 hover:text-red-600"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {inventoryItems.length > 0 && (
                    <div className="bg-blue-50 border border-blue-200 rounded-lg p-3">
                      <p className="text-xs font-semibold text-blue-700 mb-2">Inventory items</p>
                      <div className="flex flex-wrap gap-2">
                        {inventoryItems.slice(0, 12).map((inventoryItem) => (
                          <button
                            key={inventoryItem.id}
                            type="button"
                            onClick={() => addInventoryItemToForm(inventoryItem)}
                            className="rounded-full border border-blue-200 bg-white px-2.5 py-1 text-xs font-medium text-blue-700 hover:bg-blue-100"
                          >
                            + {inventoryItem.name} ({inventoryItem.current_stock})
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {items.map((item, index) => (
                    <Card key={item.id} className="border-2 border-gray-200 hover:border-blue-200 transition-colors bg-white dark:bg-white dark:border-gray-200">
                      <CardContent className="p-4 space-y-4">
                        
                        <div className="flex items-start justify-between">
                          <div className="px-2 py-1 bg-blue-100 text-blue-700 rounded text-xs font-medium">
                            Item {index + 1}
                          </div>
                          {items.length > 1 && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => removeItem(item.id)}
                              className="text-red-500 hover:text-red-700"
                            >
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          )}
                        </div>

                        <div className="grid md:grid-cols-2 gap-4">
                          <div className="md:col-span-2 space-y-2">
                            <label className="text-sm font-semibold text-gray-900">Linked Inventory</label>
                            <select
                              value={item.inventory_item_id || ''}
                              onChange={(e) => updateItem(item.id, 'inventory_item_id', e.target.value)}
                              className="w-full px-3 py-2 border border-gray-300 rounded-md text-gray-900 bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                            >
                              <option value="">No linked inventory item</option>
                              {inventoryItems.map((inventoryItem) => (
                                <option key={inventoryItem.id} value={inventoryItem.id}>
                                  {inventoryItem.name} ({inventoryItem.current_stock} {inventoryItem.unit})
                                </option>
                              ))}
                            </select>
                            {item.inventory_item_id && item.available_stock !== undefined && (
                              <p className="text-xs text-emerald-700">Available stock: {item.available_stock}</p>
                            )}
                          </div>

                          <div className="md:col-span-2 space-y-2">
                            <label className="text-sm font-semibold text-gray-900">Description *</label>
                            <Input
                              placeholder="e.g., Web Development Services"
                              value={item.description}
                              onChange={(e) => updateItem(item.id, 'description', e.target.value)}
                              className={errors[`item-${index}-desc`] ? 'border-red-500' : ''}
                            />
                            {errors[`item-${index}-desc`] && (
                              <p className="text-sm text-red-500 flex items-center gap-1">
                                <AlertCircle className="w-3 h-3" />
                                {errors[`item-${index}-desc`]}
                              </p>
                            )}
                          </div>

                          <div className="md:col-span-2 space-y-2">
                            <label className="text-sm font-semibold text-gray-900">
                              Item Details <span className="text-gray-400 font-normal">(optional)</span>
                            </label>
                            <textarea
                              placeholder="Add points or explanation about this item/service&#10;• e.g., includes support for 3 months&#10;• e.g., GST exempt under section 12(b)"
                              value={item.details}
                              onChange={(e) => updateItem(item.id, 'details', e.target.value)}
                              rows={3}
                              className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm text-gray-900 bg-white placeholder:text-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 resize-y"
                            />
                          </div>

                          <div className="space-y-2">
                            <label className="text-sm font-semibold text-gray-900">HSN/SAC Code</label>
                            <div className="flex gap-2">
                              <select
                                value={item.hsn_sac_type}
                                onChange={(e) => updateItem(item.id, 'hsn_sac_type', e.target.value)}
                                className="px-2 py-2 border border-gray-300 rounded-md text-sm text-gray-900 bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500 w-20 shrink-0"
                              >
                                <option value="">Type</option>
                                <option value="HSN">HSN</option>
                                <option value="SAC">SAC</option>
                              </select>
                              <Input
                                placeholder="998314"
                                value={item.hsn_sac_code}
                                onChange={(e) => updateItem(item.id, 'hsn_sac_code', e.target.value)}
                              />
                            </div>
                          </div>

                          <div className="space-y-2">
                            <label className="text-sm font-semibold text-gray-900">Quantity *</label>
                            <Input
                              type="number"
                              min="0"
                              step="0.01"
                              value={item.quantity}
                              onChange={(e) => updateItem(item.id, 'quantity', parseFloat(e.target.value) || 0)}
                              className={errors[`item-${index}-qty`] ? 'border-red-500' : ''}
                            />
                            {errors[`item-${index}-qty`] && (
                              <p className="text-sm text-red-500 flex items-center gap-1">
                                <AlertCircle className="w-3 h-3" />
                                {errors[`item-${index}-qty`]}
                              </p>
                            )}
                          </div>

                          <div className="space-y-2">
                            <label className="text-sm font-semibold text-gray-900">Rate *</label>
                            <Input
                              type="number"
                              min="0"
                              step="0.01"
                              placeholder="₹0.00"
                              value={item.unit_price}
                              onChange={(e) => updateItem(item.id, 'unit_price', parseFloat(e.target.value) || 0)}
                              className={errors[`item-${index}-price`] ? 'border-red-500' : ''}
                            />
                            {errors[`item-${index}-price`] && (
                              <p className="text-sm text-red-500 flex items-center gap-1">
                                <AlertCircle className="w-3 h-3" />
                                {errors[`item-${index}-price`]}
                              </p>
                            )}
                          </div>

                          <div className="space-y-2">
                            <label className="text-sm font-semibold text-gray-900">GST Rate (%)</label>
                            <select
                              value={item.gst_rate}
                              onChange={(e) => updateItem(item.id, 'gst_rate', parseFloat(e.target.value))}
                              className="w-full px-3 py-2 border border-gray-300 rounded-md text-gray-900 bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                            >
                              <option value="0">0%</option>
                              <option value="5">5%</option>
                              <option value="12">12%</option>
                              <option value="18">18%</option>
                              <option value="28">28%</option>
                            </select>
                          </div>

                          <div className="space-y-2">
                            <label className="text-sm font-semibold text-gray-900">Amount</label>
                            <Input
                              value={`₹${item.amount.toFixed(2)}`}
                              disabled
                              className="bg-gray-50 font-semibold"
                            />
                          </div>
                        </div>

                        <div className="flex justify-end pt-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => saveCurrentItem(item)}
                            className="text-xs gap-1 border-dashed text-gray-500 hover:text-gray-700"
                          >
                            💾 Save for later
                          </Button>
                        </div>

                      </CardContent>
                    </Card>
                  ))}

                  {/* Discount */}
                  <Card className="border border-dashed border-orange-300 bg-orange-50 dark:bg-orange-50">
                    <CardContent className="p-4 space-y-3">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-semibold text-orange-800">Discount</span>
                        <span className="text-xs text-orange-600">(applied on subtotal before GST)</span>
                      </div>
                      <div className="flex gap-3 items-end">
                        <div className="space-y-1">
                          <label className="text-xs font-medium text-gray-700">Type</label>
                          <select
                            value={formData.discount_type}
                            onChange={(e) => setFormData({...formData, discount_type: e.target.value as 'percentage' | 'flat', discount_value: 0})}
                            className="px-3 py-2 border border-gray-300 rounded-md text-sm text-gray-900 bg-white focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
                          >
                            <option value="percentage">% Percentage</option>
                            <option value="flat">₹ Flat Amount</option>
                          </select>
                        </div>
                        <div className="flex-1 space-y-1">
                          <label className="text-xs font-medium text-gray-700">
                            {formData.discount_type === 'percentage' ? 'Discount %' : 'Discount Amount (₹)'}
                          </label>
                          <Input
                            type="number"
                            min="0"
                            max={formData.discount_type === 'percentage' ? 100 : subtotal}
                            step="0.01"
                            placeholder={formData.discount_type === 'percentage' ? 'e.g. 10' : 'e.g. 500'}
                            value={formData.discount_value || ''}
                            onChange={(e) => setFormData({...formData, discount_value: parseFloat(e.target.value) || 0})}
                            className="bg-white"
                          />
                        </div>
                        {discountAmount > 0 && (
                          <div className="text-right pb-2">
                            <div className="text-xs text-gray-500">Saving</div>
                            <div className="text-sm font-bold text-green-600">- ₹{discountAmount.toFixed(2)}</div>
                          </div>
                        )}
                      </div>
                    </CardContent>
                  </Card>

                </CardContent>
              </Card>
            )}

            {/* Step 3: Review */}
            {currentStep === 3 && (
              <Card className="shadow-lg border-0 bg-white dark:bg-white">
                <CardHeader className="border-b bg-linear-to-r from-blue-50 to-purple-50">
                  <CardTitle className="flex items-center gap-2 text-gray-900">
                    <FileText className="w-5 h-5 text-blue-600" />
                    Review Invoice
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-6 space-y-6">
                  
                  {/* Summary Cards */}
                  <div className="grid md:grid-cols-3 gap-4">
                    <Card className="bg-blue-50 border-blue-200 dark:bg-blue-50">
                      <CardContent className="p-4">
                        <div className="text-sm text-blue-600 font-medium">Subtotal</div>
                        <div className="text-2xl font-bold text-blue-900">₹{subtotal.toFixed(2)}</div>
                        {discountAmount > 0 && (
                          <div className="text-xs text-green-600 font-medium mt-1">- ₹{discountAmount.toFixed(2)} discount</div>
                        )}
                      </CardContent>
                    </Card>

                    <Card className="bg-green-50 border-green-200 dark:bg-green-50">
                      <CardContent className="p-4">
                        <div className="text-sm text-green-600 font-medium">
                          {formData.supply_type === 'intra-state' ? 'CGST + SGST' : 'IGST'}
                        </div>
                        <div className="text-2xl font-bold text-green-900">
                          ₹{(totalCGST + totalSGST + totalIGST).toFixed(2)}
                        </div>
                      </CardContent>
                    </Card>

                    <Card className="bg-purple-50 border-purple-200 dark:bg-purple-50">
                      <CardContent className="p-4">
                        <div className="text-sm text-purple-600 font-medium">Total</div>
                        <div className="text-2xl font-bold text-purple-900">₹{total.toFixed(2)}</div>
                      </CardContent>
                    </Card>
                  </div>

                  {/* Event Staged Milestone Invoicing Presets (Only for event_management vertical) */}
                  {isEventVertical && (
                    <Card className="bg-rose-50/60 border-rose-200 dark:bg-white">
                      <CardContent className="p-5 sm:p-6 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h4 className="text-base font-bold text-gray-900 flex items-center gap-2">
                              <span>🗓️</span>
                              Staged Milestone Payment Presets
                              <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-rose-600 text-white tracking-wider">
                                1-Click Schedule
                              </span>
                            </h4>
                            <p className="text-xs text-gray-600 mt-0.5">
                              Apply an event contract payment schedule to print on this invoice or collect a milestone advance now.
                            </p>
                          </div>
                          {selectedMilestonePreset && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setSelectedMilestonePresetId(null)
                                setActiveMilestonePct(null)
                              }}
                              className="text-xs text-rose-700 hover:bg-rose-100"
                            >
                              Clear Schedule
                            </Button>
                          )}
                        </div>

                        <div className="grid sm:grid-cols-3 gap-2.5">
                          {EVENT_MILESTONE_PRESETS.map((preset) => {
                            const isSelected = selectedMilestonePresetId === preset.id
                            return (
                              <button
                                key={preset.id}
                                type="button"
                                onClick={() => {
                                  setSelectedMilestonePresetId(isSelected ? null : preset.id)
                                  if (isSelected) setActiveMilestonePct(null)
                                }}
                                className={`text-left p-3 rounded-xl border transition-all ${
                                  isSelected
                                    ? 'bg-rose-600 text-white border-rose-700 shadow-sm'
                                    : 'bg-white text-gray-900 border-rose-200 hover:border-rose-400 hover:bg-rose-50/50'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-1 mb-1">
                                  <span className="text-xs font-bold">{preset.name}</span>
                                  <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${
                                    isSelected ? 'bg-white/20 text-white' : 'bg-rose-100 text-rose-700'
                                  }`}>
                                    {preset.badge}
                                  </span>
                                </div>
                                <div className={`text-[11px] ${isSelected ? 'text-rose-100' : 'text-gray-500'}`}>
                                  {preset.stages.map(s => `${s.percentage}% ${s.label}`).join(' • ')}
                                </div>
                              </button>
                            )
                          })}
                        </div>

                        {selectedMilestonePreset && (
                          <div className="bg-white rounded-xl border border-rose-200 divide-y divide-rose-100">
                            {selectedMilestonePreset.stages.map((stage, idx) => {
                              const stageAmount = Math.round(total * stage.percentage) / 100
                              const isCollectingThis = formData.mark_as_paid && activeMilestonePct === stage.percentage
                              return (
                                <div key={stage.label} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
                                  <div className="flex items-center gap-2.5">
                                    <span className="w-6 h-6 rounded-full bg-rose-100 text-rose-700 text-xs font-bold flex items-center justify-center">
                                      {idx + 1}
                                    </span>
                                    <div>
                                      <div className="text-sm font-semibold text-gray-900">{stage.label}</div>
                                      <div className="text-xs text-gray-500">{stage.percentage}% of ₹{total.toFixed(2)}</div>
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-3">
                                    <span className="text-sm font-bold text-gray-900">₹{stageAmount.toFixed(2)}</span>
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant={isCollectingThis ? 'default' : 'outline'}
                                      onClick={() => {
                                        setActiveMilestonePct(stage.percentage)
                                        setFormData(prev => ({
                                          ...prev,
                                          mark_as_paid: true,
                                          payment_amount: stageAmount,
                                          payment_method: prev.payment_method || 'bank_transfer',
                                          payment_notes: `Stage ${idx + 1}: ${stage.label} (${stage.percentage}%)`
                                        }))
                                      }}
                                      className={isCollectingThis
                                        ? 'bg-rose-600 hover:bg-rose-700 text-white text-xs h-7'
                                        : 'border-rose-300 text-rose-700 hover:bg-rose-50 text-xs h-7'
                                      }
                                    >
                                      {isCollectingThis ? 'Selected for Collection' : `Collect ${stage.percentage}%`}
                                    </Button>
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  )}

                  {/* Payment Collection Section */}
                  <Card className="bg-linear-to-br from-blue-50 to-indigo-50 border-blue-200 dark:bg-white">
                    <CardContent className="p-6 space-y-4">
                      <div className="flex items-center gap-3">
                        <input
                          type="checkbox"
                          id="mark_as_paid"
                          checked={formData.mark_as_paid}
                          onChange={(e) => {
                            if (!e.target.checked) setActiveMilestonePct(null)
                            setFormData({
                              ...formData, 
                              mark_as_paid: e.target.checked,
                              payment_method: e.target.checked && !formData.payment_method ? 'cash' : formData.payment_method
                            })
                          }}
                          className="w-5 h-5 text-blue-600 focus:ring-2 focus:ring-blue-500 rounded"
                        />
                        <label htmlFor="mark_as_paid" className="text-lg font-semibold text-gray-900 cursor-pointer">
                          💰 Collect Payment Now
                        </label>
                      </div>

                      {formData.mark_as_paid && (
                        <div className="space-y-4 mt-4 pt-4 border-t border-blue-200">
                          <div className="grid md:grid-cols-2 gap-4">
                            <div className="space-y-2">
                              <label className="text-sm font-semibold text-gray-900">
                                Payment Amount <span className="text-red-500">*</span>
                              </label>
                              <Input
                                type="number"
                                step="0.01"
                                min="0"
                                max={total}
                                value={formData.payment_amount}
                                onChange={(e) => {
                                  setActiveMilestonePct(null)
                                  setFormData({...formData, payment_amount: parseFloat(e.target.value) || 0})
                                }}
                                placeholder="Enter amount"
                                className="text-gray-900 bg-white"
                              />
                              <p className="text-xs text-gray-600">
                                Maximum: ₹{total.toFixed(2)}
                              </p>
                            </div>

                            <div className="space-y-2">
                              <label className="text-sm font-semibold text-gray-900">
                                Payment Method <span className="text-red-500">*</span>
                              </label>
                              <select
                                value={formData.payment_method}
                                onChange={(e) => setFormData({...formData, payment_method: e.target.value as 'cash' | 'bank_transfer' | 'upi' | 'card' | 'cheque'})}
                                className="w-full px-3 py-2 border border-gray-300 rounded-md text-gray-900 bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                                required={formData.mark_as_paid}
                              >
                                <option value="">Select method</option>
                                <option value="cash">💵 Cash</option>
                                <option value="bank_transfer">🏦 Bank Transfer</option>
                                <option value="upi">📱 UPI</option>
                                <option value="card">💳 Card</option>
                                <option value="cheque">📝 Cheque</option>
                              </select>
                            </div>
                          </div>

                          <div className="space-y-2">
                            <label className="text-sm font-semibold text-gray-900">Payment Date</label>
                            <Input
                              type="date"
                              value={formData.payment_date}
                              onChange={(e) => setFormData({...formData, payment_date: e.target.value})}
                              className="text-gray-900 bg-white"
                            />
                          </div>

                          <div className="space-y-2">
                            <label className="text-sm font-semibold text-gray-900">Payment Notes</label>
                            <textarea
                              placeholder="Transaction ID, reference number, or other payment details..."
                              value={formData.payment_notes}
                              onChange={(e) => setFormData({...formData, payment_notes: e.target.value})}
                              rows={2}
                              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-gray-900 bg-white"
                            />
                          </div>

                          {formData.payment_amount < total && formData.payment_amount > 0 && (
                            <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-3">
                              <p className="text-sm font-medium text-yellow-800">
                                ⚠️ Partial Payment: ₹{(total - formData.payment_amount).toFixed(2)} remaining
                              </p>
                            </div>
                          )}

                          {formData.payment_amount >= total && (
                            <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3">
                              <p className="text-sm font-medium text-emerald-800">
                                ✅ Full payment collected - Invoice will be marked as PAID
                              </p>
                            </div>
                          )}

                          <div className="pt-3 border-t border-blue-200">
                            <label className="flex items-start gap-3 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={formData.show_bank_details_when_paid}
                                onChange={(e) => setFormData({
                                  ...formData,
                                  show_bank_details_when_paid: e.target.checked
                                })}
                                className="w-4 h-4 text-blue-600 rounded border-gray-300 mt-0.5"
                              />
                              <div>
                                <span className="text-sm font-semibold text-gray-900">
                                  Show Bank Details & QR Code on Paid Invoice
                                </span>
                                <p className="text-xs text-gray-600">
                                  Uncheck to hide company bank details and QR code since payment has already been collected.
                                </p>
                              </div>
                            </label>
                          </div>
                        </div>
                      )}
                    </CardContent>
                  </Card>

                  {/* Notes */}
                  <div className="space-y-2">
                    <label className="text-sm font-semibold text-gray-900">Additional Notes</label>
                    <textarea
                      placeholder="Add any additional information or payment instructions..."
                      value={formData.notes}
                      onChange={(e) => setFormData({...formData, notes: e.target.value})}
                      rows={4}
                      className="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-gray-900"
                    />
                  </div>

                  <div className="border-t pt-6" />

                  {/* Action Buttons */}
                  <div className="flex gap-3">
                    <Button
                      type="submit"
                      disabled={isSubmitting}
                      className="flex-1 gap-2 bg-linear-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700"
                    >
                      <Send className="w-4 h-4" />
                      {isSubmitting ? 'Creating...' : 'Create Invoice'}
                    </Button>
                  </div>

                </CardContent>
              </Card>
            )}

            {/* Navigation Buttons */}
            <div className="flex justify-between">
              {currentStep > 1 && (
                <Button type="button" variant="outline" onClick={prevStep} className="gap-2">
                  <ArrowLeft className="w-4 h-4" />
                  Previous
                </Button>
              )}
              {currentStep < 3 && (
                <Button type="button" onClick={nextStep} className="ml-auto gap-2">
                  Next
                  <ArrowLeft className="w-4 h-4 rotate-180" />
                </Button>
              )}
            </div>

          </div>

          {/* Live Preview Sidebar */}
          <div className="lg:col-span-1">
            <Card className="sticky top-4 shadow-xl border-0 bg-white dark:bg-white">
              <CardHeader className="border-b bg-linear-to-r from-purple-50 to-blue-50">
                <CardTitle className="text-lg text-gray-900 font-bold">Invoice Preview</CardTitle>
              </CardHeader>
              <CardContent className="p-6 space-y-4">
                
                {/* Company Header */}
                <div className="text-center pb-4 border-b">
                  <h2 className="text-2xl font-bold text-blue-600">BillBooky</h2>
                  <p className="text-sm text-gray-600">Invoice Management System</p>
                </div>

                {/* Invoice Info */}
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-600">Invoice #:</span>
                    <span className="font-semibold text-gray-900">INV-2026-001</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-600">Date:</span>
                    <span className="font-semibold text-gray-900">{formData.invoice_date}</span>
                  </div>
                  {formData.due_date && (
                    <div className="flex justify-between">
                      <span className="text-gray-600">Due Date:</span>
                      <span className="font-semibold text-gray-900">{formData.due_date}</span>
                    </div>
                  )}
                </div>

                <div className="border-t" />

                {/* Items */}
                <div className="space-y-2">
                  <h3 className="font-semibold text-sm text-gray-900">Items</h3>
                  {items.map((item, index) => (
                    <div key={item.id} className="text-xs space-y-1 p-2 bg-gray-50 dark:bg-gray-50 rounded">
                      <div className="font-medium text-gray-900">{item.description || `Item ${index + 1}`}</div>
                      <div className="flex justify-between text-gray-600">
                        <span>{item.quantity} × ₹{item.unit_price.toFixed(2)}</span>
                        <span className="font-semibold">₹{item.amount.toFixed(2)}</span>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="border-t" />

                {/* Totals */}
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-gray-600">Subtotal:</span>
                    <span className="font-semibold text-gray-900">₹{subtotal.toFixed(2)}</span>
                  </div>

                  {discountAmount > 0 && (
                    <div className="flex justify-between text-green-600">
                      <span>
                        Discount{formData.discount_type === 'percentage' ? ` (${formData.discount_value}%)` : ''}:
                      </span>
                      <span className="font-semibold">- ₹{discountAmount.toFixed(2)}</span>
                    </div>
                  )}
                  
                  {formData.supply_type === 'intra-state' ? (
                    <>
                      <div className="flex justify-between text-xs text-gray-500">
                        <span>CGST:</span>
                        <span>₹{totalCGST.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between text-xs text-gray-500">
                        <span>SGST:</span>
                        <span>₹{totalSGST.toFixed(2)}</span>
                      </div>
                    </>
                  ) : (
                    <div className="flex justify-between text-xs text-gray-500">
                      <span>IGST:</span>
                      <span>₹{totalIGST.toFixed(2)}</span>
                    </div>
                  )}

                  <div className="border-t" />
                  
                  <div className="flex justify-between font-bold text-lg">
                    <span className="text-gray-900">Total:</span>
                    <span className="text-blue-600">₹{total.toFixed(2)}</span>
                  </div>
                </div>

              </CardContent>
            </Card>
          </div>
        </div>
      </form>

      {/* Add Customer Modal */}
      {showAddCustomerModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-white rounded-lg shadow-xl max-w-md w-full">
            <div className="flex items-center justify-between p-6 border-b border-gray-200">
              <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
                <UserPlus className="w-5 h-5 text-blue-600" />
                Add New Customer
              </h2>
              <button
                onClick={() => setShowAddCustomerModal(false)}
                className="text-gray-500 hover:text-gray-700 transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleAddCustomer} className="p-6 space-y-4">
              {/* Organization / Company Section */}
              <div className="space-y-2 bg-slate-50 p-3 rounded-lg border border-slate-200">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-gray-800 flex items-center gap-1.5">
                    <Building2 className="w-3.5 h-3.5 text-blue-600" />
                    Organization / Company
                  </label>
                  <div className="flex gap-1 bg-slate-200/80 p-0.5 rounded text-[11px]">
                    <button
                      type="button"
                      onClick={() => setModalOrgMode('existing')}
                      className={`px-2 py-0.5 rounded transition-all ${modalOrgMode === 'existing' ? 'bg-white font-medium text-blue-700 shadow-xs' : 'text-gray-600'}`}
                    >
                      Select
                    </button>
                    <button
                      type="button"
                      onClick={() => setModalOrgMode('new')}
                      className={`px-2 py-0.5 rounded transition-all ${modalOrgMode === 'new' ? 'bg-white font-medium text-blue-700 shadow-xs' : 'text-gray-600'}`}
                    >
                      + New
                    </button>
                    <button
                      type="button"
                      onClick={() => setModalOrgMode('none')}
                      className={`px-2 py-0.5 rounded transition-all ${modalOrgMode === 'none' ? 'bg-white font-medium text-blue-700 shadow-xs' : 'text-gray-600'}`}
                    >
                      None
                    </button>
                  </div>
                </div>

                {modalOrgMode === 'existing' && (
                  <select
                    value={modalSelectedOrgId}
                    onChange={(e) => {
                      const orgId = e.target.value
                      setModalSelectedOrgId(orgId)
                      if (orgId) {
                        const org = organizations.find(o => o.id === orgId)
                        if (org) {
                          const gstinInput = document.getElementById('cust-gstin') as HTMLInputElement | null
                          const addressInput = document.getElementById('cust-address') as HTMLTextAreaElement | null
                          if (gstinInput && org.gstin && !gstinInput.value) {
                            gstinInput.value = org.gstin
                          }
                          if (addressInput && !addressInput.value) {
                            const parts = [org.billing_address || (org as any).address, org.city, org.state, org.pincode].filter(Boolean)
                            if (parts.length > 0) {
                              addressInput.value = parts.join(', ')
                            }
                          }
                        }
                      }
                    }}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm text-gray-900 bg-white"
                  >
                    <option value="">-- Choose an Organization --</option>
                    {organizations.map(org => (
                      <option key={org.id} value={org.id}>
                        {org.name} {org.city ? `(${org.city})` : ''}
                      </option>
                    ))}
                  </select>
                )}

                {modalOrgMode === 'new' && (
                  <Input
                    placeholder="Enter new company / organization name"
                    value={modalNewOrgName}
                    onChange={(e) => setModalNewOrgName(e.target.value)}
                    className="text-sm bg-white"
                  />
                )}

                {modalOrgMode === 'none' && (
                  <p className="text-[11px] text-gray-500 italic">
                    Individual B2C customer without organization linking
                  </p>
                )}
              </div>

              <div className="space-y-2">
                <label htmlFor="cust-name" className="text-sm font-semibold text-gray-900">
                  Name <span className="text-red-500">*</span>
                </label>
                <Input id="cust-name" name="name" required placeholder="Enter customer or contact name" />
              </div>

              {/* Designation / Role */}
              <div className="space-y-2">
                <label htmlFor="cust-designation" className="text-sm font-semibold text-gray-900 flex items-center gap-1.5">
                  <Briefcase className="w-3.5 h-3.5 text-gray-500" />
                  Designation / Role
                </label>
                <Input id="cust-designation" name="designation" placeholder="e.g. Accounts Manager, Director, Billing Contact" />
              </div>

              <div className="space-y-2">
                <label htmlFor="cust-email" className="text-sm font-semibold text-gray-900">Email</label>
                <Input id="cust-email" name="email" type="email" placeholder="customer@example.com" />
              </div>
              <div className="space-y-2">
                <label htmlFor="cust-phone" className="text-sm font-semibold text-gray-900">Phone</label>
                <Input id="cust-phone" name="phone" type="tel" placeholder="+91 XXXXX XXXXX" />
              </div>
              <div className="space-y-2">
                <label htmlFor="cust-gstin" className="text-sm font-semibold text-gray-900">GSTIN</label>
                <Input id="cust-gstin" name="gstin" maxLength={15} placeholder="15 digit GSTIN" />
              </div>
              <div className="space-y-2">
                <label htmlFor="cust-address" className="text-sm font-semibold text-gray-900">Address</label>
                <textarea
                  id="cust-address"
                  name="address"
                  rows={2}
                  placeholder="Enter customer address"
                  className="w-full px-3 py-2 border border-gray-300 rounded-md text-gray-900 bg-white focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                />
              </div>
              <div className="flex gap-2 pt-4">
                <Button type="submit" className="flex-1 gap-2">
                  <UserPlus className="w-4 h-4" />
                  Add Customer
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowAddCustomerModal(false)}
                  className="flex-1"
                >
                  Cancel
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Quick Add Organization Modal */}
      {showQuickOrgModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-white rounded-lg shadow-xl max-w-md w-full">
            <div className="flex items-center justify-between p-6 border-b border-gray-200">
              <h2 className="text-lg font-semibold text-gray-900 flex items-center gap-2">
                <Building2 className="w-5 h-5 text-blue-600" />
                Add New Organization
              </h2>
              <button
                onClick={() => setShowQuickOrgModal(false)}
                className="text-gray-500 hover:text-gray-700 transition-colors"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleQuickCreateOrg} className="p-6 space-y-4">
              <div className="space-y-2">
                <label className="text-sm font-semibold text-gray-900">
                  Company Name <span className="text-red-500">*</span>
                </label>
                <Input
                  required
                  placeholder="e.g. Acme Innovations Pvt Ltd"
                  value={quickOrgName}
                  onChange={(e) => setQuickOrgName(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-semibold text-gray-900">GSTIN</label>
                <Input
                  maxLength={15}
                  placeholder="15-digit GSTIN (e.g. 29AAAAA0000A1Z5)"
                  value={quickOrgGstin}
                  onChange={(e) => setQuickOrgGstin(e.target.value.toUpperCase())}
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-semibold text-gray-900">City / Location</label>
                <Input
                  placeholder="e.g. Mumbai, Bengaluru"
                  value={quickOrgCity}
                  onChange={(e) => setQuickOrgCity(e.target.value)}
                />
              </div>
              <div className="flex gap-2 pt-4">
                <Button type="submit" disabled={isCreatingOrg} className="flex-1 gap-2 bg-blue-600 hover:bg-blue-700 text-white">
                  {isCreatingOrg ? (
                    <><Loader2 className="w-4 h-4 animate-spin" /> Saving...</>
                  ) : (
                    <><Building2 className="w-4 h-4" /> Save Organization</>
                  )}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setShowQuickOrgModal(false)}
                  className="flex-1"
                >
                  Cancel
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Save Item Modal */}
      {showSaveItemModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-lg shadow-xl max-w-md w-full">
            <div className="flex items-center justify-between p-6 border-b">
              <h2 className="text-lg font-semibold">Save Item for Later</h2>
              <button onClick={() => setShowSaveItemModal(false)} className="text-gray-500 hover:text-gray-700">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="p-6 space-y-4">
              <div className="space-y-2">
                <label htmlFor="saved-item-name" className="text-sm font-medium">Item Label *</label>
                <Input
                  id="saved-item-name"
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  placeholder="e.g., Web Design Service, Monthly Retainer"
                />
              </div>
              {savedItemToSave && (
                <div className="bg-gray-50 p-3 rounded text-sm space-y-1">
                  <p><span className="font-medium">Description:</span> {savedItemToSave.description}</p>
                  <p><span className="font-medium">Price:</span> ₹{savedItemToSave.unit_price.toFixed(2)}</p>
                  <p><span className="font-medium">Qty:</span> {savedItemToSave.quantity}</p>
                </div>
              )}
              <div className="flex gap-2 pt-4">
                <Button onClick={handleSaveItem} disabled={isSavingItem} className="flex-1">
                  {isSavingItem ? 'Saving…' : 'Save Item'}
                </Button>
                <Button variant="outline" onClick={() => setShowSaveItemModal(false)} className="flex-1">
                  Cancel
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Success Modal */}
      {showSuccessModal && createdInvoiceId && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4 backdrop-blur-sm">
          <div className="bg-white dark:bg-white rounded-xl shadow-2xl max-w-md w-full animate-in fade-in zoom-in duration-200">
            <div className="p-6 text-center">
              <div className="mx-auto w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mb-4">
                <CheckCircle className="w-10 h-10 text-green-600" />
              </div>
              <h2 className="text-2xl font-bold text-gray-900 mb-2">
                Invoice Created Successfully!
              </h2>
              <p className="text-gray-600 mb-6">
                Your invoice has been created and is ready to download or share.
              </p>

              <div className="space-y-3">
                <Button
                  onClick={handleDownloadPDF}
                  disabled={isDownloading}
                  className="w-full gap-2 bg-blue-600 hover:bg-blue-700 text-white"
                >
                  {isDownloading ? (
                    <>
                      <Download className="w-4 h-4 animate-bounce" />
                      Downloading...
                    </>
                  ) : (
                    <>
                      <Download className="w-4 h-4" />
                      Download PDF
                    </>
                  )}
                </Button>

                {(() => {
                  const selectedCustomer = customers.find(c => c.id === formData.customer_id)
                  return selectedCustomer?.email ? (
                    <Button
                      onClick={handleSendEmail}
                      disabled={isSendingEmail}
                      className="w-full gap-2 bg-green-600 hover:bg-green-700 text-white"
                    >
                      {isSendingEmail ? (
                        <><Loader2 className="w-4 h-4 animate-spin" />Sending...</>
                      ) : (
                        <><Mail className="w-4 h-4" />Send to {selectedCustomer.email}</>
                      )}
                    </Button>
                  ) : null
                })()}

                {createdInvoiceId && (
                  <Link href={`/invoices/${createdInvoiceId}`} className="block w-full">
                    <Button
                      variant="outline"
                      className="w-full gap-2 border-blue-600 text-blue-600 hover:bg-blue-50"
                    >
                      <ExternalLink className="w-4 h-4" />
                      View This Invoice
                    </Button>
                  </Link>
                )}

                <Button
                  onClick={handleViewInvoices}
                  variant="outline"
                  className="w-full gap-2"
                >
                  <Receipt className="w-4 h-4" />
                  View All Invoices
                </Button>

                <Button
                  onClick={() => {
                    setShowSuccessModal(false)
                    setCreatedInvoiceId(null)
                    setEventName('')
                    setEventVenue('')
                    setEventStartDate('')
                    setEventEndDate('')
                    setEventPax('')
                    setSelectedMilestonePresetId(null)
                    setActiveMilestonePct(null)
                    // Reset form
                    setFormData({
                      customer_id: '',
                      invoice_date: new Date().toISOString().split('T')[0],
                      due_date: '',
                      supply_type: 'intra-state',
                      reverse_charge_applicable: false,
                      is_recurring: false,
                      recurring_frequency: 'monthly',
                      recurring_start_date: new Date().toISOString().split('T')[0],
                      recurring_end_date: '',
                      recurring_never_expires: true,
                      notes: '',
                      discount_type: 'percentage',
                      discount_value: 0,
                      mark_as_paid: false,
                      payment_amount: 0,
                      payment_method: '',
                      payment_date: new Date().toISOString().split('T')[0],
                      payment_notes: '',
                      show_bank_details_when_paid: false
                    })
                    setItems([{
                      id: crypto.randomUUID(),
                      description: '',
                      details: '',
                      hsn_sac_code: '',
                      hsn_sac_type: '',
                      quantity: 1,
                      unit_price: 0,
                      gst_rate: 18,
                      amount: 0,
                      cgst: 0,
                      sgst: 0,
                      igst: 0
                    }])
                    setCurrentStep(1)
                  }}
                  variant="ghost"
                  className="w-full text-gray-600 hover:text-gray-900"
                >
                  Create Another Invoice
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Loading Overlay */}
      {isSubmitting && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 backdrop-blur-sm">
          <div className="bg-white rounded-lg p-8 shadow-2xl flex flex-col items-center gap-4">
            <div className="w-16 h-16 border-4 border-blue-200 border-t-blue-600 rounded-full animate-spin" />
            <p className="text-lg font-semibold text-gray-900">Creating your invoice...</p>
            <p className="text-sm text-gray-600">Please wait a moment</p>
          </div>
        </div>
      )}
    </div>
  )
}
