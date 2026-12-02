import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ClipboardList, Plus, RefreshCw } from 'lucide-react'
import { Button, DataTable, Pagination, Panel, StatusBadge } from '../../components/UI'
import { LiveGate, ResourceBody, WorkPage } from '../../components/Work'
import { useApp } from '../../hooks/useApp'
import { useRemote } from '../../hooks/useRemote'
import { loans } from '../../api/loans'
import { locates } from '../../api/locates'
import { number, stamp } from '../../utils/format'
import { NewLocatePage } from '../Locates'
import { NewRequestPage } from './NewRequestPage'

export function RequestsPage() {
  const { mode } = useApp()
  const [page, setPage] = useState(0)
  const [formOpen, setFormOpen] = useState(null)
  const query = useRemote(() => loans.list(page, 20), [page], { enabled: mode === 'live' })
  const locateQuery = useRemote(() => locates.list(), [], { enabled: mode === 'live' })
  const data = query.data
  const rows = data?.content || []
  const locateRows = locateQuery.data || []

  function completeSubmission() {
    query.reload()
    locateQuery.reload()
    setFormOpen(null)
  }

  return (
    <>
      <WorkPage
        title="Borrow Requests & Locates"
        subtitle="Track locate availability requests and securities borrowing instructions together."
        stats={[
          { label: 'Loan requests', value: data?.totalElements ?? '—', detail: 'Server PageResponse' },
          { label: 'Loans awaiting decision', value: data ? rows.filter(row => row.status === 'PENDING').length : '—', detail: 'Current page' },
          { label: 'Locate requests', value: locateQuery.data?.length ?? '—', detail: 'Borrower-scoped records' },
          { label: 'Locates pending review', value: locateQuery.data ? locateRows.filter(row => row.status === 'PENDING').length : '—', detail: 'Custodian decision pending' },
        ]}
        guide={[
          'Locate approval confirms availability and does not reserve shares.',
          'An approved locate can be linked to a matching loan request.',
          'Loan approval and inventory reservation are handled by the Custodian.',
          'Submission delivery and final decision are separate statuses.',
        ]}
        fix="Locate request → Custodian review → loan request"
        footer="A locate is an availability check only. A loan request is not a confirmed securities transfer until the Custodian approves it and downstream settlement completes."
      >
        <LiveGate>
          <Panel
            title="My locate requests"
            actions={(
              <div className="table-actions">
                <Button variant="outline" icon={RefreshCw} onClick={locateQuery.reload} aria-label="Refresh locate requests" />
                <Button icon={Plus} onClick={() => setFormOpen('locate')}>New locate</Button>
              </div>
            )}
          >
            <ResourceBody query={locateQuery} empty={!locateRows.length} emptyText="No locate requests have been submitted.">
              <DataTable
                keyField="locateReference"
                rows={locateRows}
                columns={[
                  { key: 'locateReference', label: 'Locate reference', render: value => <Link className="record-link" to={`/locates/${encodeURIComponent(value)}`}>{value}</Link> },
                  { key: 'mslaReference', label: 'MSLA' },
                  { key: 'securityIsin', label: 'Security' },
                  { key: 'quantity', label: 'Requested', render: number },
                  { key: 'approvedQuantity', label: 'Approved', render: number },
                  { key: 'status', label: 'Status', render: value => <StatusBadge value={value} /> },
                  { key: 'requestTime', label: 'Requested', render: stamp },
                  { key: 'expiryTime', label: 'Valid until', render: value => value ? stamp(value) : 'No expiry' },
                ]}
              />
            </ResourceBody>
          </Panel>

          <Panel
            title="My loan requests"
            icon={ClipboardList}
            actions={(
              <div className="table-actions">
                <Button variant="outline" icon={RefreshCw} onClick={query.reload} aria-label="Refresh loan requests" />
                <Button icon={Plus} onClick={() => setFormOpen('loan')}>New loan request</Button>
              </div>
            )}
            subtitle="GET /api/loan-requests · page numbers are zero-based"
          >
            <ResourceBody query={query} empty={!rows.length} emptyText="No real loan requests found for this identity.">
              <DataTable
                keyField="requestReference"
                rows={rows}
                columns={[
                  {
                    key: 'requestReference',
                    label: 'Request ID',
                    render: value => <Link className="record-link" to={`/requests/${encodeURIComponent(value)}`}>{value}</Link>,
                  },
                  { key: 'mslaReference', label: 'MSLA' },
                  { key: 'securityIsin', label: 'ISIN' },
                  { key: 'quantity', label: 'Qty', render: number },
                  { key: 'requestedSettlementDate', label: 'Settle' },
                  { key: 'submissionStatus', label: 'Delivery', render: value => <StatusBadge value={value} /> },
                  { key: 'status', label: 'Decision' },
                  { key: 'requestedAt', label: 'Requested', render: stamp },
                ]}
              />
              <Pagination
                page={data?.page ?? page}
                size={data?.size ?? 20}
                totalPages={data?.totalPages ?? 0}
                totalElements={data?.totalElements ?? 0}
                onPage={setPage}
              />
            </ResourceBody>
          </Panel>
        </LiveGate>
      </WorkPage>
      {formOpen === 'locate' && <NewLocatePage modal onClose={() => setFormOpen(null)} onComplete={completeSubmission} />}
      {formOpen === 'loan' && <NewRequestPage modal onClose={() => setFormOpen(null)} onComplete={completeSubmission} />}
    </>
  )
}
