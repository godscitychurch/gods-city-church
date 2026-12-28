import { useMemo, useState } from 'react'
import qrcode from 'qrcode-generator'
import * as api from '@api'
import { LISTS, day, fullName, inList, memberNo, today } from '../words.js'
import { Avatar, Choose, ChooseMany, Confirm, Dialog, Empty, Field, Loading, PersonPicker, PrintButton, PrintHead, Problem, branchName, shrink, useLoad, useSave } from '../ui.jsx'
import { Gate } from './SignIn.jsx'
import { MARITAL } from './Members.jsx'

// Share the link, and check what people sent.
export function Forms({ me, branch, branches, reloadBranches }) {
  const load = useLoad(async () => { const [forms, people, deps] = await Promise.all([api.forms(branch?.id), api.members(branch?.id), api.departments(branch?.id)]); return { forms, people: people.map(p => ({ ...p, name: fullName(p) })), deps } }), [open, setOpen] = useState(null)
  return <><div className="top"><h1>Members’ forms</h1></div><p>Members fill their own profile from a link, with no account. Each form waits here until you add it.</p>
    {branch ? <Share key={branch.form_code} branch={branch} reload={reloadBranches} /> : <p className="quiet">Each branch has its own link. Choose a branch at the top to see it.</p>}
    {me.role === 'admin' && <Offices branch={branch} branches={branches} again={load.data} />}
    <section className="noprint"><h2>Waiting to be checked</h2>{!load.data ? <Loading load={load} /> : !load.data.forms.length ? <Empty>No forms are waiting.</Empty> : <ul className="rows">{load.data.forms.map(f => <li key={f.id}><span className="person"><Avatar member={f.details} src={f.photo} /><span>{fullName(f.details)}<small>{f.details.phone}, sent {day(f.sent_at)}{!branch && `, ${branchName(branches, f.branch_id)}`}</small></span></span><button onClick={() => setOpen(f)}>Check</button></li>)}</ul>}</section>
    {open && <Check f={open} people={load.data.people.filter(p => p.branch_id === open.branch_id)} deps={load.data.deps} onClose={() => setOpen(null)} onDone={() => { setOpen(null); load.reload() }} />}</>
}

// Only the Administrator sees this. An office shows on a profile after it is approved here.
function Offices({ branch, branches, again }) {
  const load = useLoad(async () => { const [asked, deps] = await Promise.all([api.officesAsked(branch?.id), api.departments(branch?.id)]); return { asked, deps } }, [again]), save = useSave(), name = id => load.data.deps.find(d => d.id === id)?.name
  const answer = (m, yes) => save.run(async () => { await api.decideOffice(m.id, yes); await load.reload() })
  if (!load.data) return load.error ? <Loading load={load} /> : null
  return <section className="noprint offices"><h2>Offices waiting for your approval</h2><Problem>{save.error}</Problem>{!load.data.asked.length ? <Empty>No office is waiting.</Empty> : <ul className="rows">{load.data.asked.map(m => <li key={m.id}><span><b>{fullName(m)}</b><small>Asked for {name(m.office_asked)}{m.office_id && `, now ${name(m.office_id)}`}</small><small>{memberNo(m)}{!branch && `, ${branchName(branches, m.branch_id)}`}</small></span><span className="both"><button className="plain" disabled={save.busy} onClick={() => answer(m, false)}>Refuse</button><button disabled={save.busy} onClick={() => answer(m, true)}>Approve</button></span></li>)}</ul>}</section>
}

