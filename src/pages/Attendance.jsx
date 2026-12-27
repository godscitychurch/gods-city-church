import { useMemo, useState } from 'react'
import * as api from '@api'
import { SERVICES, day, memberNo, today } from '../words.js'
import { BranchField, branchName, Choose, Confirm, Dialog, DownloadButton, Empty, Field, Loading, Problem, Tabs, search, useLoad, useSave } from '../ui.jsx'
import { present, total } from './Home.jsx'

const nameOf = s => s.title || SERVICES[s.kind]
export default function Attendance({ me, branch, branches }) {
  const load = useLoad(() => api.services(branch?.id ?? null)), [tab, setTab] = useState('list'), [open, setOpen] = useState(null), [add, setAdd] = useState(false)
  const one = open && load.data?.find(s => s.id === open)
  if (one) return <Mark s={one} me={me} place={branchName(branches, one.branch_id)} back={() => { setOpen(null); load.reload() }} reload={load.reload} />
  return <><div className="top"><h1>Attendance</h1><button onClick={() => setAdd(true)}>Start a service</button></div>
    <Tabs tabs={{ list: 'Services', absent: 'Who has been absent' }} value={tab} onChange={setTab} />
    {tab === 'absent' ? <Absent branch={branch} branches={branches} /> : !load.data ? <Loading load={load} /> : !load.data.length ? <Empty>No services yet. Press “Start a service” to mark the first one.</Empty> : <>
      <table className="stack"><thead><tr><th>Service</th><th className="n">Men</th><th className="n">Women</th><th className="n">Visitors</th><th className="n">Total</th></tr></thead><tbody>
        {load.data.map(s => <tr key={s.id}><td><button className="person" onClick={() => { setOpen(s.id); scrollTo(0, 0) }}><span>{nameOf(s)}<small className="quiet">{!branch && `${branchName(branches, s.branch_id)}, `}{day(s.service_date)}</small></span></button></td><td className="n" data-phone="hide">{s.men}</td><td className="n" data-phone="hide">{s.women}</td><td className="n" data-phone="hide">{total(s) - present(s)}</td><td className="n"><b>{total(s)}</b></td></tr>)}</tbody></table>
      <div className="actions"><DownloadButton name="attendance" rows={() => [['Branch', 'Date', 'Service', 'Men', 'Women', 'Visiting men', 'Visiting women', 'Visiting children', 'Total'], ...load.data.map(s => [branchName(branches, s.branch_id), s.service_date, nameOf(s), s.men, s.women, s.visitors_men, s.visitors_women, s.visitors_children, total(s)])]} /></div></>}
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

function Mark({ s, me, place, back, reload }) {
  const people = useLoad(() => api.people(s.branch_id), [s.branch_id]), marks = useLoad(async () => new Set(await api.marks(s.id)), [s.id])
  const [text, setText] = useState(''), [only, setOnly] = useState('all'), [error, setError] = useState(''), [v, setV] = useState({ visitors_men: s.visitors_men, visitors_women: s.visitors_women, visitors_children: s.visitors_children }), [saved, setSaved] = useState(false), [del, setDel] = useState(false), save = useSave()
  const here = marks.data || new Set()
  const list = useMemo(() => search((people.data || []).filter(p => ['active', 'visitor'].includes(p.status) || marks.data?.has(p.id)), text).filter(p => only === 'all' || (marks.data?.has(p.id) === (only === 'present'))), [people.data, marks.data, text, only])
  const change = (id, on) => marks.setData(old => { const n = new Set(old); on ? n.add(id) : n.delete(id); return n })
  const tap = async p => {
    const on = !here.has(p.id); setError(''); change(p.id, on)
    try { await api.mark(s.branch_id, s.id, p.id, on) } catch (e) { change(p.id, !on); setError(`${p.name} was not saved. ${e.message}`) }
  }
  const visitors = +v.visitors_men + +v.visitors_women + +v.visitors_children
  return <><button className="link" onClick={back}>All services</button><div className="top"><div><h1>{nameOf(s)}</h1><span className="quiet">{place}, {day(s.service_date)}</span></div></div>
    <div className="tally"><span><span className="big">{here.size + visitors}</span> in church</span><span>{here.size} members</span><span>{visitors} visitors</span></div><Problem>{error}</Problem>
    <form className="panel" onSubmit={e => { e.preventDefault(); save.run(async () => { await api.changeService(s.id, Object.fromEntries(Object.entries(v).map(([k, x]) => [k, Number(x) || 0]))); setSaved(true); reload() }) }}><h2>Visitors</h2>
      <div className="tools" style={{ margin: 0 }}>{[['visitors_men', 'Men'], ['visitors_women', 'Women'], ['visitors_children', 'Children']].map(([k, t]) => <Field key={k} label={t}><input type="number" inputMode="numeric" min="0" max="20000" value={v[k]} onChange={e => { setSaved(false); setV({ ...v, [k]: e.target.value }) }} /></Field>)}<button disabled={save.busy}>Save visitors</button>{saved && <span className="good">Saved</span>}</div><Problem>{save.error}</Problem></form>
    <div className="tools"><Field label="Find a member"><input value={text} onChange={e => setText(e.target.value)} placeholder="Name or number" /></Field><Field label="Show"><Choose value={only} onChange={e => setOnly(e.target.value)} options={{ all: 'Everyone', present: 'Present', absent: 'Not marked' }} /></Field></div>
    <p className="quiet">Tap a name when the person is present. Tap again to undo. Each tap saves straight away.</p>
    {!people.data || !marks.data ? <Loading load={people.error ? people : marks} /> : list.length ? <div className="mark">{list.map(p => <button key={p.id} aria-pressed={here.has(p.id)} onClick={() => tap(p)}><span>{p.name}<small>{memberNo(p)}</small></span></button>)}</div> : <Empty>Nobody to show.</Empty>}
    {(me.role === 'admin' || (marks.data && !here.size)) && <div className="actions"><button className="link" onClick={() => setDel(true)}>Delete this service</button></div>}
    {del && <Confirm title="Delete service" yes="Delete it" onClose={() => setDel(false)} onYes={async () => { await api.deleteService(s.id); back() }}>{nameOf(s)} on {day(s.service_date)} and the {here.size} names marked in it will be removed for good.</Confirm>}</>
}

function Absent({ branch, branches }) {
  const [n, setN] = useState('3'), load = useLoad(() => api.absent(branch?.id ?? null, +n), [n])
  return <><div className="tools"><Field label="Missed the last"><Choose value={n} onChange={e => setN(e.target.value)} options={{ 2: '2 Sundays', 3: '3 Sundays', 4: '4 Sundays', 8: '8 Sundays' }} /></Field>
    {load.data?.length > 0 && <DownloadButton name="absent-members" rows={() => [['Number', 'Name', 'Phone', 'Last seen'], ...load.data.map(m => [memberNo(m), m.name, m.phone, m.last_seen])]} />}</div>
    {!load.data ? <Loading load={load} /> : !load.data.length ? <Empty>Nobody has missed all of the last {n} Sundays, or that many Sundays have not been marked yet.</Empty> :
      <><p className="quiet">{load.data.length} to call or visit</p><ul className="rows">{load.data.map(m => <li key={m.id}><span><b>{m.name}</b><small className="quiet">{m.last_seen ? `Last seen ${day(m.last_seen)}` : 'Not marked present yet'}{!branch && `, ${branchName(branches, m.branch_id)}`}</small></span>{m.phone && <a href={'tel:' + m.phone}>{m.phone}</a>}</li>)}</ul></>}</>
}
