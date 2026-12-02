import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ArrowRight, FilePlus2 } from 'lucide-react'
import { Button, ConfirmDialog, Field, Modal, Panel } from '../../components/UI'
import { FormMessage, LiveGate, WorkPage } from '../../components/Work'
import { useApp } from '../../hooks/useApp'
import { useRemote } from '../../hooks/useRemote'
import { newReference } from '../../api/client'
import { loans } from '../../api/loans'
import { locates } from '../../api/locates'
import { securities } from '../../api/securities'
import { number } from '../../utils/format'


function getToday() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date())
  const date = Object.fromEntries(parts.map(part => [part.type, part.value]))
  return `${date.year}-${date.month}-${date.day}`
}

function getT1() {
  const date = new Date(`${getToday()}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + 1)
  while (date.getUTCDay() === 0 || date.getUTCDay() === 6) date.setUTCDate(date.getUTCDate() + 1)
  return date.toISOString().slice(0, 10)
}

export function NewRequestPage({ modal = false, onClose, onComplete } = {}) {
  const { mode, notify, refresh } = useApp()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const mslaQuery = useRemote(() => loans.eligible(), [], { enabled: mode === 'live' })
  const locateQuery = useRemote(() => locates.list(), [], { enabled: mode === 'live' })
  const securityQuery = useRemote(() => securities.active(), [], { enabled: mode === 'live' })
  const [form, setForm] = useState({
    mslaReference: '',
    securityIsin: '',
    quantity: '',
    requestedSettlementDate: getT1(),
    settlementCurrency: '',
    locateReference: '',
  })
  const [error, setError] = useState('')
  const [dialog, setDialog] = useState(null)
  const [sending, setSending] = useState(false)
  const idempotencyKey = useRef(null)
  if (idempotencyKey.current === null) idempotencyKey.current = newReference('LOAN')

  const mslas = mslaQuery.data || []
  const locateRows = locateQuery.data || []
  const selectedMsla = mslas.find(msla => msla.mslaReference === form.mslaReference)
  const securityRows = (securityQuery.data || []).filter(security =>
    security.status === 'ACTIVE'
      && (!selectedMsla?.allowedAssetTypes?.length
        || selectedMsla.allowedAssetTypes.includes(security.securityType)),
  )
  const approvedLocates = locateRows.filter(
    locate => locate.status === 'APPROVED'
      && (!locate.expiryTime || Date.parse(locate.expiryTime) > Date.now()),
  )
  const selectedLocate = approvedLocates.find(locate => locate.locateReference === form.locateReference)
  const preselectedLocateReference = searchParams.get('locateReference')
  const updateForm = (field, value) => setForm(current => ({
    ...current,
    [field]: value,
    ...(['mslaReference', 'securityIsin', 'quantity'].includes(field) ? { locateReference: '' } : {}),
  }))

  function selectLocate(reference) {
    const locate = approvedLocates.find(row => row.locateReference === reference)
    if (!locate) {
      setForm(current => ({ ...current, locateReference: '' }))
      return
    }
    const msla = mslas.find(row => row.mslaReference === locate.mslaReference)
    setForm(current => ({
      ...current,
      locateReference: locate.locateReference,
      mslaReference: locate.mslaReference,
      securityIsin: locate.securityIsin,
      quantity: String(locate.approvedQuantity),
      settlementCurrency: msla?.baseCurrency || current.settlementCurrency,
    }))
  }

  useEffect(() => {
    const reference = preselectedLocateReference
    if (!reference || !mslaQuery.data || !locateQuery.data) return
    const locate = locateQuery.data.find(row => row.locateReference === reference)
    if (!locate
      || locate.status !== 'APPROVED'
      || (locate.expiryTime && Date.parse(locate.expiryTime) <= Date.now())) {
      setError('The linked locate is unavailable or expired. Choose another locate or submit without one.')
      return
    }
    const msla = mslas.find(row => row.mslaReference === locate.mslaReference)
    setForm(current => current.locateReference === reference ? current : ({
      ...current,
      locateReference: reference,
      mslaReference: locate.mslaReference,
      securityIsin: locate.securityIsin,
      quantity: String(locate.approvedQuantity),
      settlementCurrency: msla?.baseCurrency || '',
    }))
  }, [preselectedLocateReference, mslaQuery.data, locateQuery.data])

  function prepareSubmission(event) {
    event.preventDefault()
    if (sending) return
    setError('')

    const quantity = Number(form.quantity)
    const settlementDate = form.requestedSettlementDate

    if (!selectedMsla) {
      setError('Select an eligible live MSLA.')
      return
    }
    if (!securityRows.some(security => security.isin === form.securityIsin)) {
      setError('Choose an active eligible security from the list.')
      return
    }
    if (!Number.isSafeInteger(quantity) || quantity < 1) {
      setError('Quantity must be a positive whole number.')
      return
    }
    if (
      !settlementDate
      || settlementDate < getT1()
      || settlementDate < selectedMsla.effectiveDate
      || (selectedMsla.expiryDate && settlementDate > selectedMsla.expiryDate)
    ) {
      setError('Settlement date must be T+1 business day or later, within the effective MSLA period.')
      return
    }
    if (selectedMsla.baseCurrency !== form.settlementCurrency) {
      setError('Settlement currency must equal the selected MSLA base currency.')
      return
    }
    if (form.locateReference
      && (!selectedLocate
        || selectedLocate.mslaReference !== form.mslaReference
        || selectedLocate.securityIsin !== form.securityIsin
        || !selectedLocate.approvedQuantity
        || quantity > selectedLocate.approvedQuantity)) {
      setError('The selected locate must be approved, unexpired, and match the MSLA, security, and requested quantity.')
      return
    }

    setSending(true)

    const submission = {
      mslaReference: form.mslaReference,
      securityIsin: form.securityIsin,
      quantity,
      requestedSettlementDate: settlementDate,
      settlementCurrency: form.settlementCurrency,
      ...(form.locateReference ? { locateReference: form.locateReference } : {}),
    }

    setDialog({
      title: 'Submit borrow request',
      subject: `${submission.securityIsin} · ${number(quantity)} · ${submission.mslaReference}`,
      message: submission.locateReference
        ? 'Submit this loan request using the selected approved locate. Custodian loan approval, collateral posting and settlement remain separate steps.'
        : 'Submit the loan request without a locate. Custodian approval, collateral posting and settlement remain separate steps.',
      confirmText: 'Submit loan request',
      execute: async () => {
        setSending(true)
        try {
          const result = await loans.submit(submission, idempotencyKey.current)
          idempotencyKey.current = newReference('LOAN')
          notify(`Loan submitted: ${result.requestReference}`, 'success')
          refresh()
          if (onComplete) onComplete(result)
          else navigate(`/requests/${encodeURIComponent(result.requestReference)}`)
          return result
        } finally {
          setSending(false)
        }
      },
    })
  }

  const formContent = (
    <>
      <LiveGate>
        <Panel
          title="Borrowing instruction"
          icon={FilePlus2}
          subtitle="LoanRequestSubmission.java · required fields and exact JSON names"
        >
          <form className="resource-form" onSubmit={prepareSubmission}>
            {mslaQuery.error && <FormMessage error={mslaQuery.error} />}
            <div className="form-grid">
              <Field
                name="mslaReference"
                label="Eligible MSLA"
                required
                value={form.mslaReference}
                onChange={value => {
                  const msla = mslas.find(item => item.mslaReference === value)
                  setForm(current => ({
                    ...current,
                    mslaReference: value,
                    settlementCurrency: msla?.baseCurrency || '',
                    locateReference: '',
                  }))
                }}
                options={mslas.map(msla => ({
                  value: msla.mslaReference,
                  label: `${msla.mslaReference} · ${msla.baseCurrency} · exp ${msla.expiryDate || 'open'}`,
                }))}
                hint="Loaded from GET /api/loan-requests/eligible-mslas"
              />
              <Field
                name="securityIsin"
                label="Eligible security"
                required
                value={form.securityIsin}
                onChange={value => updateForm('securityIsin', value)}
                options={securityRows.map(security => ({
                  value: security.isin,
                  label: `${security.symbol || security.securityName} · ${security.isin} · ${security.currency}`,
                }))}
                hint="Must be ACTIVE and eligible under the selected MSLA"
              />
              <Field
                name="quantity"
                label="Loan quantity"
                type="number"
                min="1"
                step="1"
                required
                value={form.quantity}
                onChange={value => updateForm('quantity', value)}
                hint="Positive whole securities quantity"
              />
              <Field
                name="requestedSettlementDate"
                label="Requested settlement date"
                type="date"
                min={getT1()}
                required
                value={form.requestedSettlementDate}
                onChange={value => updateForm('requestedSettlementDate', value)}
                hint="T+1 business day or later; weekends skipped, must fall in the MSLA period"
              />
              <Field
                name="settlementCurrency"
                label="Settlement currency"
                readOnly
                required
                value={form.settlementCurrency}
                hint="Automatically taken from eligible MSLA baseCurrency"
              />
              <Field
                name="annualFeePct"
                label="MSLA annual lending fee (%)"
                readOnly
                value={selectedMsla?.annualFeePct ?? ''}
                hint="Inherited from the selected agreement and applied automatically; this value is not sent per loan."
              />
              <Field
                name="locateReference"
                label="Approved locate (optional)"
                value={form.locateReference}
                onChange={selectLocate}
                options={approvedLocates.map(locate => ({
                  value: locate.locateReference,
                  label: `${locate.locateReference} · ${locate.securityIsin} · ${number(locate.approvedQuantity)} shares`,
                }))}
                hint="Optional. Select a current locate to prefill the matching MSLA, security and quantity."
              />
            </div>
            {locateQuery.error && <FormMessage error={locateQuery.error} />}
            <FormMessage error={error} />
            <div className="form-actions">
              <Button type="submit" icon={ArrowRight} disabled={sending || mslaQuery.loading || securityQuery.loading || !mslas.length || !securityRows.length}>
                Review submission
              </Button>
              {modal
                ? <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
                : <Link className="btn btn--outline" to="/requests">Cancel</Link>}
              {!modal && <span>Idempotency-Key is sent by Axios on POST.</span>}
            </div>
          </form>
        </Panel>
      </LiveGate>
      {dialog && <ConfirmDialog config={dialog} onClose={() => { setDialog(null); setSending(false) }} />}
    </>
  )

  if (modal) return <Modal title="Submit Borrow Request" subtitle="Create a new securities borrowing instruction against a live, eligible MSLA." onClose={onClose}>{formContent}</Modal>

  return (
    <WorkPage
      title="Submit Borrow Request"
      subtitle="Create a new securities borrowing instruction against a live, eligible MSLA."
      stats={[
        { label: 'Eligible MSLAs', value: mslas.length, detail: 'Service-supplied' },
        { label: 'Locate', value: selectedLocate ? selectedLocate.locateReference : 'Optional', detail: selectedLocate ? `${selectedLocate.approvedQuantity} approved shares` : 'Can be submitted without one' },
        { label: 'Settlement', value: form.requestedSettlementDate || '—', detail: 'Effective date window' },
        { label: 'Delivery', value: 'U1 / Kafka', detail: 'Not the loan approval' },
      ]}
      guide={[
        'MSLA must be active, borrower-owned, and allow this security’s type.',
        'Security must be ACTIVE in Market Data and use the same currency as the MSLA.',
        'An approved, unexpired locate is optional and must match the requested MSLA, security and quantity.',
        'Repeated submissions use the same idempotency key until success.',
      ]}
      fix="U1: Borrow request; AK after Custodian approval"
      footer="There is no direct Borrower-side approval API. The Custodian alone approves or rejects the request."
    >
      {formContent}
    </WorkPage>
  )
}