function Share({ branch, reload }) {
  const link = `${api.demo ? 'https://your-church-app.example/' : location.origin + location.pathname}#join-${branch.form_code}`, [note, setNote] = useState(''), [renew, setRenew] = useState(false), save = useSave()
  const qr = useMemo(() => { const q = qrcode(0, 'M'); q.addData(link); q.make(); return q.createDataURL(6, 12) }, [link])
  if (!branch.form_open || !branch.active) return <section className="panel"><h2>The form is closed</h2><p>Nobody can send a form for {branch.name} now.</p>{branch.active && <button disabled={save.busy} onClick={() => save.run(async () => { await api.changeBranch(branch.id, { form_open: true }); reload() })}>Open the form</button>}<Problem>{save.error}</Problem></section>
  return <section className="panel share"><PrintHead>{branch.name}</PrintHead><img src={qr} alt="QR code for the members’ form" /><div><h2>The form for {branch.name}</h2><p>Print the code for the notice board, or send the link on WhatsApp.</p><p className="linkbox">{link}</p>
    <div className="actions"><button onClick={async () => { try { await navigator.clipboard.writeText(link); setNote('Link copied') } catch { setNote('Press and hold the link to copy it') } }}>Copy the link</button><PrintButton>Print the code</PrintButton><button className="plain" onClick={() => { location.hash = 'join-' + branch.form_code }}>See the form</button><span className="good">{note}</span></div>
    <div className="actions"><button className="link" onClick={() => save.run(async () => { await api.changeBranch(branch.id, { form_open: false }); reload() })}>Close the form</button><button className="link" onClick={() => setRenew(true)}>Make a new link</button></div><Problem>{save.error}</Problem></div>
    {renew && <Confirm title="Make a new link" yes="Make a new link" onClose={() => setRenew(false)} onYes={async () => { await api.newFormLink(branch.id); reload() }}>The old link and any printed code will stop working.</Confirm>}</section>
}

