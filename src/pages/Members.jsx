import { useEffect, useState } from 'react'
import * as api from '@api'
import { GIVING, LISTS, SERVICES, STATUSES, WELFARE, day, fullName, inList, memberNo, money, month, today } from '../words.js'
import { Avatar, BranchField, branchName, shrink, Choose, ChooseMany, Confirm, Dialog, DownloadButton, Empty, Field, Filters, Loading, MemberPhoto, Problem, search, useLoad, useSave } from '../ui.jsx'
import { readMembers, TEMPLATE } from '../importMembers.js'

const BLANK = { first_name: '', surname: '', other_names: '', sex: '', birth_date: '', phone: '', whatsapp: '', address: '', marital_status: '', occupation: '', group_ids: [], department_ids: [], office_id: '', joined_on: '', water_baptised: false, holy_ghost_baptised: false, status: 'active', emergency_name: '', emergency_phone: '', notes: '' }
export const MARITAL = { single: 'Single', married: 'Married', widowed: 'Widowed', divorced: 'Divorced' }

export default function Members({ me, may, branch, branches, go }) {
  const change = may('members', 2)
  const load = useLoad(async () => { const [list, deps] = await Promise.all([api.members(branch?.id), api.departments(branch?.id)]); return { list: list.map(m => ({ ...m, name: fullName(m) })), deps } })
  const [open, setOpen] = useState(null), [edit, setEdit] = useState(null), [imp, setImp] = useState(false), [text, setText] = useState(''), [status, setStatus] = useState('active'), [pick, setPick] = useState({}), [show, setShow] = useState(60)
  if (!load.data) return <><h1>Members</h1><Loading load={load} /></>
  const { list, deps } = load.data, listOf = (m, kind) => inList(m, LISTS[kind], deps), one = open && list.find(m => m.id === open)
  const editor = edit && <Editor m={edit} boss={me.role === 'admin'} deps={deps} branch={branch} branches={branches} onClose={() => setEdit(null)} onSaved={m => { setEdit(null); setOpen(m.id); load.reload() }} />
  if (one) return <><Profile m={one} me={me} may={may} lists={[...Object.entries(LISTS).map(([kind, l]) => [l.one, listOf(one, kind)]), ['Office waiting for approval', deps.find(d => d.id === one.office_asked)?.name]]} place={branchName(branches, one.branch_id)} back={() => setOpen(null)} edit={() => setEdit(one)} removed={() => { setOpen(null); load.reload() }} />{editor}</>
  const namesOf = kind => [...new Set(deps.filter(d => d.kind === kind && d.active).map(d => d.name))].sort(), found = search(list, text).filter(m => (!status || m.status === status) && Object.entries(pick).every(([kind, name]) => !name || listOf(m, kind).split(', ').includes(name)))
  return <><div className="top"><h1>Members</h1>{change && <div className="actions first" style={{ margin: 0 }}><button onClick={() => setEdit(BLANK)}>Add a member</button>{may('forms', 2) && <button className="plain" onClick={() => go('forms')}>Let members fill a form</button>}<button className="plain" onClick={() => setImp(true)}>Bring in an Excel list</button></div>}</div>
    <Filters used={Object.values(pick).filter(Boolean).length + (status !== 'active')} search={<Field label="Find"><input value={text} onChange={e => setText(e.target.value)} placeholder="Name, number or phone" /></Field>}>
      <Field label="Status"><Choose blank="Everyone" options={STATUSES} value={status} onChange={e => setStatus(e.target.value)} /></Field>
      {Object.entries(LISTS).map(([kind, l]) => <Field key={kind} label={l.one}><Choose blank="Any" options={namesOf(kind)} value={pick[kind] || ''} onChange={e => setPick({ ...pick, [kind]: e.target.value })} /></Field>)}
      <DownloadButton name="members" rows={() => [['Number', 'Name', 'Branch', 'Sex', 'Date of birth', 'Phone', 'Address', ...Object.values(LISTS).map(l => l.one), 'Joined', 'Status'], ...found.map(m => [memberNo(m), m.name, branchName(branches, m.branch_id), m.sex, m.birth_date, m.phone, m.address, ...Object.keys(LISTS).map(kind => listOf(m, kind)), m.joined_on, STATUSES[m.status]])]} /></Filters>
    <p className="quiet">{found.length} {found.length === 1 ? 'person' : 'people'}</p>
    {!found.length ? <Empty>{list.length ? 'Nobody matches. Try a shorter name or another status.' : `No members yet.${change ? ' Add the first one, bring in your Excel list, or let members fill the form themselves.' : ''}`}</Empty> :
      <table className="stack"><thead><tr><th>Name</th><th>Phone</th><th>Groups</th><th>Departments</th><th>{branch ? 'Joined' : 'Branch'}</th><th>Status</th></tr></thead><tbody>
        {found.slice(0, show).map(m => <tr key={m.id}><td><button className="person" onClick={() => { setOpen(m.id); scrollTo(0, 0) }}><MemberPhoto member={m} /><span>{m.name}<small className="quiet">{[memberNo(m), listOf(m, 'office')].filter(Boolean).join(', ')}</small></span></button></td><td>{m.phone}</td><td data-phone="hide">{listOf(m, 'group')}</td><td data-phone="hide">{listOf(m, 'department')}</td><td data-phone="hide">{branch ? day(m.joined_on) : branchName(branches, m.branch_id)}</td><td data-phone="hide"><span className={'tag' + (m.status === 'visitor' ? ' warn' : m.status === 'active' ? '' : ' off')}>{STATUSES[m.status]}</span></td></tr>)}
      </tbody></table>}
    {found.length > show && <div className="actions"><button className="plain" onClick={() => setShow(show + 100)}>Show more</button></div>}
    {editor}{imp && <Import list={list} branch={branch} branches={branches} onClose={() => setImp(false)} onDone={load.reload} />}</>
}

