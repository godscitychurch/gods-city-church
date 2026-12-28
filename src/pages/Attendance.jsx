import { useMemo, useState } from 'react'
import * as api from '@api'
import { GIVING, METHODS, SERVICES, day, memberNo, money, no, today } from '../words.js'
import { BranchField, branchName, Choose, Confirm, Dialog, DownloadButton, Empty, Field, Loading, Problem, Tabs, search, useLoad, useSave } from '../ui.jsx'
import { present, total } from './Home.jsx'

const sum = rows => rows.filter(r => !r.cancelled_at).reduce((a, r) => a + Math.round(r.amount * 100), 0) / 100
const nameOf = s => s.title || SERVICES[s.kind]
export default function Attendance({ me, may, branch, branches }) {
  const manage = may('offerings'), mark = may('attendance', 2)
  const load = useLoad(() => api.services(branch?.id ?? null)), [tab, setTab] = useState('list'), [open, setOpen] = useState(null), [add, setAdd] = useState(false)
  const given = useLoad(() => manage ? api.offerings(branch?.id) : []), offering = s => sum((given.data || []).filter(r => r.service_id === s.id))
  const one = open && load.data?.find(s => s.id === open)
  if (one) return <Mark s={one} me={me} may={may} place={branchName(branches, one.branch_id)} back={() => { setOpen(null); load.reload(); given.reload() }} reload={load.reload} />
  return <><div className="top"><h1>Attendance</h1>{mark && <button onClick={() => setAdd(true)}>Start a service</button>}</div>
    <Tabs tabs={{ list: 'Services', absent: 'Who has been absent' }} value={tab} onChange={setTab} />
    {tab === 'absent' ? <Absent branch={branch} branches={branches} /> : !load.data ? <Loading load={load} /> : !load.data.length ? <Empty>No services yet.{mark ? ' Press “Start a service” to mark the first one.' : ' The person who takes attendance starts each service.'}</Empty> : <>
      <table className="stack"><thead><tr><th>Service</th><th className="n">Men</th><th className="n">Women</th><th className="n">Visitors</th><th className="n">Total</th>{manage && <th className="n">Offering</th>}</tr></thead><tbody>
        {load.data.map(s => <tr key={s.id}><td data-phone="tall"><button className="person" onClick={() => { setOpen(s.id); scrollTo(0, 0) }}><span>{nameOf(s)}<small className="quiet">{!branch && `${branchName(branches, s.branch_id)}, `}{day(s.service_date)}</small></span></button></td><td className="n" data-phone="hide">{s.men}</td><td className="n" data-phone="hide">{s.women}</td><td className="n" data-phone="hide">{total(s) - present(s)}</td><td className="n"><b>{total(s)}</b><small className="only-phone"> in church</small></td>{manage && <td className="n">{!given.data ? '' : offering(s) ? money(offering(s)) : <span className="tag warn">No offering yet</span>}</td>}</tr>)}</tbody></table>
      <div className="actions"><DownloadButton name="attendance" rows={() => [['Branch', 'Date', 'Service', 'Men', 'Women', 'Visiting men', 'Visiting women', 'Visiting children', 'Total', ...(manage ? ['Offering'] : [])], ...load.data.map(s => [branchName(branches, s.branch_id), s.service_date, nameOf(s), s.men, s.women, s.visitors_men, s.visitors_women, s.visitors_children, total(s), ...(manage ? [offering(s)] : [])])]} /></div></>}
    {add && <NewService branch={branch} branches={branches} onClose={() => setAdd(false)} onSaved={async s => { await load.reload(); setAdd(false); setOpen(s.id) }} />}</>
}

function NewService({ branch, branches, onClose, onSaved }) {
  const [f, setF] = useState({ branch_id: branch?.id || '', service_date: today(), kind: new Date().getDay() ? 'midweek' : 'sunday', title: '' }), save = useSave()
  const bind = k => ({ value: f[k], onChange: e => setF({ ...f, [k]: e.target.value }) })
  return <Dialog title="Start a service" onClose={onClose}><form onSubmit={e => { e.preventDefault(); save.run(async () => onSaved(await api.addService({ ...f, title: f.title.trim() }))) }}>
    <div className="form"><BranchField {...{ branch, branches }} value={f.branch_id} onChange={v => setF({ ...f, branch_id: v })} /><Field label="Date"><input type="date" max={today()} {...bind('service_date')} required /></Field><Field label="Service"><Choose {...bind('kind')} options={SERVICES} /></Field>
      <Field label="Name, if it has one" wide hint="Use this for a second service on the same day."><input {...bind('title')} placeholder="First service" /></Field></div>
    <Problem>{save.error === 'This has already been recorded.' ? 'This service has already been started. Open it from the list.' : save.error}</Problem><div className="actions"><button disabled={save.busy}>Start marking</button></div></form></Dialog>
}

