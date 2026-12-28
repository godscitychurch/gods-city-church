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
    <Share me={me} branch={branch} reload={reloadBranches} />
    {me.role === 'admin' && <Offices branch={branch} branches={branches} again={load.data} />}
    <section className="noprint"><h2>Waiting to be checked</h2>{!load.data ? <Loading load={load} /> : !load.data.forms.length ? <Empty>No forms are waiting.</Empty> : <ul className="rows">{load.data.forms.map(f => <li key={f.id}><span className="person"><Avatar member={f.details} /><span>{fullName(f.details)}<small>{f.details.phone}, sent {day(f.sent_at)}{!branch && `, ${branchName(branches, f.branch_id)}`}</small></span></span><button onClick={() => setOpen(f)}>Check</button></li>)}</ul>}</section>
    {open && <Check f={open} people={load.data.people.filter(p => p.branch_id === open.branch_id)} deps={load.data.deps} onClose={() => setOpen(null)} onDone={() => { setOpen(null); load.reload() }} />}</>
}

// Only the Administrator sees this. An office shows on a profile after it is approved here.
function Offices({ branch, branches, again }) {
  const load = useLoad(async () => { const [asked, deps] = await Promise.all([api.officesAsked(branch?.id), api.departments(branch?.id)]); return { asked, deps } }, [again]), save = useSave(), name = id => load.data.deps.find(d => d.id === id)?.name
  const answer = (m, yes) => save.run(async () => { await api.decideOffice(m.id, yes); await load.reload() })
  if (!load.data) return load.error ? <Loading load={load} /> : null
  return <section className="noprint offices"><h2>Offices waiting for your approval</h2><Problem>{save.error}</Problem>{!load.data.asked.length ? <Empty>No office is waiting.</Empty> : <ul className="rows">{load.data.asked.map(m => <li key={m.id}><span><b>{fullName(m)}</b><small>Asked for {name(m.office_asked)}{m.office_id && `, now ${name(m.office_id)}`}</small><small>{memberNo(m)}{!branch && `, ${branchName(branches, m.branch_id)}`}</small></span><span className="both"><button className="plain" disabled={save.busy} onClick={() => answer(m, false)}>Refuse</button><button disabled={save.busy} onClick={() => answer(m, true)}>Approve</button></span></li>)}</ul>}</section>
}

// One link for the whole church. Each branch can still stop taking forms, and then it is not on the form's list.
function Share({ me, branch, reload }) {
  const load = useLoad(async () => ({ code: await api.formLink() })), [note, setNote] = useState(''), [renew, setRenew] = useState(false), save = useSave(), code = load.data?.code
  const link = `${api.demo ? 'https://your-church-app.example/' : location.origin + location.pathname}#join-${code}`
  const qr = useMemo(() => { const q = qrcode(0, 'M'); q.addData(link); q.make(); return q.createDataURL(6, 12) }, [link])
  const take = yes => save.run(async () => { await api.changeBranch(branch.id, { form_open: yes }); reload() })
  if (!code) return <Loading load={load} />
  return <section className="panel share"><PrintHead>Fill in your profile</PrintHead><img src={qr} alt="QR code for the members’ form" /><div><h2>One form for every branch</h2><p>Members choose their own branch on the form. Print the code for the notice board, or send the link on WhatsApp.</p><p className="linkbox">{link}</p>
    <div className="actions"><button onClick={async () => { try { await navigator.clipboard.writeText(link); setNote('Link copied') } catch { setNote('Press and hold the link to copy it') } }}>Copy the link</button><PrintButton>Print the code</PrintButton><button className="plain" onClick={() => { if (api.demo) location.hash = 'join-' + code; else open(link, '_blank') }}>See the form</button><span className="good">{note}</span></div>
    {branch?.active && !branch.form_open && <p className="noprint">{branch.name} is not on the form now, so its members cannot choose it.</p>}
    <div className="actions">{branch?.active && <button className="link" disabled={save.busy} onClick={() => take(!branch.form_open)}>{branch.form_open ? `Take ${branch.name} off the form` : `Put ${branch.name} back on the form`}</button>}{me.role === 'admin' && <button className="link" onClick={() => setRenew(true)}>Make a new link</button>}</div><Problem>{save.error}</Problem></div>
    {renew && <Confirm title="Make a new link" yes="Make a new link" onClose={() => setRenew(false)} onYes={async () => { await api.newFormLink(); await load.reload() }}>The old link and any printed code will stop working in every branch.</Confirm>}</section>
}

