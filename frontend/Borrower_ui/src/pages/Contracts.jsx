import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowRight, Banknote, Clock3, FileText, Layers3, RefreshCw, ShieldCheck } from 'lucide-react'
import { Button, ConfirmDialog, DataTable, DetailGrid, Field, Lifecycle, Modal, Panel } from '../components/UI'
import { ContractPicker, FormMessage, LiveGate, ResourceBody, Refresh, WorkPage } from '../components/Work'
import { contracts } from '../api/contracts'
import { loans } from '../api/loans'
import { newReference } from '../api/client'
import { useApp } from '../hooks/useApp'
import { useRemote } from '../hooks/useRemote'
import { money, number, stamp } from '../utils/format'

const SNAPSHOT_FIELDS = [
  'contractStatus',
  'securityIsin',
  'quantity',
  'deliveredQuantity',
  'returnedQuantity',
  'outstandingQuantity',
  'settlementCurrency',
  'requiredCashCollateral',
  'confirmedCashCollateral',
  'agreedAnnualFeePct',
  'agreedAnnualRebatePct',
  'settlementDate',
  'loanStartDate',
  'maturityDate',
]

/** ContractPortfolio: the service exposes approved requests and request-scoped contract views. */
export function ContractPortfolioPage() {
  const { mode } = useApp()
  const query = useRemote(() => loans.list(0, 100), [], { enabled: mode === 'live' })
  const requests = query.data?.content || []
  const approved = requests.filter(request => request.status === 'APPROVED')

  return (
    <WorkPage
      title="Approved Borrow Requests"
      subtitle="Open an approved loan request to resolve its contract projection; no general contract-list endpoint is exposed."
      action={<Link className="btn btn--primary" to="/requests/new">New borrow <ArrowRight size={15} /></Link>}
      stats={[
        { label: 'Approved requests', value: query.data ? approved.length : '—', detail: 'Current request page' },
        { label: 'Awaiting decision', value: query.data ? requests.filter(request => request.status === 'PENDING').length : '—', detail: 'Current request page' },
        { label: 'Rejected', value: query.data ? requests.filter(request => request.status === 'REJECTED').length : '—', detail: 'Current request page' },
        { label: 'Contract access', value: 'Per request', detail: 'GET /loan-requests/{reference}/contract' },
      ]}
      guide={[
        'The Borrower API does not expose GET /api/contracts.',
        'Approved requests can be opened to retrieve their individual contract projection.',
        'Settlement, return, fee and release endpoints remain scoped by the returned transaction reference.',
      ]}
      fix="Approved loan request → request-scoped contract projection"
    >
      <LiveGate>
        <Panel title="Approved loan requests" icon={Layers3} actions={<Refresh onClick={query.reload} />} subtitle="GET /api/loan-requests">
          <ResourceBody query={query} empty={!approved.length} emptyText="No approved loan requests were returned for this identity.">
            <DataTable
              rows={approved}
              keyField="requestReference"
              columns={[
                { key: 'requestReference', label: 'Request', render: value => <Link to={`/contracts/${encodeURIComponent(value)}`} className="record-link">{value}</Link> },
                { key: 'mslaReference', label: 'MSLA' },
                { key: 'securityIsin', label: 'Security ISIN' },
                { key: 'quantity', label: 'Quantity', render: number },
                { key: 'requestedSettlementDate', label: 'Settlement date' },
                { key: 'requestedAt', label: 'Requested', render: stamp },
              ]}
            />
          </ResourceBody>
        </Panel>
      </LiveGate>
    </WorkPage>
  )
}

