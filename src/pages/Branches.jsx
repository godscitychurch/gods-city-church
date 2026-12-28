import { useState } from 'react'
import * as api from '@api'
import { LISTS, day } from '../words.js'
import { Dialog, Field, Loading, Problem, useLoad, useSave } from '../ui.jsx'

export function Branches({ me, may, branches, setBranch, reloadBranches }) {
  const [add, setAdd] = useState(false), [done, setDone] = useState('')
  return <><div className="top"><h1>Branches</h1>{me.role === 'admin' && <button onClick={() => { setDone(''); setAdd(true) }}>Create a branch</button>}</div>
    <p>Each branch keeps its own members, attendance, money, receipts, groups, departments, offices and announcements. A branch cannot see another one.</p>{done && <p className="good">{done} is ready. Its Church Administrator can now choose it on the sign-up page.</p>}
    <ul className="rows">{branches.map(b => <li key={b.id}><span><b>{b.name}</b> <span className={'tag' + (b.active ? '' : ' off')}>{b.active ? b.code : 'Closed'}</span><small>{[b.address, b.phone, `created ${day(b.created_at)}`].filter(Boolean).join(', ')}</small></span><span className="both">{may('settings', 2) && <button className="plain" onClick={() => setBranch(b.id, 'branch')}>Settings</button>}<button onClick={() => setBranch(b.id, 'home')}>Open</button></span></li>)}</ul>
    {add && <NewBranch branches={branches} onClose={() => setAdd(false)} onSaved={async n => { await reloadBranches(); setAdd(false); setDone(n) }} />}</>
}

const suggest = name => name.toUpperCase().replace(/\b(BRANCH|CHURCH|ASSEMBLY)\b/g, '').replace(/[^A-Z0-9]/g, '').slice(0, 5)
function NewBranch({ branches, onClose, onSaved }) {
  const [f, setF] = useState({ name: '', code: '', address: '', phone: '' }), [own, setOwn] = useState(false), save = useSave(), code = own ? f.code : suggest(f.name)
  const bind = k => ({ value: f[k], onChange: e => setF({ ...f, [k]: e.target.value }) })
  return <Dialog title="Create a branch" onClose={onClose}><form onSubmit={e => { e.preventDefault(); save.run(async () => {
    if (branches.some(b => b.name.toLowerCase() === f.name.trim().toLowerCase())) throw new Error('There is already a branch with this name.')
    if (branches.some(b => b.code === code)) throw new Error('Another branch already uses this short code. Choose a different one.')
    await api.addBranch({ name: f.name.trim(), code, address: f.address.trim(), phone: f.phone.trim() }); await onSaved(f.name.trim()) }) }}>
    <div className="form"><Field label="Name of the branch" wide><input {...bind('name')} placeholder="Tema Branch" required minLength={2} maxLength={60} /></Field>
      <Field label="Short code" wide hint={`2 to 6 letters or numbers. It starts every member and receipt number, such as ${code || 'TEMA'}-0001, and cannot be changed later.`}><input value={code} onChange={e => { setOwn(true); setF({ ...f, code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') }) }} required minLength={2} maxLength={6} /></Field>
      <Field label="Address"><input {...bind('address')} /></Field><Field label="Phone"><input type="tel" {...bind('phone')} /></Field></div>
    <Problem>{save.error}</Problem><div className="actions"><button disabled={save.busy}>{save.busy ? 'Creating…' : 'Create the branch'}</button></div></form></Dialog>
}

export function BranchSettings({ me, branch, reloadBranches }) {
  const deps = useLoad(() => branch ? api.departments(branch.id) : []), admin = me.role === 'admin'
  const [f, setF] = useState({ name: branch?.name, address: branch?.address, phone: branch?.phone }), [ok, setOk] = useState(false), save = useSave(), act = useSave()
  const bind = k => ({ value: f[k], onChange: e => { setOk(false); setF({ ...f, [k]: e.target.value }) } })
  if (!branch) return <><h1>Branch settings</h1><p>Choose a branch at the top first.</p></>
  return <><div className="top"><h1>{branch.name}</h1></div>
    <form className="panel" onSubmit={e => { e.preventDefault(); save.run(async () => { await api.changeBranch(branch.id, admin ? f : { address: f.address, phone: f.phone }); setOk(true); reloadBranches() }) }}><h2>Printed on the receipts</h2><div className="form">{admin && <Field label="Name of the branch"><input {...bind('name')} required minLength={2} maxLength={60} /></Field>}<Field label="Address"><input {...bind('address')} /></Field><Field label="Phone"><input type="tel" {...bind('phone')} /></Field></div><Problem>{save.error}</Problem><div className="actions"><button disabled={save.busy}>Save</button>{ok && <span className="good">Saved</span>}</div></form>
    {Object.keys(LISTS).map(kind => <List key={kind} kind={kind} branch={branch} load={deps} />)}
    {admin && <section><h2>{branch.active ? 'Close this branch' : 'This branch is closed'}</h2><p>Closing hides the branch from the sign-up page and stops its members’ form. Nothing is deleted, and you can open it again.</p><button className="plain" onClick={() => act.run(async () => { await api.changeBranch(branch.id, { active: !branch.active }); reloadBranches() })}>{branch.active ? 'Close the branch' : 'Open it again'}</button></section>}</>
}

function List({ kind, branch, load }) {
  const { title, add, about } = LISTS[kind], [name, setName] = useState(''), act = useSave()
  return <section><h2>{title}</h2><p>{about}</p><form className="tools" onSubmit={e => { e.preventDefault(); act.run(async () => { await api.addDepartment(branch.id, kind, name.trim()); setName(''); load.reload() }) }}><Field label={add}><input value={name} onChange={e => setName(e.target.value)} required minLength={2} maxLength={60} /></Field><button disabled={act.busy}>Add</button></form><Problem>{act.error}</Problem>
    {!load.data ? <Loading load={load} /> : <ul className="rows">{load.data.filter(d => d.kind === kind).map(d => <li key={d.id}><span><b>{d.name}</b>{!d.active && <small>Hidden</small>}</span><button className="link" onClick={() => act.run(async () => { await api.changeDepartment(d.id, { active: !d.active }); load.reload() })}>{d.active ? 'Hide' : 'Show again'}</button></li>)}</ul>}</section>
}