function Editor({ m, boss, deps, branch, branches, onClose, onSaved }) {
  const [at, setAt] = useState(m.branch_id || branch?.id || ''), [f, setF] = useState(() => Object.fromEntries(Object.keys(BLANK).map(k => [k, m[k] ?? '']))), save = useSave()
  const bind = k => ({ value: f[k], onChange: e => setF({ ...f, [k]: e.target.value }) }), tick = k => ({ type: 'checkbox', checked: !!f[k], onChange: e => setF({ ...f, [k]: e.target.checked }) })
  const from = kind => deps.filter(d => d.kind === kind && d.branch_id === at && (d.active || [].concat(f[LISTS[kind].field]).includes(d.id)))
  return <Dialog wide title={m.id ? 'Change details' : 'Add a member'} onClose={onClose}><form onSubmit={e => { e.preventDefault(); save.run(async () => onSaved(await api.saveMember(m.id, { ...(!m.id && { branch_id: at }), ...f, first_name: f.first_name.trim(), surname: f.surname.trim(), birth_date: f.birth_date || null, joined_on: f.joined_on || null, ...Object.fromEntries(Object.values(LISTS).map(l => [l.field, f[l.field] || (l.many ? [] : null)])), water_baptised: !!f.water_baptised, holy_ghost_baptised: !!f.holy_ghost_baptised }))) }}>
    <div className="form">
      {!m.id && <BranchField {...{ branch, branches }} value={at} onChange={v => { setAt(v); setF({ ...f, group_ids: [], department_ids: [], office_id: '' }) }} />}<Field label="Surname"><input {...bind('surname')} required /></Field><Field label="First name"><input {...bind('first_name')} required /></Field><Field label="Other names"><input {...bind('other_names')} /></Field>
      <Field label="Sex"><Choose {...bind('sex')} blank="Choose" required options={{ male: 'Male', female: 'Female' }} /></Field><Field label="Date of birth"><input type="date" max={today()} {...bind('birth_date')} /></Field><Field label="Marital status"><Choose {...bind('marital_status')} blank="Not stated" options={MARITAL} /></Field>
      <Field label="Phone"><input type="tel" {...bind('phone')} /></Field><Field label="WhatsApp"><input type="tel" {...bind('whatsapp')} /></Field><Field label="Occupation"><input {...bind('occupation')} /></Field>
      <Field label="Address" wide><input {...bind('address')} /></Field>
      <Field label="Office" hint={!at ? 'Choose the branch first.' : !boss && 'The Administrator approves it before it shows.'}><Choose {...bind('office_id')} blank="None" options={Object.fromEntries(from('office').map(d => [d.id, d.name]))} /></Field><Field label="Date joined"><input type="date" max={today()} {...bind('joined_on')} /></Field><Field label="Status"><Choose {...bind('status')} options={STATUSES} /></Field>
      <ChooseMany label="Generational groups they belong to" value={f.group_ids} options={from('group')} onChange={v => setF({ ...f, group_ids: v })} />
      <ChooseMany label="Departments they work in" value={f.department_ids} options={from('department')} onChange={v => setF({ ...f, department_ids: v })} />
      <label className="check"><input {...tick('water_baptised')} />Baptised in water</label><label className="check"><input {...tick('holy_ghost_baptised')} />Baptised in the Holy Ghost</label>
      <Field label="Emergency contact"><input {...bind('emergency_name')} /></Field><Field label="Emergency phone"><input type="tel" {...bind('emergency_phone')} /></Field>
      <Field label="Notes" wide hint="Everyone who can see members can read this."><textarea rows={2} {...bind('notes')} /></Field>
    </div><Problem>{save.error}</Problem><div className="actions"><button disabled={save.busy}>{save.busy ? 'Saving…' : 'Save member'}</button></div></form></Dialog>
}

