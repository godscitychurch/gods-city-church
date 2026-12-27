import { useState } from 'react'
import * as api from '@api'
import { ROLES, day } from '../words.js'
import { BranchField, Choose, Dialog, Empty, Field, Loading, Problem, Tabs, branchName, useLoad, useSave } from '../ui.jsx'

export function Accounts({ me, branches }) {
  const load = useLoad(api.accounts), [tab, setTab] = useState(null), [open, setOpen] = useState(null)
  if (!load.data) return <><h1>Accounts</h1><Loading load={load} /></>
  const list = load.data, waiting = list.filter(a => a.status === 'pending').length, t = tab || (waiting ? 'pending' : 'approved')
  const shown = list.filter(a => t === 'other' ? ['rejected', 'stopped'].includes(a.status) : a.status === t)
  return <><div className="top"><h1>Accounts</h1></div><p>The Administrator and the General Overseer see every branch. A Church Administrator runs one branch. An attendance recorder only marks attendance in one branch.</p>
    <Tabs tabs={{ pending: `Waiting (${waiting})`, approved: 'Active', other: 'Stopped or refused' }} value={t} onChange={setTab} />
    {!shown.length ? <Empty>{t === 'pending' ? 'Nobody is waiting. People ask for an account on the sign-in page.' : 'No accounts here.'}</Empty> : <ul className="rows">{shown.map(a => { const p = a.status === 'pending', role = p ? a.requested_role : a.role, place = branchName(branches, p ? a.requested_branch_id : a.branch_id); return <li key={a.id}><span><b>{a.full_name}</b><small>{p && 'Asked for: '}{ROLES[role]}{role !== 'overseer' && place && `, ${place}`}</small><small>{[a.phone, a.email].filter(Boolean).join(', ')}</small></span>
      {a.id === me.id ? <span className="tag">You</span> : (me.role === 'admin' || !['admin', 'overseer'].includes(a.role)) && <button className={p ? '' : 'plain'} onClick={() => setOpen(a)}>{p ? 'Check' : 'Change'}</button>}</li> })}</ul>}
    {open && <Account a={open} me={me} branches={branches} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); load.reload() }} />}</>
}

function Account({ a, me, branches, onClose, onSaved }) {
  const p = a.status === 'pending', save = useSave(), { admin, overseer, church_admin, attendance } = ROLES
  const [f, setF] = useState({ role: p ? a.requested_role : a.role, branch_id: (p ? a.requested_branch_id : a.branch_id) || '' }), one = ['church_admin', 'attendance'].includes(f.role)
  const go = status => save.run(async () => {
    if (status === 'approved' && one && !f.branch_id) throw new Error('Choose the branch for this account.')
    await api.setAccount(a.id, { ...f, role: status === 'rejected' ? 'attendance' : f.role, status }); onSaved()
  }), bad = me.role !== 'admin' && f.role === 'overseer'
  return <Dialog title={a.full_name} onClose={onClose}><p className="quiet">{[a.phone, a.email].filter(Boolean).join(', ')}. Signed up {day(a.created_at)}.</p><div className="form">
    <Field label="Kind of account"><Choose value={f.role} onChange={e => setF({ ...f, role: e.target.value })} options={{ attendance, church_admin, ...((me.role === 'admin' || bad) && { overseer }), ...(me.role === 'admin' && { admin }) }} /></Field>
    {one && <BranchField branches={branches} value={f.branch_id} onChange={v => setF({ ...f, branch_id: v })} />}</div>
    {f.role === 'admin' && <Problem>An Administrator can see and change everything, including your own account.</Problem>}{f.role === 'overseer' && <Problem>{bad ? 'Only the Administrator can approve a General Overseer.' : 'The General Overseer can see and record everything in every branch, and approve accounts.'}</Problem>}
    <Problem>{save.error}</Problem><div className="actions"><button disabled={save.busy || bad} onClick={() => go('approved')}>{a.status === 'approved' ? 'Save' : p ? 'Approve' : 'Make active again'}</button>
      {p && <button className="plain" disabled={save.busy} onClick={() => go('rejected')}>Refuse</button>}{a.status === 'approved' && <button className="plain" disabled={save.busy} onClick={() => go('stopped')}>Stop this account</button>}</div></Dialog>
}

export function Activity({ branch, branches }) {
  const load = useLoad(async () => { const [log, staff] = await Promise.all([api.activity(branch?.id), api.staffNames()]); return { log, staff } })
  return <><div className="top"><h1>Activity log</h1></div><p>The last 300 changes to money, members, accounts and branches. Nobody can edit this list.</p>{!load.data ? <Loading load={load} /> : <ul className="rows">{load.data.log.map(l => <li key={l.id}><span><b>{load.data.staff.find(s => s.id === l.who)?.full_name || 'Setup'}</b> {l.action}<small>{l.about}{!branch && l.branch_id && ` (${branchName(branches, l.branch_id)})`}</small></span><small className="n">{day(l.at)}<br />{new Date(l.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</small></li>)}</ul>}</>
}

export function MyAccount({ me, branch, reloadMe }) {
  const [name, setName] = useState(me.full_name), [phone, setPhone] = useState(me.phone), [ok, setOk] = useState(false), save = useSave()
  return <><div className="top"><h1>My account</h1></div><p>{ROLES[me.role]}{me.branch_id && branch && `, ${branch.name}`}</p>
    <form className="panel" onSubmit={e => { e.preventDefault(); save.run(async () => { await api.updateMyDetails(name, phone); setOk(true); reloadMe() }) }}><div className="form"><Field label="Full name"><input value={name} onChange={e => { setOk(false); setName(e.target.value) }} required minLength={2} /></Field><Field label="Phone"><input type="tel" value={phone} onChange={e => { setOk(false); setPhone(e.target.value) }} /></Field></div>
      <Problem>{save.error}</Problem><div className="actions"><button disabled={save.busy}>Save</button>{ok && <span className="good">Saved</span>}</div></form></>
}