const KINDS = (({ offering, thanksgiving, seed, building, donation, other }) => ({ offering, thanksgiving, seed, building, donation, other }))(GIVING)
function Offering({ s, change, undo }) {
  const blank = { kind: 'offering', amount: '', method: 'cash', note: '' }, load = useLoad(() => api.offerings(s.branch_id, s.id), [s.id]), save = useSave(), [f, setF] = useState(blank), [cancel, setCancel] = useState(null)
  const bind = k => ({ value: f[k], onChange: e => setF({ ...f, [k]: e.target.value }) })
  return <section className="panel"><h2>Offering</h2>
    {!load.data ? <Loading load={load} /> : !load.data.length ? !change && <p>No offering recorded yet.</p> : <><div className="big" style={{ fontSize: 28, fontWeight: 800 }}>{money(sum(load.data))}</div>
      <ul className="rows" style={{ marginBottom: 18 }}>{load.data.map(r => <li key={r.id}><span><b>{KINDS[r.kind]}</b>{r.note && `, ${r.note}`}<small>{no('giving', r)}, {METHODS[r.method]}{r.cancelled_at && `. Cancelled: ${r.cancel_reason}`}</small></span><span className="n" style={r.cancelled_at ? { textDecoration: 'line-through' } : { fontWeight: 700 }}>{money(r.amount)}</span>{undo && !r.cancelled_at && <button className="link" onClick={() => setCancel(r)}>Cancel</button>}</li>)}</ul></>}
    {change && <form onSubmit={e => { e.preventDefault(); save.run(async () => { await api.addEntry('giving', { branch_id: s.branch_id, service_id: s.id, kind: f.kind, person_name: nameOf(s), amount: Number(f.amount), paid_on: s.service_date, method: f.method, note: f.note.trim() }); setF(blank); load.reload() }) }}>
      <div className="form"><Field label="Amount (GH₵)"><input type="number" inputMode="decimal" min="0.01" step="0.01" max="9999999" {...bind('amount')} required /></Field><Field label="Type"><Choose {...bind('kind')} options={KINDS} /></Field><Field label="Received by"><Choose {...bind('method')} options={METHODS} /></Field><Field label="Note"><input {...bind('note')} placeholder="Second offering" /></Field></div>
      <Problem>{save.error}</Problem><div className="actions"><button disabled={save.busy}>{save.busy ? 'Saving…' : load.data?.some(r => !r.cancelled_at) ? 'Add another offering' : 'Save the offering'}</button><span className="quiet">It is added to the church’s giving and to the financial report.</span></div></form>}
    {cancel && <Confirm title={`Cancel ${no('giving', cancel)}`} yes="Cancel this record" ask="Reason" onClose={() => setCancel(null)} onYes={async reason => { await api.cancelEntry('giving', cancel.id, reason); load.reload() }}>{money(cancel.amount)} will no longer count. The record stays in the list, marked as cancelled.</Confirm>}</section>
}