function Profile({ m, me, may, lists, place, back, edit, removed }) {
  const pic = useLoad(() => api.photo(m.id), [m.id]), came = useLoad(() => api.memberServices(m.id), [m.id])
  const gave = useLoad(() => api.memberEntries('giving', m.id), [m.id]), welfare = useLoad(() => api.memberEntries('welfare', m.id), [m.id])
  const save = useSave(), [del, setDel] = useState(false)
  const facts = { Sex: m.sex === 'male' ? 'Male' : 'Female', 'Date of birth': day(m.birth_date), Phone: m.phone, WhatsApp: m.whatsapp, Address: m.address, 'Marital status': MARITAL[m.marital_status], Occupation: m.occupation, ...Object.fromEntries(lists), 'Date joined': day(m.joined_on), 'Baptised in water': m.water_baptised ? 'Yes' : 'No', 'Baptised in the Holy Ghost': m.holy_ghost_baptised ? 'Yes' : 'No', 'Emergency contact': [m.emergency_name, m.emergency_phone].filter(Boolean).join(', '), Notes: m.notes }
  return <><button className="link noprint" onClick={back}>All members</button>
    <div className="profile"><Avatar member={m} size={112} src={pic.data} /><div><h1>{m.name}</h1><p className="quiet">{memberNo(m)}, {place}, {STATUSES[m.status]}</p>
      {may('members', 2) && <div className="actions" style={{ margin: 0 }}><button onClick={edit}>Change details</button><label className="upload">{save.busy ? 'Saving…' : pic.data ? 'Change photo' : 'Add photo'}<input type="file" accept="image/*" onChange={e => { const file = e.target.files[0]; if (file) save.run(async () => { const data = await shrink(file); await api.savePhoto(m.id, data); pic.setData(() => data) }) }} /></label></div>}
      <Problem>{save.error || pic.error}</Problem></div></div>
    <section><dl className="facts">{Object.entries(facts).filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></section>
    <div className="two">
      {may('attendance') && <section><h2>Services attended</h2>{!came.data ? <Loading load={came} /> : came.data.length ? <ul className="rows">{came.data.slice(0, 8).map((s, i) => <li key={i}><span>{s.title || SERVICES[s.kind]}</span><span>{day(s.service_date)}</span></li>)}</ul> : <p className="quiet">Not marked present yet.</p>}</section>}
      {may('giving') && <section><h2>Tithes and giving</h2>{!gave.data ? <Loading load={gave} /> : <MoneyList rows={gave.data} names={GIVING} />}</section>}
      {may('welfare') && <section><h2>Welfare</h2>{!welfare.data ? <Loading load={welfare} /> : <MoneyList rows={welfare.data} names={WELFARE} />}</section>}
    </div>
    {me.role === 'admin' && <button className="link noprint" onClick={() => setDel(true)}>Delete this member</button>}
    {del && <Confirm title="Delete member" yes="Delete for good" onClose={() => setDel(false)} onYes={async () => { await api.deleteMember(m.id); removed() }}>{m.name} and their attendance will be removed for good. Use this only for a name added twice. For someone who left, change the status to “Moved away”.</Confirm>}</>
}
export function MoneyList({ rows, names }) {
  const good = rows.filter(r => !r.cancelled_at)
  return good.length ? <ul className="rows">{good.slice(0, 12).map(r => <li key={r.id}><span>{names[r.kind]}{r.for_month && ` for ${month(r.for_month)}`}<small>{day(r.paid_on)}</small></span><b className="n">{money(r.amount)}</b></li>)}</ul> : <p className="quiet">Nothing recorded yet.</p>
}

function Import({ list, branch, branches, onClose, onDone }) {
  const [at, setAt] = useState(branch?.id || ''), [res, setRes] = useState(null), [done, setDone] = useState(0), save = useSave()
  useEffect(() => { setDone(0) }, [res])
  return <Dialog wide title="Bring in an Excel list" onClose={onClose}>
    {done ? <><p className="good">{done} members added.</p><button onClick={onClose}>Finish</button></> : <>
      <p>Use one row per person, with these headings in the first row. Only Surname, First name and Sex are needed.</p><p><b>{TEMPLATE.join(', ')}</b></p>
      {!branch && <div className="form"><BranchField {...{ branch, branches }} value={at} onChange={v => { setAt(v); setRes(null) }} /></div>}<div className="actions"><DownloadButton name="members-template" rows={() => [TEMPLATE]}>Download an empty list</DownloadButton><label className="upload">Choose your file<input type="file" disabled={!at} accept=".xlsx,.csv" onChange={e => { const file = e.target.files[0]; if (file) save.run(async () => { setRes(null); setRes(await readMembers(file, list.filter(m => m.branch_id === at))) }) }} /></label></div>
      <Problem>{save.error}</Problem>
      {res && <><p style={{ marginTop: 16 }}><b>{res.rows.length} ready to add.</b> {res.repeated > 0 && `${res.repeated} left out because they are already members or appear twice.`}</p>
        {res.problems.length > 0 && <Problem>{res.problems.slice(0, 8).map((p, i) => <span key={i} style={{ display: 'block' }}>{p}</span>)}{res.problems.length > 8 && `and ${res.problems.length - 8} more rows`}</Problem>}
        {res.rows.length > 0 && <div className="actions"><button disabled={save.busy} onClick={() => save.run(async () => { await api.addMembers(res.rows.map(r => ({ ...r, branch_id: at }))); setDone(res.rows.length); onDone() })}>{save.busy ? 'Adding…' : `Add ${res.rows.length} members`}</button></div>}</>}</>}
  </Dialog>
}
