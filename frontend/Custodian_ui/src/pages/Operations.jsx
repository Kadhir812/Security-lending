import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Activity, AlertTriangle, ArrowRight, BadgeCheck, Check, CheckCircle2, Clock3, CreditCard, FileCheck2, History, ListRestart, Plus, RefreshCw, Search, ShieldCheck, Wallet, XCircle } from 'lucide-react'
import { useApp } from '../hooks/useApp'
import { useRemote } from '../hooks/useRemote'
import { closure, creditLimits, loanRequests, marginCalls, payments, recalls, settlements } from '../api/resources'
import { ApiState, Button, ConfirmDialog, DataTable, DetailGrid, Field, FooterNote, KpiStrip, Lifecycle, PageHeading, Panel, SideGuide, StatusBadge, DemoTag } from '../components/UI'
import { auditEvents } from '../mock/dashboard'
import { display, stamp, titleCase } from '../utils/format'
import { newReference } from '../api/client'

const pageConfigs = {
  settlement: { title: 'Settlement Operations', subtitle: 'Monitor Borrower cash instructions, initial securities delivery and return/release settlement progress.', fix: 'U2 initial securities settlement confirmation', help: ['Inspect the actual contract progress and its CASH and securities instruction statuses.','Full required CASH must be settled before securities delivery can be confirmed.','Record each received cash transfer or completed securities movement once; the service updates contract and settlement tables.'] },
  margin: {title:'Margin Calls & MTM',subtitle:'Evaluate exposure, initiate idempotent mark-to-market runs and review actual margin-call shortfalls.',fix:'Intraday MTM & cash top-ups',help:['MTM requires a unique Idempotency-Key header and may complete asynchronously.','Evaluate and MTM are distinct server operations; neither value is calculated in this UI.','A shortfall, due time and outstanding value are authoritative only when returned by the service.']},
  recalls: {title:'Recalls & Returns',subtitle:'Issue T+1-aligned recall notices, review Borrower return progress and monitor custodian confirmations.',fix:'Recall notice & FIX f security status',help:['Recall reference is supplied by the authorized operator and must be unique.','Quantity must be positive and not exceed the backend-validated outstanding position.','The due timestamp should follow the agreement rule and settlement calendar; the backend decides eligibility.']},
  payments: {title:'Fees & Payments',subtitle:'View actual accrued lending charges, reconcile payment records and confirm or fail specific payment references.',fix:'Lending fees / payment reconciliation',help:['Fee schedules are configured under MSLAs; accruals and charges are calculated in the backend.','Use server-returned paymentReference values; never create payments in Custodian UI.','Payment confirm requires externalConfirmationReference. Payment failure requires reason.']},
  close: {title:'Contract Close',subtitle:'Finalize eligible returned contracts only after all settlement, fee, payment and collateral-release prerequisites pass.',fix:'Final return → collateral release → CLOSED',help:['Obtain a real transaction reference and verify returned contract status.','Every closing attempt needs a unique closureReference and a reason (maximum 500 characters).','The backend refuses closure while return, fees, payments or collateral instructions remain unsettled.']},
}
const labelMap = { settlement:'Settlement progress',margin:'Margin calls',recalls:'Recall notices',payments:'Payments and charges',close:'Closure readiness' }
const field = (name,opts={})=>({name,label:titleCase(name),...opts})
const dateField = (name)=>field(name,{type:'date',required:true})
function inferRows(data) { return Array.isArray(data) ? data : data?.content || [] }
function SettlementActions({transaction,refresh,data,cash=[],instructions=[]}) {
  const {notify,token}=useApp()
  const [busy,setBusy]=useState('')
  const [dialog,setDialog]=useState(null)
  const availableCash=Number(data?.confirmedCashCollateral||0)
  const requiredCash=Number(data?.requiredCashCollateral||0)
  const delivered=instructions.some(row=>row.instructionType==='SECURITY_DELIVERY'&&row.status==='SETTLED')
  async function run(reference,operation,body) {
    setBusy(reference)
    try { const result=await settlements[operation](transaction,body);notify(result.settlementStatus==='FAILED'?'Settlement failure recorded.':`${result.settlementStatus||'Settlement'} recorded. Tables refreshed.`,'success');refresh() }
    catch(error){notify(error.message,'danger')}
    finally{setBusy('')}
  }
  function confirmDelivery(){
    const pending=instructions.find(row=>row.instructionType==='SECURITY_DELIVERY'&&!['SETTLED','FAILED'].includes(row.status))
    const instructionReference=pending?.instructionReference||newReference('SECDEL')
    run(instructionReference,'securitiesConfirm',{instructionReference,confirmationReference:newReference('SECCONF')})
  }
  function confirmRow(row){
    const operation=row.instructionType==='SECURITY_RETURN'?'returnConfirm':'releaseConfirm'
    run(row.instructionReference,operation,{instructionReference:row.instructionReference,confirmationReference:newReference('SETTLECONF')})
  }
  function failRow(row){
    const isReturn=row.instructionType==='SECURITY_RETURN'
    setDialog({title:isReturn?'Record return settlement failure':'Record collateral release failure',message:'Enter the service reconciliation reason for this instruction. The backend will update the instruction and publish its new status.',subject:display(row.instructionReference,'instructionReference'),danger:true,confirmText:'Record failure',fields:[field('failureReason',{required:true,max:500,multiline:true})],execute:async values=>{const operation=isReturn?'returnFail':'releaseFail';const result=await settlements[operation](transaction,{instructionReference:row.instructionReference,failureReason:values.failureReason});notify(`Settlement ${result.settlementStatus||'failure'} recorded.`,'success');refresh();return result}})
  }
  const cashActions=row=>row.status==='PENDING'?<Button variant="approve" icon={CheckCircle2} disabled={!!busy} busy={busy===row.instructionReference} onClick={()=>run(row.instructionReference,'cashConfirm',{instructionReference:row.instructionReference,confirmationReference:newReference('CASHCONF')})}>Confirm received</Button>:null
  const instructionActions=row=>{
    if(row.instructionType==='SECURITY_DELIVERY'||!['PENDING','PROCESSING'].includes(row.status))return null
    return <div className="table-actions"><Button variant="approve" icon={CheckCircle2} disabled={!!busy} busy={busy===row.instructionReference} onClick={()=>confirmRow(row)}>{row.instructionType==='SECURITY_RETURN'?'Confirm returned':'Confirm released'}</Button><Button variant="reject" disabled={!!busy} onClick={()=>failRow(row)}>Fail</Button></div>
  }
  return <>
    <Panel title="Cash collateral instructions" subtitle="Record the received funds. The status and posted amount update in this table and the contract." >
      <DataTable rows={cash} columns={['instructionReference','collateralType','amount','currency','status','postedAt'].map(k=>({key:k,label:titleCase(k)}))} actions={cashActions}/>
    </Panel>
    <Panel title="Securities and settlement instructions" subtitle="Confirm securities movements and final collateral payouts here. A final CASH release accrues any rebate when confirmed; amount is the total collateral plus rebate." actions={<Button icon={CheckCircle2} variant="approve" disabled={!!busy||delivered||availableCash<requiredCash||!requiredCash} busy={!!busy&&busy.startsWith('SECDEL')} onClick={confirmDelivery}>{delivered?'Securities delivery confirmed':'Confirm securities delivery'}</Button>}>
      <DataTable rows={instructions} columns={['instructionReference','instructionType','status','securityIsin','quantity','collateralAmount','rebateAmount','amount','currency','settledAt'].map(k=>({key:k,label:k==='amount'?'Total amount':k==='collateralAmount'?'Collateral amount':k==='rebateAmount'?'Rebate amount':titleCase(k)}))} actions={instructionActions}/>
    </Panel>
    {dialog&&<ConfirmDialog config={dialog} onClose={()=>setDialog(null)}/>}
  </>
}
function SettlementModule({transaction}){
  const {token}=useApp()
  const {data,loading,error,reload}=useRemote(()=>settlements.get(transaction),[transaction],{enabled:!!transaction})
  const instructions=data?.settlementInstructions||[],cash=data?.collateralInstructions||[]
  return <><Panel title="Live settlement progress" actions={<Button icon={RefreshCw} onClick={reload} variant="ghost">Refresh</Button>}><ApiState token={token} loading={loading} error={error} reload={reload} empty={!data}>{data?.demoSameDaySettlement&&<div className="simulation-banner">DEMO MODE — settlement paperwork keeps its T+1 date; generated local confirmations can complete the lifecycle immediately.</div>}<DetailGrid data={data} fields={['transactionReference','contractStatus','quantity','deliveredQuantity','outstandingQuantity','requiredCashCollateral','confirmedCashCollateral','lenderCashBalance','lenderRestrictedBalance','lenderAvailableBalance']}/>{data&&<Lifecycle current={data.contractStatus} settlementInstructions={instructions}/>}</ApiState></Panel><SettlementActions transaction={transaction} refresh={reload} data={data} cash={cash} instructions={instructions}/></>
}function MarginModule({transaction}) {
  const {token,notify}=useApp();const [busy,setBusy]=useState('');const [result,setResult]=useState(null);const [dialog,setDialog]=useState(null)
  const {data,loading,error,reload}=useRemote(()=>marginCalls.list(transaction),[transaction],{enabled:!!transaction});const rows=inferRows(data)
  async function run(operation){setBusy(operation);try{const response=operation==='mtm'?await marginCalls.mtm(transaction):await marginCalls.evaluate(transaction);setResult(response);notify(`Margin evaluation returned: ${response.status||'response received'}`,'success');reload()}catch(e){notify(e.message,'danger');throw e}finally{setBusy('')}}
  return <><Panel title="Mark-to-market controls" subtitle="MTM posts with a unique Idempotency-Key; this action is never auto-retried."><div className="action-bar"><Button disabled={!token||!transaction||!!busy} busy={busy==='mtm'} icon={Activity} onClick={()=>setDialog({title:'Run Mark-to-Market (MTM)',message:'Request a single idempotent server MTM run for this actual contract. The service owns price snapshots and margin calculations. Do not resubmit until you refresh its outcome.',subject:display(transaction,'transactionReference'),confirmText:'Initiate MTM',execute:async()=>{await run('mtm')}})}>Run MTM</Button><Button disabled={!token||!transaction||!!busy} busy={busy==='evaluate'} icon={RefreshCw} variant="outline" onClick={()=>run('evaluate')}>Evaluate margin</Button></div><div className="info-banner">Idempotency-Key is generated per explicit MTM run. An unknown outcome must be reconciled before another submission.</div></Panel>{result&&<Panel title="Returned calculation outcome"><DetailGrid data={result}/></Panel>}<Panel title="Margin calls — live service" actions={<Button variant="ghost" icon={RefreshCw} onClick={reload}>Refresh</Button>}><ApiState token={token} loading={loading} error={error} reload={reload} empty={!rows.length} emptyText="No margin calls returned for this contract. Select a real transaction reference to inspect or evaluate."><DataTable rows={rows} columns={['marginCallReference','requiredCollateral','currentCollateral','shortfallAmount','outstandingAmount','status','dueAt'].map(k=>({key:k,label:titleCase(k)}))}/></ApiState></Panel>{dialog&&<ConfirmDialog config={dialog} onClose={()=>setDialog(null)}/>}</>
}
function RecallModule({transaction}){
  const {token,notify}=useApp();const [form,setForm]=useState(()=>({recallReference:'',quantity:'',dueAt:'',reason:''}));const [busy,setBusy]=useState(false);const [response,setResponse]=useState(null)
  const {data,loading,error,reload}=useRemote(()=>recalls.list(transaction),[transaction],{enabled:!!transaction})
  async function submit(event){event.preventDefault();setBusy(true);try{const result=await recalls.create(transaction,{recallReference:form.recallReference,quantity:Number(form.quantity),dueAt:new Date(form.dueAt).toISOString(),reason:form.reason});setResponse(result);notify('Recall submitted; monitor the returned business status.','success');setForm(current=>({...current,recallReference:'',quantity:'',dueAt:'',reason:''}));reload()}catch(e){notify(e.message,'danger')}finally{setBusy(false)}}
  return <><Panel title="Issue a recall notice" subtitle="A recall requires the entire DTO: recallReference, positive quantity, dueAt (UTC ISO timestamp) and reason."><form className="resource-form" onSubmit={submit}><div className="form-grid">{[field('recallReference',{required:true,max:80,hint:'Enter a unique reference supplied by the authorized operator.'}),field('quantity',{required:true,type:'number',min:1,step:1}),field('dueAt',{required:true,type:'datetime-local',hint:'Enter local time; submitted as an ISO instant.'}),field('reason',{required:true,max:500,multiline:true})].map(f=><Field key={f.name} {...f} value={form[f.name]} onChange={value=>setForm(v=>({...v,[f.name]:value}))}/>)}</div><div className="form-actions"><Button type="submit" icon={ListRestart} busy={busy} disabled={!token||!transaction}>Create recall notice</Button></div></form></Panel>{response&&<Panel title="Service recall outcome"><DetailGrid data={response}/></Panel>}<Panel title="Actual recall activity" actions={<Button icon={RefreshCw} variant="ghost" onClick={reload}>Refresh</Button>}><ApiState token={token} loading={loading} error={error} reload={reload}><DataTable rows={inferRows(data)} columns={['recallReference','quantity','dueAt','reason','status','createdAt'].map(k=>({key:k,label:titleCase(k)}))}/></ApiState></Panel><div className="info-banner">Borrower sends securities return instructions. Record each returned or released instruction under Settlement Operations after the movement is confirmed.</div></>
}
function PaymentModule({transaction}){
  const {token,notify,demoSimulations,setDemoSimulations}=useApp();const [dialog,setDialog]=useState(null);const [dates,setDates]=useState({from:'',to:''});const [busy,setBusy]=useState('');const [response,setResponse]=useState(null)
  const charges=useRemote(()=>payments.charges(transaction),[transaction],{enabled:!!transaction}),rebates=useRemote(()=>payments.rebateCharges(transaction),[transaction],{enabled:!!transaction}),history=useRemote(()=>payments.list(transaction),[transaction],{enabled:!!transaction})
  const rows=inferRows(history.data)
  function takeAction(payment,kind){const ref=payment.paymentReference;if(!ref){notify('This payment record does not contain paymentReference.','danger');return}setDialog({title:kind==='confirm'?'Confirm fee payment':'Fail fee payment',message:kind==='confirm'?'Confirm the external payment reference for this actual payment. This updates the service-owned payment state.':'Record an explicit reconciliation failure reason for the selected payment.',subject:display(ref,'paymentReference'),danger:kind==='fail',simulation:true,fields:[kind==='confirm'?field('externalConfirmationReference',{required:true,defaultValue:newReference('PAYCONF'),readOnly:true,hint:'Generated simulation reference; this does not verify a bank transfer.'}):field('reason',{required:true,max:500,multiline:true})],execute:async values=>{const result=await (kind==='confirm'?payments.confirm(transaction,ref,values):payments.fail(transaction,ref,values));setResponse(result);notify('Payment status returned by service.','success');history.reload();return result}})}
  async function accrue(event,kind='fees'){event.preventDefault();setBusy(kind);try{const result=kind==='fees'?await payments.accrue(transaction,dates.from,dates.to):await payments.accrueRebates(transaction,dates.from,dates.to);setResponse(result);notify(`${kind==='fees'?'Lending fee':'CASH rebate'} accrual requested; inspect the returned result.`,'success');if(kind==='fees')charges.reload();else rebates.reload()}catch(e){notify(e.message,'danger')}finally{setBusy('')}}
  return <><Panel title="Accrue lending fees" subtitle="Date-scoped server calculation; Idempotency-Key attached for correction/reference deduplication."><form className="lookup-bar" onSubmit={accrue}>{['from','to'].map(k=><Field key={k} {...dateField(k)} value={dates[k]} onChange={v=>setDates(s=>({...s,[k]:v}))}/>)}<Button type="submit" icon={Activity} busy={busy} disabled={!token||!transaction}>Run accrual</Button></form></Panel>{response&&<Panel title="Most recent payment / accrual response"><DetailGrid data={response}/></Panel>}<Panel title="Backend-calculated charges" actions={<Button variant="ghost" icon={RefreshCw} onClick={charges.reload}>Refresh</Button>}><ApiState token={token} loading={charges.loading} error={charges.error} reload={charges.reload}><DataTable rows={inferRows(charges.data)} columns={['calculationResultReference','itemKey','amount','currency','status','accrualDate'].map(k=>({key:k,label:titleCase(k)}))}/></ApiState></Panel><Panel title="Payment reconciliation" actions={<Button variant="ghost" icon={RefreshCw} onClick={history.reload}>Refresh</Button>}><div className="simulation-banner">SIMULATION – demo only: payment confirm/fail use local simulated payment confirmation DTOs; they are not independent bank evidence.</div><label className="checkline"><input type="checkbox" checked={demoSimulations} onChange={e=>setDemoSimulations(e.target.checked)}/><span>Enable local payment reconciliation simulation for this session</span></label><ApiState token={token} loading={history.loading} error={history.error} reload={history.reload}><DataTable rows={rows} columns={['paymentReference','amount','currency','status','externalConfirmationReference','createdAt'].map(k=>({key:k,label:titleCase(k)}))} actions={row=><div className="table-actions"><Button variant="approve" disabled={!demoSimulations || ['CONFIRMED','FAILED','SETTLED'].includes(row.status)} onClick={()=>takeAction(row,'confirm')}>Confirm</Button><Button variant="reject" disabled={!demoSimulations || ['CONFIRMED','FAILED','SETTLED'].includes(row.status)} onClick={()=>takeAction(row,'fail')}>Fail</Button></div>}/></ApiState></Panel>{dialog&&<ConfirmDialog config={dialog} onClose={()=>setDialog(null)}/>}</>
}
function CloseModule({transaction}) {
  const {notify,token}=useApp()
  const [form,setForm]=useState(()=>({closureReference:newReference('CLOSE'),reason:''}))
  const [dialog,setDialog]=useState(null)
  const [outcome,setOutcome]=useState(null)
  const [reviewError,setReviewError]=useState('')
  const {data,loading,error,reload}=useRemote(()=>settlements.get(transaction),[transaction],{enabled:!!transaction})
  function review(){
    if(!form.reason.trim()){setReviewError('Enter a closure reason before reviewing.');return}
    setReviewError('')
    setDialog({
      title:'Close securities lending contract',
      message:'This action requests a final, server-validated contract closure. Ensure the actual contract has completed securities return, payments and final collateral release.',
      subject:display(transaction,'transactionReference'),
      fields:[],
      danger:true,
      confirmText:'Request contract close',
      execute:async()=>{
        const result=await closure.close(transaction,form)
        setOutcome(result)
        setForm({closureReference:newReference('CLOSE'),reason:''})
        notify('Closure response: '+(result.contractStatus||result.status||'received'),'success')
        reload()
        return result
      },
    })
  }
  return <>
    <Panel title="Contract lifecycle & readiness" subtitle="The backend determines every prerequisite. The client cannot override a failed settlement gate.">
      <ApiState token={token} loading={loading} error={error} reload={reload}>
        <DetailGrid data={data} fields={['transactionReference','contractStatus','outstandingQuantity','requiredCashCollateral','confirmedCashCollateral']}/>
        <Lifecycle current={data?.contractStatus||'UNKNOWN'} settlementInstructions={data?.settlementInstructions||[]}/>
      </ApiState>
    </Panel>
    <Panel title="Submit closure request">
      <div className="resource-form">
        <div className="form-grid">
          <Field name="closureReference" label="Closure tracking reference" value={form.closureReference} readOnly hint="Generated automatically for this request."/>
          <Field name="reason" label="Closure reason" multiline required max={500} value={form.reason} onChange={v=>setForm(s=>({...s,reason:v}))}/>
        </div>
        {reviewError&&<p className="form-error" role="alert">{reviewError}</p>}
        <div className="form-actions">
          <Button type="button" onClick={review} variant="danger" icon={FileCheck2} disabled={!transaction}>Review and close</Button>
          <small>Review opens a confirmation dialog. No request is sent until you confirm it.</small>
        </div>
      </div>
    </Panel>
    {outcome&&<Panel title="Returned closure outcome"><DetailGrid data={outcome}/></Panel>}
    {dialog&&<ConfirmDialog config={dialog} onClose={()=>setDialog(null)}/>}
  </>
}/** OperationsPage: shared contract lookup + fully functional per-resource workflows. */
export function OperationsPage({kind,embedded=false,contractReference=''}){
  const meta=pageConfigs[kind];const {token}=useApp();const [params,setParams]=useSearchParams();const transaction=embedded?contractReference:(params.get('transaction')||'');const [input,setInput]=useState(transaction);const requestsQ=useRemote(()=>loanRequests.list(0,100),[],{enabled:!embedded&&!!token});const contractOptions=(requestsQ.data?.content||[]).filter(row=>row.status==='APPROVED'&&row.transactionReference).map(row=>({value:row.transactionReference,label:`${display(row.transactionReference,'transactionReference')} · ${row.borrowerOrganizationReference} · ${row.securityIsin}`}))
  useEffect(()=>setInput(transaction),[transaction])
  if(embedded)return !transaction?<div className="empty-inline">Select a contract to use this workflow.</div>:kind==='settlement'?<SettlementModule transaction={transaction}/>:kind==='margin'?<MarginModule transaction={transaction}/>:kind==='recalls'?<RecallModule transaction={transaction}/>:kind==='payments'?<PaymentModule transaction={transaction}/>:<CloseModule transaction={transaction}/>
  return <div className="sub-page"><PageHeading eyebrow="CONTRACT OPERATIONS" title={meta.title} subtitle={meta.subtitle} action={<Link className="btn btn--outline" to="/contracts">All contracts <ArrowRight size={15}/></Link>}/><KpiStrip items={[{label:'Selected transaction',value:transaction?display(transaction,'transactionReference'):'None',detail:'Server-issued ID'},{label:'Workflow',value:labelMap[kind],detail:'Transaction-scoped operation'},{label:'Service data',value:token?'Live API':'No token',detail:'No demo financial values'},{label:'Operator scope',value:'CUSTODIAN',detail:'JWT enforced server-side'}]}/><div className="work-area"><div className="work-area__main"><Panel title="Contract lookup" subtitle="Choose an approved loan from the live request list."><form className="lookup-bar" onSubmit={event=>{event.preventDefault();setParams(input?{transaction:input.trim()}:{})}}><Field name="transactionReference" label="Approved loan contract" required value={input} onChange={setInput} options={contractOptions}/><Button icon={Search} type="submit" disabled={!input.trim()}>Load contract</Button></form></Panel>{!transaction?<div className="empty-inline operations-placeholder"><ShieldCheck size={28}/><strong>Choose a contract to begin</strong><p>Load an actual server-issued transaction reference from a successful Loan Request Review. Controls and tables for this operation will then become available.</p></div>:kind==='settlement'?<SettlementModule transaction={transaction}/>:kind==='margin'?<MarginModule transaction={transaction}/>:kind==='recalls'?<RecallModule transaction={transaction}/>:kind==='payments'?<PaymentModule transaction={transaction}/>:<CloseModule transaction={transaction}/>}</div><div className="work-area__side"><SideGuide title="Workflow rules" items={meta.help} fix={meta.fix} note="All state changes are service-authoritative, confirmed where required, and never retried automatically."/><div className="side-links"><strong>Contract workflows</strong>{[['Settlement','/settlement'],['Margin & MTM','/margin'],['Recalls & returns','/recalls'],['Fees & payments','/payments'],['Close contract','/close']].map(([name,path])=><Link key={path} to={`${path}${transaction?`?transaction=${encodeURIComponent(transaction)}`:''}`}>{name}<ArrowRight size={13}/></Link>)}</div></div></div><FooterNote>Simulation endpoints are explicitly marked demo-only and are not evidence of production settlement. Verify state by refreshing the actual transaction.</FooterNote></div>
}
/** AuditPage: real credit-history browser; unified timeline explicitly demo-only. */
export function AuditPage(){
  const {token,mode}=useApp();const [ref,setRef]=useState(''),[input,setInput]=useState('');const mslaList=useRemote(()=>mslas.list(0,100),[],{enabled:!!token});const mslaOptions=(mslaList.data?.content||[]).map(row=>({value:row.mslaReference,label:`${row.mslaReference} ? ${row.borrowerOrganizationReference} ? ${row.baseCurrency}`}))
  const {data,loading,error,reload}=useRemote(()=>creditLimits.history(ref),[ref],{enabled:!!ref})
  return <div className="sub-page"><PageHeading title="Audit / Activity Timeline" subtitle="Inspect the available authoritative credit-limit change history. An aggregated cross-service audit feed is not exposed yet." tags={mode==='demo'?<DemoTag/>:null}/><KpiStrip items={[{label:'Unified activity feed',value:'API PENDING',detail:'No general read endpoint'},{label:'History scope',value:ref||'Not selected',detail:'Credit limit per MSLA'},{label:'History records',value:ref&&token?inferRows(data).length:'—',detail:'Returned by backend'},{label:'Retention',value:'SERVER',detail:'No local audit reconstruction'}]}/><div className="work-area"><div className="work-area__main"><Panel title="Credit exposure / limit change history" subtitle="The authoritative available audit route is GET /api/credit-limits/{mslaReference}/history."><form className="lookup-bar" onSubmit={e=>{e.preventDefault();setRef(input.trim())}}><Field name="mslaReference" label="MSLA agreement" required value={input} onChange={setInput} options={mslaOptions}/><Button type="submit" icon={Search} disabled={!input.trim()||mslaList.loading}>Open history</Button></form>{ref&&<ApiState token={token} loading={loading} error={error} reload={reload}><DataTable rows={inferRows(data)} columns={['oldLimit','newLimit','reason','changedBy','changedAt'].map(key=>({key,label:titleCase(key)}))}/></ApiState>}</Panel><Panel title="Recent cross-workflow activity" actions={mode==='demo'&&<DemoTag/>}>{mode==='demo'?<div className="activity-timeline">{auditEvents.map((x,i)=><div className="activity-event" key={i}><span className={`activity-event__dot activity-event__dot--${x.tone}`}/><time>{x.time}</time><div><strong>{x.title}</strong><p>{x.detail}</p></div></div>)}</div>:<div className="empty-inline">No unified audit/activity REST endpoint exists. No simulated events are shown in Live mode.</div>}</Panel></div><div className="work-area__side"><SideGuide title="Audit source rules" items={['History must be tied to a real MSLA in your authenticated scope.','Credit-limit history includes old/new limit, reason, actor identifier and change timestamp.','Kafka message logs, activity feed and global history are not exposed through an authorized REST query.']} fix="Versioned credit history & immutable service audit" note="A future read-only /api/audit or activities endpoint is needed for the full timeline."/></div></div><FooterNote>Illustrative activity is never represented as a live audit record. Backend histories are read-only.</FooterNote></div>
}
