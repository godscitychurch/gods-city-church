import { useState } from 'react'
import * as api from '@api'
import logo from '../assets/logo.png'
import { CHURCH, EXPENSES, GIVING, METHODS, MONTHS, SUPPORT, WELFARE, day, memberNo, money, month, monthStart, no, today } from '../words.js'
import { BranchField, branchName, Choose, Confirm, Dialog, DownloadButton, Empty, Field, Filters, Loading, PersonPicker, PrintButton, PrintHead, Problem, Tabs, search, useLoad, useSave } from '../ui.jsx'

const BOOKS = {
  giving: { title: 'Tithes and giving', add: 'Record a payment', names: GIVING, yearly: 'tithe', yearTitle: 'Tithes by month' },
  welfare: { title: 'Welfare', add: 'Record welfare', names: WELFARE, yearly: 'welfare', yearTitle: 'Contributions by month' },
  expenses: { title: 'Expenses', add: 'Record an expense' },
}
const kindOf = (book, r) => book === 'expenses' ? r.category : book === 'welfare' && r.kind === 'support' ? `Support: ${SUPPORT[r.category]}` : BOOKS[book].names[r.kind]

export default function Money({ book, may, branch, branches }) {
  const change = may(book, 2), undo = may('cancel', 2), b = BOOKS[book], at = branch?.id ?? null
  const [tab, setTab] = useState('list'), [from, setFrom] = useState(monthStart()), [to, setTo] = useState(today()), [kind, setKind] = useState(''), [text, setText] = useState(''), [add, setAdd] = useState(false), [receipt, setReceipt] = useState(null), [cancel, setCancel] = useState(null)
  const people = useLoad(() => api.people(at)), staff = useLoad(api.staffNames), load = useLoad(() => from && to ? api.entries(book, at, from, to) : [], [book, from, to]), balance = useLoad(() => book === 'welfare' ? api.welfareBalance(at) : null, [book])
  const name = r => people.data?.find(p => p.id === r.member_id)?.name || r.person_name || 'No name', by = id => staff.data?.find(s => s.id === id)?.full_name || ''
  const rows = search((load.data || []).map(r => ({ ...r, name: name(r) })), text).filter(r => !kind || (book === 'expenses' ? r.category : r.kind) === kind), live = rows.filter(r => !r.cancelled_at)
  const sum = f => live.filter(f).reduce((a, r) => a + Math.round(r.amount * 100), 0) / 100
  const after = () => { load.reload(); balance.reload() }
  return <><div className="top"><h1>{b.title}</h1>{change && <button onClick={() => setAdd(true)}>{b.add}</button>}</div>
    {b.yearly && <Tabs tabs={{ list: 'All records', year: b.yearTitle }} value={tab} onChange={setTab} />}
    {tab === 'year' ? <Year at={at} source={b.yearly} title={b.yearTitle} place={branch ? branch.name : 'All branches'} /> : <>
      <PrintHead>{branch ? branch.name : 'All branches'}: {b.title}, {day(from)} to {day(to)}</PrintHead>
      <div className="figures">{book === 'welfare' ? <><div><div className="big">{balance.data == null ? '…' : money(balance.data)}</div><span>in the welfare fund now</span></div><div><div className="big">{money(sum(r => r.kind === 'contribution'))}</div><span>contributed in these dates</span></div><div><div className="big">{money(sum(r => r.kind === 'support'))}</div><span>given out in these dates</span></div></>
        : <div><div className="big">{money(sum(() => true))}</div><span>{book === 'giving' ? 'received' : 'spent'} in these dates</span></div>}</div>
      <Filters used={kind ? 1 : 0} search={<Field label="Find"><input value={text} onChange={e => setText(e.target.value)} placeholder="Name" /></Field>}><Field label="From"><input type="date" value={from} max={to} onChange={e => setFrom(e.target.value)} /></Field><Field label="To"><input type="date" value={to} min={from} onChange={e => setTo(e.target.value)} /></Field>
        <Field label="Type"><Choose blank="All types" value={kind} onChange={e => setKind(e.target.value)} options={book === 'expenses' ? EXPENSES : b.names} /></Field></Filters>
      {!load.data ? <Loading load={load} /> : !rows.length ? <Empty>Nothing recorded in these dates.</Empty> : <table className="stack"><thead><tr><th>Name</th><th>For</th><th>Date</th><th>Recorded by</th><th className="n">Amount</th><th className="noprint" /></tr></thead><tbody>
        {rows.map(r => <tr key={r.id} className={r.cancelled_at ? 'off' : ''}><td data-phone="first"><b>{r.name}</b> <small className="quiet no">{no(book, r)}</small></td><td>{kindOf(book, r)}{r.for_month && `, ${month(r.for_month)}`}</td><td>{day(r.paid_on)}<small className="quiet"> {METHODS[r.method]}</small></td><td data-phone="hide">{by(r.recorded_by)}</td><td className="n" data-phone="second">{money(r.amount)}</td>
          <td className="full noprint">{r.cancelled_at ? <small>Cancelled: {r.cancel_reason}</small> : <><button className="link" onClick={() => setReceipt(r)}>{book === 'giving' || r.kind === 'contribution' ? 'Receipt' : 'Voucher'}</button>{undo && <button className="link" onClick={() => setCancel(r)}>Cancel</button>}</>}</td></tr>)}</tbody></table>}
      <div className="actions"><PrintButton>Print this list</PrintButton><DownloadButton name={book} rows={() => [['Number', 'Branch', 'Date', 'Name', 'For', 'Month', 'Method', 'Reference', 'Amount', 'Recorded by', 'Note', 'Cancelled'], ...rows.map(r => [no(book, r), branchName(branches, r.branch_id), r.paid_on, r.name, kindOf(book, r), r.for_month ? month(r.for_month) : '', METHODS[r.method], r.reference, r.amount, by(r.recorded_by), r.note, r.cancelled_at ? r.cancel_reason : ''])]} /></div></>}
    {add && <Entry book={book} people={(people.data || []).filter(p => p.status !== 'deceased' || book === 'welfare')} branch={branch} branches={branches} onClose={() => setAdd(false)} onSaved={r => { setAdd(false); after(); setReceipt({ ...r, name: name(r) }) }} />}
    {receipt && <Receipt book={book} r={receipt} place={branches.find(x => x.id === receipt.branch_id)} by={by(receipt.recorded_by)} onClose={() => setReceipt(null)} />}
    {cancel && <Confirm title={`Cancel ${no(book, cancel)}`} yes="Cancel this record" ask="Reason" onClose={() => setCancel(null)} onYes={async reason => { await api.cancelEntry(book, cancel.id, reason); after() }}>{money(cancel.amount)} for {cancel.name} will no longer count. The record stays in the list, marked as cancelled.</Confirm>}</>
}

