import { useState } from 'react'
import * as api from '@api'
import logo from '../assets/logo.png'
import { CHURCH, kindNames, kindOf } from '../words.js'
import { Choose, Field, Password, Problem, Scene, Tabs, installed, useLoad, useSave } from '../ui.jsx'

export const Gate = ({ children, line = 'Members, attendance, giving and welfare in one place.' }) => <div className="gate">
  <div className="art"><img src={logo} alt="" /><h1>{CHURCH}</h1><p>{line}</p><Scene /></div>
  <div className="box">{children}</div></div>

export const Setup = () => <Gate><h2>One step left</h2><p>The app is not connected to its database yet. Put the Supabase address and publishable key in src/config.js.</p></Gate>

export function SignIn() {
  const [tab, setTab] = useState('in'), [sent, setSent] = useState('')
  return <Gate>{sent ? <><h2>{sent === 'reset' ? 'Check your email' : 'Account requested'}</h2>
    <p>{sent === 'reset' ? 'If that email has an account, a link to choose a new password is on its way.' : 'Thank you. The administrator will check your request and approve it. If you received an email from us, open its link first. After that, sign in here.'}</p>
    <div><button onClick={() => { setSent(''); setTab('in') }}>Go to sign in</button></div></>
    : <><Tabs tabs={{ in: 'Sign in', up: 'Create an account' }} value={tab === 'forgot' ? 'in' : tab} onChange={setTab} />
      {tab === 'in' && <In forgot={() => setTab('forgot')} />}{tab === 'up' && <Up done={() => setSent('up')} />}{tab === 'forgot' && <Forgot done={() => setSent('reset')} />}<div className="also"><a href="#news">Church news</a>{!installed() && <a href="#app">Get the app on your phone</a>}</div></>}</Gate>
}

function In({ forgot }) {
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), save = useSave()
  return <form onSubmit={e => { e.preventDefault(); save.run(() => api.signIn(email.trim(), password)) }}>
    <Field label="Email"><input type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="username" required /></Field>
    <Field label="Password"><Password value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" required /></Field>
    <Problem>{save.error}</Problem>
    <div className="actions"><button disabled={save.busy}>{save.busy ? 'Signing in…' : 'Sign in'}</button><button type="button" className="link" onClick={forgot}>Forgot password</button></div></form>
}

function Forgot({ done }) {
  const [email, setEmail] = useState(''), save = useSave()
  return <form onSubmit={e => { e.preventDefault(); save.run(async () => { await api.sendReset(email.trim()); done() }) }}>
    <h2>Choose a new password</h2><Field label="Email"><input type="email" value={email} onChange={e => setEmail(e.target.value)} required /></Field>
    <Problem>{save.error}</Problem><div className="actions"><button disabled={save.busy}>Send the link</button></div></form>
}

function Up({ done }) {
  const places = useLoad(async () => { const [branches, kinds] = await Promise.all([api.signupBranches(), api.kinds()]); return { branches, kinds } }), [f, setF] = useState({ full_name: '', phone: '', email: '', password: '', role: '', branch_id: '' }), save = useSave()
  const bind = k => ({ value: f[k], onChange: e => setF({ ...f, [k]: e.target.value }) })
  const kinds = places.data?.kinds || []
  return <form onSubmit={e => { e.preventDefault(); save.run(async () => { await api.signUp({ ...f, full_name: f.full_name.trim(), email: f.email.trim() }); done() }) }}>
    <Field label="Full name"><input {...bind('full_name')} autoComplete="name" required minLength={3} /></Field>
    <Field label="Phone number"><input type="tel" {...bind('phone')} autoComplete="tel" required minLength={9} /></Field>
    <Field label="Kind of account" hint={places.error}><Choose {...bind('role')} blank="Choose the kind of account" required options={kindNames(kinds)} /></Field>
    {!kindOf(kinds, f.role)?.every_branch && <Field label="Your branch"><Choose {...bind('branch_id')} blank="Choose your branch" required options={Object.fromEntries((places.data?.branches || []).map(b => [b.id, b.name]))} /></Field>}
    <Field label="Email"><input type="email" {...bind('email')} autoComplete="username" required /></Field>
    <Field label="Password" hint="At least 8 characters"><Password {...bind('password')} autoComplete="new-password" required minLength={8} /></Field>
    <Problem>{save.error}</Problem><div className="actions"><button disabled={save.busy}>{save.busy ? 'Sending…' : 'Request my account'}</button></div>
  </form>
}

export function NewPassword({ onDone }) {
  const [password, setPassword] = useState(''), save = useSave()
  return <Gate><form onSubmit={e => { e.preventDefault(); save.run(async () => { await api.setPassword(password); onDone() }) }}><h2>Choose a new password</h2>
    <Field label="New password" hint="At least 8 characters"><Password value={password} onChange={e => setPassword(e.target.value)} autoComplete="new-password" required minLength={8} /></Field>
    <Problem>{save.error}</Problem><div className="actions"><button disabled={save.busy}>Save and continue</button></div></form></Gate>
}

export function Waiting({ me, again }) {
  const waiting = me.status === 'pending'
  return <Gate><h2>{waiting ? `Thank you, ${me.full_name}` : 'This account is not active'}</h2>
    {waiting ? <><p>Your account is waiting for approval. You asked for:</p><dl className="facts"><div><dt>Account</dt><dd>{me.requested_kind}</dd></div>{me.requested_branch && <div><dt>Branch</dt><dd>{me.requested_branch}</dd></div>}</dl><p>Come back after the administrator or the General Overseer has approved it.</p></>
      : <p>Speak to the church administrator if you think this is a mistake.</p>}
    <div className="actions"><button onClick={again}>Check again</button><button className="plain" onClick={api.signOut}>Sign out</button></div></Gate>
}