const digits = s => String(s || '').replace(/\D/g, '').slice(-9), plain = s => String(s || '').toLowerCase().trim()
function Check({ f, people, deps, onClose, onDone }) {
  const d = f.details, save = useSave()
  const guess = people.find(p => plain(p.surname) === plain(d.surname) && plain(p.first_name) === plain(d.first_name)) || people.find(p => digits(p.phone).length === 9 && digits(p.phone) === digits(d.phone) && plain(p.first_name) === plain(d.first_name))
  const [how, setHow] = useState(guess ? 'old' : 'new'), [who, setWho] = useState(guess?.id || null)
  const facts = { Sex: d.sex === 'male' ? 'Male' : 'Female', 'Date of birth': day(d.birth_date), Phone: d.phone, WhatsApp: d.whatsapp, Address: d.address, 'Marital status': MARITAL[d.marital_status], Occupation: d.occupation, 'Generational group': deps.find(x => x.id === d.group_id)?.name, Departments: inList(d, LISTS.department, deps), 'Office asked for': inList(d, LISTS.office, deps), 'Date joined': day(d.joined_on), 'Baptised in water': d.water_baptised === 'true' && 'Yes', 'Baptised in the Holy Ghost': d.holy_ghost_baptised === 'true' && 'Yes', 'Emergency contact': [d.emergency_name, d.emergency_phone].filter(Boolean).join(', ') }
  return <Dialog wide title={fullName(d)} onClose={onClose}><div className="profile"><Avatar member={d} size={96} src={f.photo} /><small>Sent {day(f.sent_at)}</small></div><dl className="facts">{Object.entries(facts).filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    <div className="form" style={{ marginTop: 20 }}><Field label="Add as"><Choose value={how} onChange={e => setHow(e.target.value)} options={{ new: 'A new member', old: 'Someone already in the list' }} /></Field>{how === 'old' && <PersonPicker people={people} value={who} onChange={setWho} label="Member in the list" />}</div>
    {guess && <p className="quiet" style={{ marginTop: 10 }}>{guess.name}, {memberNo(guess)}, looks like the same person. Their profile will be filled in, and nothing they left empty will be wiped.</p>}
    {d.office_id && <p className="quiet" style={{ marginTop: 10 }}>The office shows on the profile after the Administrator approves it.</p>}
    <Problem>{save.error}</Problem><div className="actions"><button disabled={save.busy} onClick={() => save.run(async () => { if (how === 'old' && !who) throw new Error('Choose the member in the list.'); await api.acceptForm(f.id, how === 'old' ? who : null); onDone() })}>{how === 'old' ? 'Fill in their profile' : 'Add this member'}</button><button className="plain" disabled={save.busy} onClick={() => save.run(async () => { await api.refuseForm(f.id); onDone() })}>Refuse and delete</button></div></Dialog>
}

// The public page. It opens from the link, needs no account, and never shows anyone else's details.
export function Join({ code, back }) {
  const load = useLoad(async () => ({ form: await api.openForm(code) }), [code]), [f, setF] = useState({}), [photo, setPhoto] = useState(null), [sent, setSent] = useState(false), save = useSave(), pic = useSave()
  const bind = k => ({ value: f[k] || '', onChange: e => setF({ ...f, [k]: e.target.value }) }), tick = k => ({ type: 'checkbox', checked: !!f[k], onChange: e => setF({ ...f, [k]: e.target.checked }) })
  const form = load.data?.form, line = form ? form.branch : 'Members’ form'
  if (sent) return <Gate line={line}><h2>Thank you, {f.first_name}</h2><p>Your details have been sent to the church office. You do not need an account, and there is nothing more to do.</p><div><button onClick={() => { setF({}); setPhoto(null); setSent(false) }}>Fill it for another person</button></div></Gate>
  if (!load.data) return <Gate line={line}><Loading load={load} /></Gate>
  if (!form) return <Gate line={line}><h2>This form is not open</h2><p>The link may be old. Ask the church office for the new one.</p></Gate>
  return <Gate line={line}>{back && <div><button className="link" onClick={back}>Back to the app</button></div>}<div><h2>Fill in your profile</h2><p className="quiet">You do not need an account. Only the church office can read what you send.</p></div>
    <form onSubmit={e => { e.preventDefault(); save.run(async () => { await api.sendForm(code, f, photo); setSent(true); scrollTo(0, 0) }) }}><div className="form">
      <Field label="Surname"><input {...bind('surname')} autoComplete="family-name" required maxLength={60} /></Field><Field label="First name"><input {...bind('first_name')} autoComplete="given-name" required maxLength={60} /></Field><Field label="Other names"><input {...bind('other_names')} maxLength={60} /></Field>
      <Field label="Sex"><Choose {...bind('sex')} blank="Choose" required options={{ male: 'Male', female: 'Female' }} /></Field><Field label="Phone number"><input type="tel" {...bind('phone')} autoComplete="tel" required minLength={9} maxLength={20} /></Field><Field label="WhatsApp, if different"><input type="tel" {...bind('whatsapp')} maxLength={20} /></Field>
      <Field label="Date of birth"><input type="date" min="1900-01-01" max={today()} {...bind('birth_date')} /></Field><Field label="Marital status"><Choose {...bind('marital_status')} blank="Choose" options={MARITAL} /></Field><Field label="Occupation"><input {...bind('occupation')} maxLength={60} /></Field>
      <Field label="Where you live" wide><input {...bind('address')} maxLength={200} /></Field>
      <Field label="Your group"><Choose {...bind('group_id')} blank="None" options={Object.fromEntries((form.groups || []).map(d => [d.id, d.name]))} /></Field><Field label="Office you hold" hint="It shows after the church approves it."><Choose {...bind('office_id')} blank="None" options={Object.fromEntries((form.offices || []).map(d => [d.id, d.name]))} /></Field><Field label="When you joined the church"><input type="date" min="1900-01-01" max={today()} {...bind('joined_on')} /></Field>
      <ChooseMany label="Departments you work in, one or more" value={f.department_ids || []} options={form.departments} onChange={v => setF({ ...f, department_ids: v })} />
      <label className="check"><input {...tick('water_baptised')} />Baptised in water</label><label className="check"><input {...tick('holy_ghost_baptised')} />Baptised in the Holy Ghost</label>
      <Field label="Person to call in an emergency"><input {...bind('emergency_name')} maxLength={60} /></Field><Field label="Their phone number"><input type="tel" {...bind('emergency_phone')} maxLength={20} /></Field>
      <div className="wide person" style={{ gap: 16 }}><Avatar member={f} size={72} src={photo} /><label className="upload">{photo ? 'Change your photo' : 'Add your photo'}<input type="file" accept="image/*" onChange={e => { const file = e.target.files[0]; if (file) pic.run(async () => setPhoto(await shrink(file, 300, .75))) }} /></label></div></div>
    <Problem>{pic.error || save.error}</Problem><div className="actions"><button disabled={save.busy}>{save.busy ? 'Sending…' : 'Send to the church'}</button></div></form></Gate>
}