/** ContractDetail: uses the supported request-scoped projection endpoint. */
export function ContractDetailPage() {
  const { requestReference } = useParams()
  const { mode } = useApp()
  const [settlementOpen, setSettlementOpen] = useState(false)
  const [collateralOpen, setCollateralOpen] = useState(false)
  const query = useRemote(() => loans.contract(requestReference), [requestReference], { enabled: mode === 'live' })
  const projection = query.data
  const snapshot = projection?.contractSnapshot
  const transactionReference = projection?.transactionReference
  const settlementQ = useRemote(() => contracts.settlement(transactionReference), [transactionReference], { enabled: mode === 'live' && !!transactionReference })
  const returnsQ = useRemote(() => contracts.returnProgress(transactionReference), [transactionReference], { enabled: mode === 'live' && !!transactionReference })
  const chargesQ = useRemote(() => contracts.charges(transactionReference), [transactionReference], { enabled: mode === 'live' && !!transactionReference })
  const paymentsQ = useRemote(() => contracts.payments(transactionReference), [transactionReference], { enabled: mode === 'live' && !!transactionReference })
  const releasesQ = useRemote(() => contracts.releases(transactionReference), [transactionReference], { enabled: mode === 'live' && !!transactionReference })

  return (
    <WorkPage
      title={`Contract · ${projection?.transactionReference || requestReference}`}
      subtitle="Inspect the Borrower-owned projection and act on authorized settlement, margin and return workflows."
      stats={[
        { label: 'Status', value: snapshot?.contractStatus || '—', detail: 'From server snapshot' },
        { label: 'Quantity', value: number(snapshot?.quantity), detail: 'Borrowed securities' },
        { label: 'Outstanding', value: number(snapshot?.outstandingQuantity), detail: 'Subject to return' },
        { label: 'CASH coverage', value: money(snapshot?.confirmedCashCollateral, snapshot?.settlementCurrency || 'INR'), detail: 'Confirmed collateral' },
      ]}
      guide={[
        'The contract is resolved from its approved loan request; no contract-list API is used.',
        'Post initial collateral only for APPROVED / PENDING_SETTLEMENT contracts.',
        'Return securities and request final release only when the server prerequisites are met.',
      ]}
      fix="AK → initial settlement → margin → return → release"
    >
      <LiveGate>
        <Panel title="Contract record" icon={FileText} actions={<Refresh onClick={query.reload} />}>
          <ResourceBody query={query}>
            {projection && (
              <>
                <DetailGrid data={projection} fields={['transactionReference', 'requestReference', 'receivedAt']} />
                <DetailGrid data={snapshot} fields={SNAPSHOT_FIELDS} />
                <div className="action-grid">
                  <button className="action-link" type="button" onClick={() => setSettlementOpen(true)}>Settlement &amp; delivery status <ArrowRight size={15} /></button>
                  <Link className="action-link" to={`/margin/${encodeURIComponent(requestReference)}`}>Margin calls <ArrowRight size={15} /></Link>
                  <Link className="action-link" to={`/returns/${encodeURIComponent(requestReference)}`}>Return shares <ArrowRight size={15} /></Link>
                  <Link className="action-link" to={`/fees/${encodeURIComponent(requestReference)}`}>Fees &amp; payments <ArrowRight size={15} /></Link>
                  <Link className="action-link" to={`/releases/${encodeURIComponent(requestReference)}`}>Collateral release <ArrowRight size={15} /></Link>
                  <button className="action-link" type="button" onClick={() => setCollateralOpen(true)}>Initial cash collateral <ArrowRight size={15} /></button>
                </div>
              </>
            )}
          </ResourceBody>
        </Panel>
        {snapshot && <div className="dashboard-lifecycle contract-lifecycle"><Lifecycle current={snapshot.contractStatus || 'UNKNOWN'} /></div>}
        {transactionReference && <>
          <Panel title="MTM and margin calls" icon={ShieldCheck}>
            <DataTable rows={snapshot.marginCalls || []} columns={[
              { key: 'marginCallReference', label: 'Call reference' }, { key: 'requiredCollateral', label: 'Required', render: value => money(value, snapshot.settlementCurrency) },
              { key: 'currentCollateral', label: 'Current', render: value => money(value, snapshot.settlementCurrency) },
              { key: 'outstandingAmount', label: 'Outstanding', render: value => money(value, snapshot.settlementCurrency) },
              { key: 'dueAt', label: 'Due', render: stamp }, { key: 'status', label: 'Status' },
            ]} emptyLabel="No MTM margin calls are present in the contract projection." />
            <p className="field-hint">The Custodian owns MTM runs and call creation. Borrower top-up instructions remain available from the Margin Calls module.</p>
          </Panel>
          <Panel title="Returns and recall notices" icon={Clock3} actions={<Refresh onClick={returnsQ.reload} />}>
            <ResourceBody query={returnsQ}>
              <h3 className="subsection-title">Custodian recalls</h3>
              <DataTable rows={returnsQ.data?.recalls || []} columns={[
                { key: 'recallReference', label: 'Recall' }, { key: 'requestedQuantity', label: 'Requested', render: number },
                { key: 'returnedQuantity', label: 'Returned', render: number }, { key: 'dueAt', label: 'Due', render: stamp }, { key: 'status', label: 'Status' },
              ]} emptyLabel="No recall notices were returned." />
              <h3 className="subsection-title">Return instructions</h3>
              <DataTable rows={returnsQ.data?.returns || []} columns={[
                { key: 'instructionReference', label: 'Instruction' }, { key: 'recallReference', label: 'Recall' },
                { key: 'quantity', label: 'Quantity', render: number }, { key: 'submittedAt', label: 'Submitted', render: stamp }, { key: 'status', label: 'Status' },
              ]} emptyLabel="No return instructions were returned." />
            </ResourceBody>
          </Panel>
          <Panel title="Lending fee calculations, accrued rebates and payments" icon={FileText}>
            <h3 className="subsection-title">Accrued daily cash collateral rebate</h3>
            <DataTable rows={snapshot.rebateCharges || []} columns={[
              { key: 'accrualDate', label: 'Accrual date' }, { key: 'settledCashCollateral', label: 'Settled cash collateral', render: value => money(value, snapshot.settlementCurrency) },
              { key: 'annualRebatePercentage', label: 'Annual rebate %' }, { key: 'grossAmount', label: 'Calculated', render: value => money(value, snapshot.settlementCurrency) },
              { key: 'amount', label: 'Accrual adjustment', render: value => money(value, snapshot.settlementCurrency) }, { key: 'status', label: 'Status' },
            ]} emptyLabel="No rebate credits have been projected for this contract." />
            <ResourceBody query={chargesQ}>
              <h3 className="subsection-title">Daily lending-fee charges</h3>
              <DataTable rows={chargesQ.data || []} columns={[
                { key: 'itemKey', label: 'Accrual date' }, { key: 'amount', label: 'Calculated', render: value => money(value, snapshot.settlementCurrency) },
                { key: 'paidAmount', label: 'Paid', render: value => money(value, snapshot.settlementCurrency) },
                { key: 'availableAmount', label: 'Due', render: value => money(value, snapshot.settlementCurrency) }, { key: 'status', label: 'Status' },
              ]} emptyLabel="No fee charges were returned." />
            </ResourceBody>
            <ResourceBody query={paymentsQ}>
              <h3 className="subsection-title">Payment instructions</h3>
              <DataTable rows={paymentsQ.data || []} columns={[
                { key: 'paymentReference', label: 'Payment' }, { key: 'amount', label: 'Amount', render: value => money(value, snapshot.settlementCurrency) },
                { key: 'currency', label: 'CCY' }, { key: 'status', label: 'Status' }, { key: 'submittedAt', label: 'Submitted', render: stamp },
              ]} emptyLabel="No payment instructions were returned." />
            </ResourceBody>
          </Panel>
          <Panel title="Final collateral and accumulated rebate release" icon={Banknote} actions={<Refresh onClick={() => { releasesQ.reload(); settlementQ.reload() }} />}>
            <h3 className="subsection-title">Confirmed settlement instructions and final cash payout</h3>
            <DataTable rows={settlementQ.data?.collateralReleaseInstructions || []} columns={[
              { key: 'instructionReference', label: 'Instruction' }, { key: 'collateralAmount', label: 'Collateral', render: value => money(value, snapshot.settlementCurrency) },
              { key: 'rebateAmount', label: 'Accumulated rebate', render: value => money(value, snapshot.settlementCurrency) },
              { key: 'amount', label: 'Total cash returned', render: value => money(value, snapshot.settlementCurrency) }, { key: 'status', label: 'Status' },
            ]} emptyLabel="No collateral return has settled yet." />
            <ResourceBody query={releasesQ}>
              <DataTable rows={releasesQ.data || []} columns={[
                { key: 'releaseReference', label: 'Release' }, { key: 'amount', label: 'Amount', render: value => money(value, snapshot.settlementCurrency) },
                { key: 'currency', label: 'CCY' }, { key: 'status', label: 'Status' }, { key: 'submittedAt', label: 'Submitted', render: stamp },
              ]} emptyLabel="No final collateral release requests were returned." />
            </ResourceBody>
          </Panel>
        </>}
      </LiveGate>
      {settlementOpen && <SettlementPage modal initialRequestReference={requestReference} onClose={() => setSettlementOpen(false)} />}
      {collateralOpen && <CashCollateralPage modal initialRequestReference={requestReference} onClose={() => setCollateralOpen(false)} />}
    </WorkPage>
  )
}