function Entry({ book, people, branch, branches, onClose, onSaved }) {
  const [f, setF] = useState({ branch_id: branch?.id || '', kind: book === 'giving' ? 'tithe' : 'contribution', category: '', member_id: null, person_name: '', amount: '', paid_on: today(), for_month: today().slice(0, 7), method: 'cash', reference: '', note: '' }), save = useSave()
  const bind = k => ({ value: f[k], onChange: e => setF({ ...f, [k]: e.target.value }) })
  const monthly = f.kind === 'tithe' && book === 'giving' || f.kind === 'contribution' && book === 'welfare', support = book === 'welfare' && f.kind === 'support', needs = book === 'giving' && f.kind === 'tithe'
  const balance = useLoad(() => support && f.branch_id ? api.welfareBalance(f.branch_id) : null, [support, f.branch_id]).data
  const submit = e => {
    e.preventDefault()
    if (needs && !f.member_id) return save.setError('Choose the member who paid. Tap their name in the list.')
    if (book === 'welfare' && !f.member_id && !f.person_name.trim()) return save.setError('Choose the member, or write the person’s name.')
    const row = { branch_id: f.branch_id, member_id: f.member_id, person_name: f.member_id ? '' : f.person_name.trim(), amount: Number(f.amount), paid_on: f.paid_on, method: f.method, reference: f.reference.trim(), note: f.note.trim() }
    if (book === 'expenses') { delete row.member_id; row.category = f.category } else { row.kind = f.kind; row.for_month = monthly ? f.for_month + '-01' : null }
    if (book === 'welfare') row.category = support ? f.category : ''
    save.run(async () => onSaved(await api.addEntry(book, row)))
  }
  return <Dialog wide title={BOOKS[book].add} onClose={onClose}><form onSubmit={submit}><div className="form">
    <BranchField {...{ branch, branches }} value={f.branch_id} onChange={v => setF({ ...f, branch_id: v, member_id: null })} />{book === 'expenses' ? <><Field label="What it was for"><Choose {...bind('category')} blank="Choose" required options={EXPENSES} /></Field><Field label="Paid to"><input {...bind('person_name')} required /></Field></>
      : <><Field label="Type"><Choose {...bind('kind')} options={BOOKS[book].names} /></Field>{support && <Field label="Reason"><Choose {...bind('category')} blank="Choose" required options={SUPPORT} /></Field>}
        <PersonPicker people={people.filter(p => p.branch_id === f.branch_id)} value={f.member_id} onChange={v => setF({ ...f, member_id: v })} label={support ? 'Member who received it' : needs ? 'Member' : 'Member, if known'} />
        {!needs && !f.member_id && <Field label="Or write a name" hint={book === 'giving' ? 'Leave both empty for the general offering.' : ''}><input {...bind('person_name')} /></Field>}</>}
    <Field label="Amount (GH₵)"><input type="number" inputMode="decimal" min="0.01" step="0.01" max="9999999" {...bind('amount')} required /></Field>
    {monthly && <Field label="For the month of"><MonthPick value={f.for_month} onChange={v => setF({ ...f, for_month: v })} /></Field>}
    <Field label="Date paid"><input type="date" max={today()} {...bind('paid_on')} required /></Field><Field label="Paid by"><Choose {...bind('method')} options={METHODS} /></Field>
    {f.method !== 'cash' && <Field label="Transaction or cheque number"><input {...bind('reference')} /></Field>}<Field label="Note" wide><input {...bind('note')} /></Field></div>
    {support && balance != null && Number(f.amount) > balance && <Problem>This is more than the {money(balance)} in the welfare fund.</Problem>}
    <Problem>{save.error}</Problem><div className="actions"><button disabled={save.busy}>{save.busy ? 'Saving…' : 'Save and show receipt'}</button><span className="quiet">Check the amount. A saved record can be cancelled but not changed.</span></div></form></Dialog>
}
function MonthPick({ value, onChange }) {
  const now = new Date(), opts = {}
  for (let i = 2; i > -24; i--) { const d = new Date(now.getFullYear(), now.getMonth() + i, 1); opts[`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`] = `${MONTHS[d.getMonth()]} ${d.getFullYear()}` }
  return <select value={value} onChange={e => onChange(e.target.value)}>{Object.entries(opts).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
}

function Receipt({ book, r, by, place, onClose }) {
  const out = book === 'expenses' || r.kind === 'support'
  const facts = { [out ? 'Paid to' : 'Received from']: r.name, For: kindOf(book, r) + (r.for_month ? `, ${month(r.for_month)}` : ''), Date: day(r.paid_on), 'Paid by': METHODS[r.method] + (r.reference ? `, ${r.reference}` : ''), Note: r.note, 'Recorded by': by }
  return <Dialog title={out ? 'Payment voucher' : 'Receipt'} onClose={onClose}><div className="receipt"><img src={logo} alt="" /><h3>{CHURCH}</h3><small>{[place?.name, place?.address, place?.phone].filter(Boolean).join(', ')}</small>
    <div className="big">{money(r.amount)}</div><b>{out ? 'Voucher' : 'Receipt'} {no(book, r)}</b><dl>{Object.entries(facts).filter(([, v]) => v).map(([k, v]) => <div key={k} style={{ display: 'contents' }}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></div>
    <div className="actions"><PrintButton /></div></Dialog>
}

function Year({ at, source, title, place }) {
  const now = new Date().getFullYear(), [y, setY] = useState(now), [text, setText] = useState(''), [only, setOnly] = useState(''), load = useLoad(() => api.yearGrid(source, y, at), [source, y])
  const upto = y === now ? new Date().getMonth() : 11
  const rows = search(load.data || [], text).filter(r => !only || (only === 'paid' ? r.total > 0 : !(r.months[upto] > 0))), short = n => Number(n) ? Number(n).toLocaleString('en-GB', { maximumFractionDigits: 2 }) : ''
  const col = i => rows.reduce((a, r) => a + Number(r.months[i]), 0)
  return <><PrintHead>{place}: {title}, {y}, in GH₵</PrintHead><div className="tools"><Field label="Year"><Choose value={y} onChange={e => setY(+e.target.value)} options={Array.from({ length: 6 }, (_, i) => now - i)} /></Field><Field label="Show"><Choose value={only} onChange={e => setOnly(e.target.value)} blank="All members" options={{ paid: 'Paid this year', unpaid: `Not yet paid for ${MONTHS[upto]}` }} /></Field><Field label="Find"><input value={text} onChange={e => setText(e.target.value)} placeholder="Name or number" /></Field></div>
    {!load.data ? <Loading load={load} /> : !rows.length ? <Empty>Nobody to show.</Empty> : <div className="scroll"><table className="grid"><thead><tr><th className="name">Member</th>{MONTHS.map(m => <th key={m} className="n">{m}</th>)}<th className="n">Total</th></tr></thead>
      <tbody>{rows.map(r => <tr key={r.id}><td className="name">{r.name}</td>{r.months.map((v, i) => <td key={i} className="n">{short(v) || <span className="none">–</span>}</td>)}<td className="n"><b>{short(r.total) || 0}</b></td></tr>)}</tbody>
      <tfoot><tr><td className="name">Total</td>{MONTHS.map((m, i) => <td key={m} className="n">{short(col(i))}</td>)}<td className="n">{short(rows.reduce((a, r) => a + Number(r.total), 0))}</td></tr></tfoot></table></div>}
    <div className="actions"><PrintButton /><DownloadButton name={`${source}-${y}`} rows={() => [['Number', 'Name', ...MONTHS, 'Total'], ...rows.map(r => [memberNo(r), r.name, ...r.months, r.total])]} /></div></>
}
