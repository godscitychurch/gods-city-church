import { useState } from 'react'
import * as api from '@api'
import { AREAS, ROLES } from '../words.js'
import { Choose, Loading, Problem, Tabs, useLoad, useSave } from '../ui.jsx'

const { church_admin, attendance, overseer } = ROLES, WHERE = { overseer: 'every branch', church_admin: 'one branch only', attendance: 'one branch only' }
const NEEDS = { offerings: 'attendance', forms: 'members' }, table = (rows, k) => { const t = { overseer: {}, church_admin: {}, attendance: {} }; rows.forEach(r => { t[r.role][r.area] = r[k] }); return t }

// Only the Administrator opens this page. The database checks every choice too, not only the buttons.
export default function Access({ menuFor }) {
  const load = useLoad(api.access), [role, setRole] = useState('church_admin'), [draft, setDraft] = useState(null), [ok, setOk] = useState(false), save = useSave()
  if (!load.data) return <><h1>What accounts can do</h1><Loading load={load} /></>
  const saved = table(load.data, 'level'), usual = table(load.data, 'usual'), all = draft || saved, mine = all[role]
  const put = levels => { setOk(false); setDraft({ ...all, [role]: { ...levels, ...Object.fromEntries(Object.entries(NEEDS).filter(([, need]) => !levels[need]).map(([k]) => [k, 0])) } }) }
  const changed = JSON.stringify(all) !== JSON.stringify(saved), odd = Object.keys(AREAS).some(k => mine[k] !== usual[role][k])
  return <><div className="top"><h1>What accounts can do</h1></div><p>Choose a kind of account, then what it can see and enter. Your choices also decide its pages and buttons, for everyone with that kind of account.</p>
    <Tabs tabs={{ church_admin, attendance, overseer }} value={role} onChange={setRole} />
    <section className="panel"><h2>Menu for the {ROLES[role]}</h2><p>{menuFor({ role, access: mine }).join(', ')}</p><p className="quiet">This account works in {WHERE[role]}.</p></section>
    <ul className="rows choices">{Object.entries(AREAS).filter(([k]) => !(k === 'accounts' && role === 'attendance')).map(([k, [title, text, options]]) => <li key={k}><label htmlFor={'may-' + k}><b>{title}</b><small>{text}</small></label>
      <Choose id={'may-' + k} value={mine[k]} disabled={NEEDS[k] && !mine[NEEDS[k]]} options={options} onChange={e => put({ ...mine, [k]: +e.target.value })} /></li>)}</ul>
    <Problem>{save.error}</Problem>
    <div className="actions savebar"><button disabled={save.busy || !changed} onClick={() => save.run(async () => { await api.saveAccess(all); await load.reload(); setDraft(null); setOk(true) })}>{save.busy ? 'Saving…' : 'Save the choices'}</button>
      {changed && <button className="plain" disabled={save.busy} onClick={() => setDraft(null)}>Undo</button>}{odd && <button className="link" disabled={save.busy} onClick={() => put(usual[role])}>Back to the usual choices</button>}{ok && !changed && <span className="good">Saved</span>}{changed && <span className="quiet">Not saved yet</span>}</div>
    <section><h2>Only you, always</h2><p>Your own account can do everything, so you cannot lock yourself out. No other account can open this page, create, rename or close a branch, delete a member, delete a service with names marked in it, or make an Administrator or General Overseer.</p></section></>
}