/** Settlement: read-only GET by transaction reference after resolving an approved request. */
export function SettlementPage({ modal = false, initialRequestReference, onClose } = {}) {
  const { requestReference: routeReference } = useParams()
  const navigate = useNavigate()
  const { mode } = useApp()
  const requestQuery = useRemote(() => loans.list(0, 100), [], { enabled: mode === 'live' && !initialRequestReference })
  const [chosenReference, setChosenReference] = useState('')
  const requestReference = initialRequestReference || routeReference || chosenReference
  const [detailsOpen, setDetailsOpen] = useState(false)
  const approvedRequests = (requestQuery.data?.content || []).filter(request => request.status === 'APPROVED')
  const projectionQuery = useRemote(() => loans.contract(requestReference), [requestReference], { enabled: mode === 'live' && Boolean(requestReference) })
  const transactionReference = projectionQuery.data?.transactionReference
  const query = useRemote(() => contracts.settlement(transactionReference), [transactionReference], { enabled: mode === 'live' && Boolean(transactionReference) })
  const data = query.data
  const instructions = data?.settlementInstructions || []
  const collateral = data?.collateralInstructions || []
  const releases = data?.collateralReleaseInstructions || []

  const settlementDetails = (
    <>
      <div className="table-actions settlement-check-actions">
        <span>Borrower view is read only. Custodian confirms cash and securities settlement.</span>
        <Button variant="outline" icon={RefreshCw} onClick={() => { projectionQuery.reload(); query.reload() }}>Check delivery status</Button>
      </div>
      <ResourceBody query={projectionQuery}>
        {transactionReference ? (
          <ResourceBody query={query}>
            <DetailGrid data={data} fields={['transactionReference', 'contractStatus', 'quantity', 'deliveredQuantity', 'returnedQuantity', 'outstandingQuantity', 'requiredCashCollateral', 'confirmedCashCollateral']} />
            <h3 className="subsection-title">Security delivery and returns</h3>
            <DataTable rows={instructions} columns={[
              { key: 'instructionReference', label: 'Instruction' },
              { key: 'instructionType', label: 'Type' },
              { key: 'quantity', label: 'Quantity', render: number },
              { key: 'status', label: 'Status' },
              { key: 'confirmedAt', label: 'Confirmed', render: stamp },
            ]} emptyLabel="No security delivery instructions have been returned." />
            <h3 className="subsection-title">Cash collateral delivery</h3>
            <DataTable rows={collateral} columns={[
              { key: 'instructionReference', label: 'Instruction' },
              { key: 'amount', label: 'Amount', render: value => money(value, data?.settlementCurrency) },
              { key: 'currency', label: 'CCY' },
              { key: 'collateralType', label: 'Type' },
              { key: 'status', label: 'Status' },
              { key: 'confirmedAt', label: 'Confirmed', render: stamp },
            ]} emptyLabel="No cash collateral instructions have been returned." />
            <h3 className="subsection-title">Collateral release</h3>
            <DataTable rows={releases} columns={[
              { key: 'releaseReference', label: 'Release' },
              { key: 'amount', label: 'Amount', render: value => money(value, data?.settlementCurrency) },
              { key: 'status', label: 'Status' },
            ]} emptyLabel="No collateral release instructions have been returned." />
          </ResourceBody>
        ) : (
          <div className="empty-inline" role="status">No transaction reference is available for this request yet.</div>
        )}
      </ResourceBody>
    </>
  )

  if (modal) {
    return <Modal title={`Settlement & delivery · ${transactionReference || requestReference}`} subtitle="Check the latest security delivery, cash collateral and release status." onClose={onClose}>{settlementDetails}</Modal>
  }

  function chooseRequest(reference) {
    if (routeReference) navigate(`/settlement/${encodeURIComponent(reference)}`)
    else setChosenReference(reference)
  }

  return (
    <WorkPage
      title="Settlement Operations Tracker"
      subtitle="Monitor securities delivery, CASH collateral and final release state without initiating Custodian-only confirmations."
      stats={[
        { label: 'Contract state', value: data?.contractStatus || '—', detail: 'Current projection' },
        { label: 'Delivered units', value: number(data?.deliveredQuantity), detail: 'Confirmed settlement' },
        { label: 'Outstanding', value: number(data?.outstandingQuantity), detail: 'After returns' },
        { label: 'Cash confirmed', value: money(data?.confirmedCashCollateral), detail: 'Value returned by service' },
      ]}
      guide={[
        'Custodian controls settlement simulation and confirmations; Borrower can only observe its projection.',
        'A submitted cash instruction is not a confirmed settlement.',
        'Securities delivery and cash posting are distinct instructions; refresh after event processing.',
      ]}
      fix="U2 initial securities delivery / cash collateral event"
    >
      <LiveGate>
        <Panel title="Select approved loan request" icon={FileText}>
          <ResourceBody query={requestQuery}>
            <ContractPicker items={approvedRequests} value={requestReference} onChange={chooseRequest} />
          </ResourceBody>
        </Panel>
        {requestReference && (
          <Panel
            title={`Settlement view · ${transactionReference || requestReference}`}
            icon={Clock3}
            actions={<Refresh onClick={query.reload} />}
          >
            <ResourceBody query={projectionQuery}>
              {transactionReference && <DetailGrid data={data} fields={['contractStatus', 'deliveredQuantity', 'outstandingQuantity', 'requiredCashCollateral', 'confirmedCashCollateral']} />}
              <div className="table-actions settlement-check-actions">
                <span>Open the latest security delivery and cash settlement details.</span>
                <Button icon={ArrowRight} disabled={!transactionReference} onClick={() => setDetailsOpen(true)}>Check security delivery</Button>
              </div>
            </ResourceBody>
          </Panel>
        )}
        {detailsOpen && <Modal title={`Settlement & delivery · ${transactionReference || requestReference}`} subtitle="Check the latest security delivery, cash collateral and release status." onClose={() => setDetailsOpen(false)}>{settlementDetails}</Modal>}
      </LiveGate>
    </WorkPage>
  )
}

