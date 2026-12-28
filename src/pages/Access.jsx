import { useState } from 'react'
import * as api from '@api'
import { AREAS, kindNames, kindOf } from '../words.js'
import { Choose, Confirm, Dialog, Field, Loading, Problem, Tabs, useLoad, useSave } from '../ui.jsx'

const NEEDS = { offerings: 'attendance', forms: 'members' }, table = (kinds, rows, k) => { const t = Object.fromEntries(kinds.map(x => [x.id, {}])); rows.forEach(r => { if (t[r.role]) t[r.role][r.area] = r[k] }); return t }

// Only the Administrator opens this page. The database checks every choice too, not only the buttons.
export default function Access({ menuFor }) {
  const load = useLoad(async () => { const [rows, kinds] = await Promise.all([api.access(), api.kinds()]); return { rows, kinds } }), [pick, setRole] = useState('church_admin'), [draft, setDraft] = useState(null), [ok, setOk] = useState(false), [box, setBox] = useState(null), save = useSave()
  if (!load.data) return <><h1>What accounts can do</h1><Loading load={load} /></>
  const { rows, kinds } = load.data, kind = kindOf(kinds, pick) || kindOf(kinds, 'church_admin'), role = kind.id
  const saved = table(kinds, rows, 'level'), usual = table(kinds, rows, 'usual'), all = Object.fromEntries(kinds.map(k => [k.id, draft?.[k.id] || saved[k.id]])), mine = all[role]
  const put = levels => { setOk(false); setDraft({ ...all, [role]: { ...levels, ...Object.fromEntries(Object.entries(NEEDS).filter(([, need]) => !levels[need]).map(([k]) => [k, 0])) } }) }
  const changed = JSON.stringify(all) !== JSON.stringify(saved), odd = Object.keys(AREAS).some(k => mine[k] !== usual[role][k])
  return <><div className="top"><h1>What accounts can do</h1><button onClick={() => setBox('new')}>Create a kind of account</button></div><p>Choose a kind of account, then what it can see and enter. Your choices also decide its pages and buttons, for everyone with that kind of account.</p>
    <Tabs tabs={kindNames(kinds)} value={role} onChange={setRole} />
    <section className="panel"><h2>Menu for the {kind.name}</h2><p>{menuFor({ role, access: mine, every_branch: kind.every_branch }).join(', ')}</p><p className="quiet">This account works in {kind.every_branch ? 'every branch' : 'one branch only'}.</p>
      {!kind.built_in && <div className="actions"><button className="link" onClick={() => setBox('name')}>Change the name</button><button className="link" onClick={() => setBox('remove')}>Remove this kind of account</button></div>}</section>
    <ul className="rows choices">{Object.entries(AREAS).filter(([k]) => !(k === 'accounts' && role === 'attendance')).map(([k, [title, text, options]]) => <li key={k}><label htmlFor={'may-' + k}><b>{title}</b><small>{text}</small></label>
      <Choose id={'may-' + k} value={mine[k]} disabled={NEEDS[k] && !mine[NEEDS[k]]} options={options} onChange={e => put({ ...mine, [k]: +e.target.value })} /></li>)}</ul>
    <Problem>{save.error}</Problem>
    <div className="actions savebar"><button disabled={save.busy || !changed} onClick={() => save.run(async () => { await api.saveAccess(all); await load.reload(); setDraft(null); setOk(true) })}>{save.busy ? 'Saving…' : 'Save the choices'}</button>
      {changed && <button className="plain" disabled={save.busy} onClick={() => setDraft(null)}>Undo</button>}{odd && <button className="link" disabled={save.busy} onClick={() => put(usual[role])}>{kind.built_in ? 'Back to the usual choices' : 'Back to its first choices'}</button>}{ok && !changed && <span className="good">Saved</span>}{changed && <span className="quiet">Not saved yet</span>}</div>
    <section><h2>Only you, always</h2><p>Your own account can do everything, so you cannot lock yourself out. No other account can open this page, create a kind of account, create, rename or close a branch, delete a member, delete a service with names marked in it, or give anyone a kind of account other than Church Administrator or Attendance recorder.</p></section>
    {box === 'new' && <NewKind kinds={kinds} onClose={() => setBox(null)} onSaved={async id => { await load.reload(); setBox(null); setOk(false); setRole(id) }} />}
    {box === 'name' && <Rename kind={kind} onClose={() => setBox(null)} onSaved={async () => { await load.reload(); setBox(null) }} />}
    {box === 'remove' && <Confirm title={`Remove ${kind.name}`} yes="Remove" onClose={() => setBox(null)} onYes={async () => { await api.removeKind(role); setRole('church_admin'); await load.reload() }}>Nobody can be given this kind of account any more. People who use it now must first get another kind, under Accounts.</Confirm>}</>
}

function NewKind({ kinds, onClose, onSaved }) {
  const [f, setF] = useState({ name: '', every_branch: '', from: '' }), save = useSave(), bind = k => ({ value: f[k], onChange: e => setF({ ...f, [k]: e.target.value }) })
  return <Dialog title="Create a kind of account" onClose={onClose}><form onSubmit={e => { e.preventDefault(); save.run(async () => onSaved(await api.addKind({ ...f, every_branch: f.every_branch === 'yes' }))) }}><div className="form">
    <Field label="Name" hint="For example Treasurer or Welfare officer"><input {...bind('name')} required minLength={3} maxLength={40} /></Field>
    <Field label="Where it works" hint="You cannot change this later."><Choose {...bind('every_branch')} blank="Choose" required options={{ no: 'One branch only', yes: 'Every branch' }} /></Field>
    <Field label="Start with the choices of"><Choose {...bind('from')} blank="Nothing yet" options={kindNames(kinds)} /></Field></div>
    <p className="quiet">Next, you choose what it can see and enter.</p><Problem>{save.error}</Problem><div className="actions"><button disabled={save.busy}>Create</button></div></form></Dialog>
}

function Rename({ kind, onClose, onSaved }) {
  const [name, setName] = useState(kind.name), save = useSave()
  return <Dialog title="Change the name" onClose={onClose}><form onSubmit={e => { e.preventDefault(); save.run(async () => { await api.renameKind(kind.id, name); await onSaved() }) }}><Field label="Name"><input value={name} onChange={e => setName(e.target.value)} required minLength={3} maxLength={40} /></Field><Problem>{save.error}</Problem><div className="actions"><button disabled={save.busy}>Save</button></div></form></Dialog>
}