const digits = s => String(s || '').replace(/\D/g, '').slice(-9), plain = s => String(s || '').toLowerCase().trim()
function Check({ f, people, deps, onClose, onDone }) {
  const d = f.details, save = useSave(), pic = useLoad(() => api.formPhoto(f.id), [f.id])
  const guess = people.find(p => plain(p.surname) === plain(d.surname) && plain(p.first_name) === plain(d.first_name)) || people.find(p => digits(p.phone).length === 9 && digits(p.phone) === digits(d.phone) && plain(p.first_name) === plain(d.first_name))
  const [how, setHow] = useState(guess ? 'old' : 'new'), [who, setWho] = useState(guess?.id || null)
  const facts = { Sex: d.sex === 'male' ? 'Male' : 'Female', 'Date of birth': day(d.birth_date), Phone: d.phone, WhatsApp: d.whatsapp, Address: d.address, 'Marital status': MARITAL[d.marital_status], Occupation: d.occupation, 'Generational groups': inList(d, LISTS.group, deps), Departments: inList(d, LISTS.department, deps), 'Office asked for': inList(d, LISTS.office, deps), 'Date joined': day(d.joined_on), 'Baptised in water': d.water_baptised === 'true' && 'Yes', 'Baptised in the Holy Ghost': d.holy_ghost_baptised === 'true' && 'Yes', 'Emergency contact': [d.emergency_name, d.emergency_phone].filter(Boolean).join(', ') }
  return <Dialog wide title={fullName(d)} onClose={onClose}><div className="profile"><Avatar member={d} size={96} src={pic.data} /><small>Sent {day(f.sent_at)}</small></div><Problem>{pic.error}</Problem><dl className="facts">{Object.entries(facts).filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    <div className="form" style={{ marginTop: 20 }}><Field label="Add as"><Choose value={how} onChange={e => setHow(e.target.value)} options={{ new: 'A new member', old: 'Someone already in the list' }} /></Field>{how === 'old' && <PersonPicker people={people} value={who} onChange={setWho} label="Member in the list" />}</div>
    {guess && <p className="quiet" style={{ marginTop: 10 }}>{guess.name}, {memberNo(guess)}, looks like the same person. Their profile will be filled in, and nothing they left empty will be wiped.</p>}
    {d.office_id && <p className="quiet" style={{ marginTop: 10 }}>The office shows on the profile after the Administrator approves it.</p>}
    <Problem>{save.error}</Problem><div className="actions"><button disabled={save.busy} onClick={() => save.run(async () => { if (how === 'old' && !who) throw new Error('Choose the member in the list.'); await api.acceptForm(f.id, how === 'old' ? who : null); onDone() })}>{how === 'old' ? 'Fill in their profile' : 'Add this member'}</button><button className="plain" disabled={save.busy} onClick={() => save.run(async () => { await api.refuseForm(f.id); onDone() })}>Refuse and delete</button></div></Dialog>
}

// The public page. It opens from the link, needs no account, has no way into the app, and never shows anyone else's details.
export function Join({ code }) {
  const load = useLoad(async () => ({ form: await api.openForm(code) }), [code]), [f, setF] = useState({}), [photo, setPhoto] = useState(null), [sent, setSent] = useState(false), [to, setTo] = useState(null), save = useSave(), pic = useSave()
  const sendPhoto = way => pic.run(async () => { await api.sendFormPhoto(way, photo); setTo(null) })
  const bind = k => ({ value: f[k] || '', onChange: e => setF({ ...f, [k]: e.target.value }) }), tick = k => ({ type: 'checkbox', checked: !!f[k], onChange: e => setF({ ...f, [k]: e.target.checked }) })
  const form = load.data?.form, at = f.branch_id ?? form?.chosen ?? (form?.branches.length === 1 ? form.branches[0].id : ''), mine = form?.branches.find(b => b.id === at), line = mine?.name || 'Members’ form'
  if (sent && to) return <Gate line={line}><h2>Thank you, {f.first_name}</h2><p>Your details have been sent to the church office. {pic.error ? 'Your photo has not been sent yet.' : 'Your photo is still being sent. Keep this page open.'}</p><Problem>{pic.error}</Problem>{pic.error && <div className="actions"><button disabled={pic.busy} onClick={() => sendPhoto(to)}>Send the photo again</button><button className="plain" onClick={() => setTo(null)}>Leave out the photo</button></div>}</Gate>
  if (sent) return <Gate line={line}><h2>Thank you, {f.first_name}</h2><p>Your details have been sent to the church office. You do not need an account, and there is nothing more to do.</p><div><button onClick={() => { setF({ branch_id: at }); setPhoto(null); setSent(false) }}>Fill it for another person</button></div></Gate>
  if (!load.data) return <Gate line={line}><Loading load={load} /></Gate>
  if (!form?.branches.length) return <Gate line={line}><h2>This form is not open</h2><p>The link may be old, or no branch is taking forms now. Ask the church office.</p></Gate>
  return <Gate line={line}><div><h2>Fill in your profile</h2><p className="quiet">You do not need an account. Only the church office can read what you send.</p></div>
    <form onSubmit={e => { e.preventDefault(); save.run(async () => { const way = await api.sendForm(code, { ...f, branch_id: at }); setSent(true); scrollTo(0, 0); if (photo && way) { setTo(way); sendPhoto(way) } }) }}><div className="form">
      <Field label="Your branch" wide><Choose value={at} onChange={e => setF({ ...f, branch_id: e.target.value, group_ids: [], department_ids: [], office_id: '' })} blank="Choose your branch" required options={Object.fromEntries(form.branches.map(b => [b.id, b.name]))} /></Field>
      <Field label="Surname"><input {...bind('surname')} autoComplete="family-name" required maxLength={60} /></Field><Field label="First name"><input {...bind('first_name')} autoComplete="given-name" required maxLength={60} /></Field><Field label="Other names"><input {...bind('other_names')} maxLength={60} /></Field>
      <Field label="Sex"><Choose {...bind('sex')} blank="Choose" required options={{ male: 'Male', female: 'Female' }} /></Field><Field label="Phone number"><input type="tel" {...bind('phone')} autoComplete="tel" required minLength={9} maxLength={20} /></Field><Field label="WhatsApp, if different"><input type="tel" {...bind('whatsapp')} maxLength={20} /></Field>
      <Field label="Date of birth"><input type="date" min="1900-01-01" max={today()} {...bind('birth_date')} /></Field><Field label="Marital status"><Choose {...bind('marital_status')} blank="Choose" options={MARITAL} /></Field><Field label="Occupation"><input {...bind('occupation')} maxLength={60} /></Field>
      <Field label="Where you live" wide><input {...bind('address')} maxLength={200} /></Field>
      <Field label="Office you hold" hint={mine ? 'It shows after the church approves it.' : 'Choose your branch first.'}><Choose {...bind('office_id')} blank="None" options={Object.fromEntries((mine?.offices || []).map(d => [d.id, d.name]))} /></Field><Field label="When you joined the church"><input type="date" min="1900-01-01" max={today()} {...bind('joined_on')} /></Field>
      {mine && <><ChooseMany label="Your groups, one or more" value={f.group_ids || []} options={mine.groups} onChange={v => setF({ ...f, group_ids: v })} />
        <ChooseMany label="Departments you work in, one or more" value={f.department_ids || []} options={mine.departments} onChange={v => setF({ ...f, department_ids: v })} /></>}
      <label className="check"><input {...tick('water_baptised')} />Baptised in water</label><label className="check"><input {...tick('holy_ghost_baptised')} />Baptised in the Holy Ghost</label>
      <Field label="Person to call in an emergency"><input {...bind('emergency_name')} maxLength={60} /></Field><Field label="Their phone number"><input type="tel" {...bind('emergency_phone')} maxLength={20} /></Field>
      {form.photos && <div className="wide person" style={{ gap: 16 }}><Avatar member={f} size={72} src={photo} /><label className="upload">{photo ? 'Change your photo' : 'Add your photo'}<input type="file" accept="image/*" onChange={e => { const file = e.target.files[0]; if (file) pic.run(async () => setPhoto(await shrink(file))) }} /></label></div>}</div>
    <Problem>{pic.error || save.error}</Problem><div className="actions"><button disabled={save.busy}>{save.busy ? 'Sending…' : 'Send to the church'}</button></div></form></Gate>
}