/** InitialCash: approved request reference, exact CASH DTO and state prerequisites. */
export function CashCollateralPage({ modal = false, initialRequestReference, onClose } = {}) {
  const { requestReference: routeReference } = useParams()
  const navigate = useNavigate()
  const { mode, notify, refresh } = useApp()
  const requestQuery = useRemote(() => loans.list(0, 100), [], { enabled: mode === 'live' && !initialRequestReference })
  const [chosenReference, setChosenReference] = useState('')
  const requestReference = initialRequestReference || routeReference || chosenReference
  const contractQuery = useRemote(() => loans.contract(requestReference), [requestReference], { enabled: mode === 'live' && Boolean(requestReference) })
  const snapshot = contractQuery.data?.contractSnapshot
  const transactionReference = contractQuery.data?.transactionReference
  const settlementQuery = useRemote(() => contracts.settlement(transactionReference), [transactionReference], { enabled: mode === 'live' && Boolean(transactionReference) })
  const [form, setForm] = useState({ instructionReference: newReference('CASH'), amount: '', currency: '', collateralType: 'CASH' })
  const [formOpen, setFormOpen] = useState(false)
  const [error, setError] = useState('')
  const [dialog, setDialog] = useState(null)
  const [busy, setBusy] = useState(false)

  const currency = snapshot?.settlementCurrency || ''
  const status = snapshot?.contractStatus

  const cashInstructionForm = (
    <form className="resource-form" onSubmit={prepare}>
      <div className="form-grid">
        <Field name="instructionReference" label="Cash instruction reference" required value={form.instructionReference} readOnly hint="Generated automatically for this instruction." max={80} />
        <Field name="amount" label="CASH amount" required type="number" min="0.01" step="0.01" value={form.amount} onChange={value => setForm(current => ({ ...current, amount: value }))} hint={snapshot?.requiredCashCollateral ? `Required collateral: ${money(snapshot.requiredCashCollateral, currency)}.` : undefined} />
        <Field name="currency" label="Currency" value={currency} readOnly hint="Must equal contract settlementCurrency" />
        <Field name="collateralType" label="Collateral type" value="CASH" readOnly hint="Backend currently only supports CASH" />
      </div>
      <FormMessage error={error} />
      <div className="form-actions">
        <Button disabled={busy || !['APPROVED', 'PENDING_SETTLEMENT'].includes(status)} type="submit" icon={ShieldCheck}>Review cash instruction</Button>
      </div>
    </form>
  )

  const collateralDetails = (
    <>
      <DetailGrid data={contractQuery.data} fields={['transactionReference', 'requestReference', 'receivedAt']} />
      {snapshot && <DetailGrid data={snapshot} fields={SNAPSHOT_FIELDS} />}
      <ResourceBody query={settlementQuery}>
        <h3 className="subsection-title">Security delivery status</h3>
        <DataTable rows={settlementQuery.data?.settlementInstructions || []} columns={[
          { key: 'instructionReference', label: 'Instruction' },
          { key: 'instructionType', label: 'Type' },
          { key: 'quantity', label: 'Quantity', render: number },
          { key: 'status', label: 'Status' },
          { key: 'confirmedAt', label: 'Confirmed', render: stamp },
        ]} emptyLabel="No security delivery instructions have been returned." />
        <h3 className="subsection-title">Cash collateral instructions</h3>
        <DataTable rows={settlementQuery.data?.collateralInstructions || []} columns={[
          { key: 'instructionReference', label: 'Instruction' },
          { key: 'amount', label: 'Amount', render: value => money(value, currency) },
          { key: 'currency', label: 'CCY' },
          { key: 'collateralType', label: 'Type' },
          { key: 'status', label: 'Status' },
          { key: 'confirmedAt', label: 'Confirmed', render: stamp },
        ]} emptyLabel="No cash collateral instructions have been returned." />
      </ResourceBody>
    </>
  )

  function chooseRequest(reference) {
    if (routeReference) navigate(`/collateral/${encodeURIComponent(reference)}`)
    else setChosenReference(reference)
  }

  function prepare(event) {
    event.preventDefault()
    setError('')
    if (!['APPROVED', 'PENDING_SETTLEMENT'].includes(status)) {
      setError('Only APPROVED and PENDING_SETTLEMENT contracts accept initial CASH collateral.')
      return
    }
    if (!/^[A-Za-z0-9._:-]{1,80}$/.test(form.instructionReference) || !(Number(form.amount) > 0) || !currency) {
      setError('Enter a valid instruction reference and positive amount with a contract currency.')
      return
    }
    const body = { instructionReference: form.instructionReference, amount: Number(form.amount), currency, collateralType: 'CASH' }
    setDialog({
      title: 'Post initial CASH collateral',
      message: 'This submits a CASH instruction for an approved loan, not a confirmed bank/depository settlement. Custodian processing and Kafka projection follow.',
      subject: `${requestReference} · ${currency} ${form.amount}`,
      confirmText: 'Submit cash instruction',
      execute: async () => {
        setBusy(true)
        try {
          const result = await loans.cash(requestReference, body)
          notify(`CASH instruction ${result.instructionReference} submitted`, 'success')
          refresh()
          contractQuery.reload()
          settlementQuery.reload()
          setForm({ instructionReference: newReference('CASH'), amount: '', currency: '', collateralType: 'CASH' })
          return result
        } finally {
          setBusy(false)
        }
      },
    })
  }

  if (modal) {
    return (
      <>
        <Modal title="Initial cash collateral" subtitle="Review this loan’s terms and send a CASH collateral instruction for Custodian processing." onClose={onClose}>
          <LiveGate>
            <ResourceBody query={contractQuery}>
              {contractQuery.data && (
                <>
                  <div className="table-actions settlement-check-actions">
                    <span>Review the latest contract, delivery and collateral information.</span>
                    <Button variant="outline" icon={RefreshCw} onClick={() => { contractQuery.reload(); settlementQuery.reload() }}>Refresh details</Button>
                  </div>
                  {collateralDetails}
                  <Panel title="Send initial CASH collateral" icon={Banknote}>
                    <p className="field-hint">Submitting the instruction does not confirm cash settlement. The Custodian processes the transfer and updates its status.</p>
                    {cashInstructionForm}
                  </Panel>
                </>
              )}
            </ResourceBody>
          </LiveGate>
        </Modal>
        {dialog && <ConfirmDialog config={dialog} onClose={() => setDialog(null)} />}
      </>
    )
  }

  return (
    <WorkPage
      title="Initial Cash Collateral"
      subtitle="Provide the initial cash backing for a Custodian-approved lending transaction."
      stats={[
        { label: 'Contract', value: contractQuery.data?.transactionReference || '—', detail: 'From request projection' },
        { label: 'Status', value: status || '—', detail: 'APPROVED / PENDING_SETTLEMENT required' },
        { label: 'Required', value: money(snapshot?.requiredCashCollateral, currency || 'INR'), detail: 'Custodian valuation' },
        { label: 'Currency', value: currency || '—', detail: 'Must match contract' },
      ]}
      fix="Borrower COLLATERAL_INSTRUCTION → Custodian settlement"
      guide={[
        'Select the approved Borrower request, not the transaction reference.',
        'Only CASH collateral is currently supported; currency must match contract.',
        'A unique instructionReference is required. Confirmation remains Custodian-controlled.',
      ]}
    >
      <LiveGate>
        <Panel title="Select approved loan" icon={FileText}>
          <ResourceBody query={requestQuery}>
            <div className="field">
              <label htmlFor="cash-loan-ref">Loan request reference</label>
              <select id="cash-loan-ref" value={requestReference} onChange={event => chooseRequest(event.target.value)}>
                <option value="">Select a request...</option>
                {(requestQuery.data?.content || []).filter(request => request.status === 'APPROVED').map(request => (
                  <option key={request.requestReference} value={request.requestReference}>
                    {request.requestReference} · {request.securityIsin}
                  </option>
                ))}
              </select>
              <small>Loans outside the first 100 requests may be opened from their detail page.</small>
            </div>
          </ResourceBody>
        </Panel>
        {requestReference && (
          <Panel title="CASH collateral instruction" icon={Banknote} actions={<Button icon={ShieldCheck} disabled={!['APPROVED', 'PENDING_SETTLEMENT'].includes(status)} onClick={() => setFormOpen(true)}>New instruction</Button>}>
          <ResourceBody query={contractQuery}>
              {snapshot && collateralDetails}
              {snapshot && formOpen && (
                <Modal title="Post initial CASH collateral" subtitle="Submit a CASH instruction for Custodian processing." onClose={() => setFormOpen(false)}>
                  {cashInstructionForm}
                </Modal>
              )}
            </ResourceBody>
          </Panel>
        )}
      </LiveGate>
      {dialog && <ConfirmDialog config={dialog} onClose={() => setDialog(null)} />}
    </WorkPage>
  )
}