function Mark({ s, me, may, place, back, reload }) {
  const mark = may('attendance', 2)
  const people = useLoad(() => api.people(s.branch_id), [s.branch_id]), marks = useLoad(async () => new Set(await api.marks(s.id)), [s.id])
  const [text, setText] = useState(''), [only, setOnly] = useState(mark ? 'all' : 'present'), [error, setError] = useState(''), [v, setV] = useState({ visitors_men: s.visitors_men, visitors_women: s.visitors_women, visitors_children: s.visitors_children }), [saved, setSaved] = useState(false), [del, setDel] = useState(false), [part, setPart] = useState('names'), save = useSave()
  const parts = { names: 'Names', ...(mark && { visitors: 'Visitors' }), ...(may('offerings') && { offering: 'Offering' }) }, on = k => 'part' + (part === k ? ' on' : '')
  const here = marks.data || new Set()
  const list = useMemo(() => search((people.data || []).filter(p => ['active', 'visitor'].includes(p.status) || marks.data?.has(p.id)), text).filter(p => only === 'all' || (marks.data?.has(p.id) === (only === 'present'))), [people.data, marks.data, text, only])
  const show = (id, on) => marks.setData(old => { const n = new Set(old); on ? n.add(id) : n.delete(id); return n })
  const tap = async p => {
    const on = !here.has(p.id); setError(''); show(p.id, on)
    try { await api.mark(s.branch_id, s.id, p.id, on) } catch (e) { show(p.id, !on); setError(`${p.name} was not saved. ${e.message}`) }
  }
  const visitors = +v.visitors_men + +v.visitors_women + +v.visitors_children
  return <><button className="link" onClick={back}>All services</button><div className="top"><div><h1>{nameOf(s)}</h1><span className="quiet">{place}, {day(s.service_date)}</span></div></div>
    <div className="tally"><span><span className="big">{here.size + visitors}</span> in church</span><span>{here.size} members</span><span>{visitors} visitors</span></div><Problem>{error}</Problem>
    {Object.keys(parts).length > 1 && <div className="only-phone"><Tabs tabs={parts} value={part} onChange={setPart} /></div>}
    {mark && <form className={'panel ' + on('visitors')} onSubmit={e => { e.preventDefault(); save.run(async () => { await api.changeService(s.id, Object.fromEntries(Object.entries(v).map(([k, x]) => [k, Number(x) || 0]))); setSaved(true); reload() }) }}><h2>Visitors</h2>
      <div className="tools three" style={{ margin: 0 }}>{[['visitors_men', 'Men'], ['visitors_women', 'Women'], ['visitors_children', 'Children']].map(([k, t]) => <Field key={k} label={t}><input type="number" inputMode="numeric" min="0" max="20000" value={v[k]} onChange={e => { setSaved(false); setV({ ...v, [k]: e.target.value }) }} /></Field>)}<button disabled={save.busy}>Save visitors</button>{saved && <span className="good">Saved</span>}</div><Problem>{save.error}</Problem></form>}
    {may('offerings') && <div className={on('offering')}><Offering s={s} change={may('offerings', 2)} undo={may('cancel', 2)} /></div>}
    <div className={on('names')}>
    <div className="tools"><Field label="Find a member"><input value={text} onChange={e => setText(e.target.value)} placeholder="Name or number" /></Field><Field label="Show"><Choose value={only} onChange={e => setOnly(e.target.value)} options={{ all: 'Everyone', present: 'Present', absent: 'Not marked' }} /></Field></div>
    {mark && <p className="quiet">Tap a name when the person is present. Tap again to undo. Each tap saves straight away.</p>}
    {!people.data || !marks.data ? <Loading load={people.error ? people : marks} /> : list.length ? <div className="mark">{list.map(p => <button key={p.id} aria-pressed={here.has(p.id)} disabled={!mark} onClick={() => tap(p)}><span>{p.name}<small>{memberNo(p)}</small></span></button>)}</div> : <Empty>Nobody to show.</Empty>}
    {mark && (me.role === 'admin' || (marks.data && !here.size)) && <div className="actions"><button className="link" onClick={() => setDel(true)}>Delete this service</button></div>}</div>
    {del && <Confirm title="Delete service" yes="Delete it" onClose={() => setDel(false)} onYes={async () => { await api.deleteService(s.id); back() }}>{nameOf(s)} on {day(s.service_date)} and the {here.size} names marked in it will be removed for good.</Confirm>}</>
}

function Absent({ branch, branches }) {
  const [n, setN] = useState('3'), load = useLoad(() => api.absent(branch?.id ?? null, +n), [n])
  return <><div className="tools"><Field label="Missed the last"><Choose value={n} onChange={e => setN(e.target.value)} options={{ 2: '2 Sundays', 3: '3 Sundays', 4: '4 Sundays', 8: '8 Sundays' }} /></Field>
    {load.data?.length > 0 && <DownloadButton name="absent-members" rows={() => [['Number', 'Name', 'Phone', 'Last seen'], ...load.data.map(m => [memberNo(m), m.name, m.phone, m.last_seen])]} />}</div>
    {!load.data ? <Loading load={load} /> : !load.data.length ? <Empty>Nobody has missed all of the last {n} Sundays, or that many Sundays have not been marked yet.</Empty> :
      <><p className="quiet">{load.data.length} to call or visit</p><ul className="rows">{load.data.map(m => <li key={m.id}><span><b>{m.name}</b><small className="quiet">{m.last_seen ? `Last seen ${day(m.last_seen)}` : 'Not marked present yet'}{!branch && `, ${branchName(branches, m.branch_id)}`}</small></span>{m.phone && <a href={'tel:' + m.phone}>{m.phone}</a>}</li>)}</ul></>}</>
}
