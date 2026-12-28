import { useState } from 'react'
import * as api from '@api'
import { driveScript } from '../driveScript.js'
import { Confirm, Field, Loading, Problem, useLoad, useSave } from '../ui.jsx'

const time = t => new Date(t).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }), photos = n => `${n} ${n === 1 ? 'photo' : 'photos'}`

// Only the Administrator opens this page, because the script holds the secret code.
export default function Drive() {
  const load = useLoad(api.driveStatus), [note, setNote] = useState(''), [again, setAgain] = useState(false), [address, setAddress] = useState(''), save = useSave(), d = load.data
  if (!d) return <><h1>Photos in Google Drive</h1><Loading load={load} /></>
  const script = driveScript({ ...api.address, code: d.code }), quiet = d.last_seen && Date.now() - new Date(d.last_seen) > 3600000, on = d.url && d.last_seen
  return <><div className="top"><h1>Photos in Google Drive</h1></div><p>Members’ photos are kept only in the church’s Google Drive, in one folder for each branch. The app loads each photo from there when someone opens a profile.</p>
    <Problem>{load.error}</Problem>
    <section className="panel"><h2>{!on ? 'Not set up yet' : quiet ? 'It has stopped' : 'It is working'}</h2>
      {!on && <p>Photos cannot be added until the steps below are done. {!d.last_seen ? 'Google Drive has not called yet.' : 'The script runs. Only the web app address is missing.'}</p>}
      <p>{photos(d.saved)} in Google Drive.{d.waiting > 0 && ` ${photos(d.waiting)} still in Supabase, waiting to be moved.`}{d.last_seen && ` Google Drive last called on ${time(d.last_seen)}.`}</p>
      {on && quiet && <p>Google Drive calls every 10 minutes, but it has not called for more than an hour. Open the script in Google and run “start” again.</p>}
      <div className="actions"><button className="plain" onClick={load.reload}>Check again</button></div></section>
    <section><h2>Set it up once</h2><ol className="steps">
      <li>Sign in to the church’s Google account on a computer. The photos go to the Drive of the account you use.</li>
      <li>Press <b>Copy the script</b> here.<div className="actions"><button onClick={async () => { try { await navigator.clipboard.writeText(script); setNote('Script copied') } catch { setNote('Open “See the script” and copy it by hand') } }}>Copy the script</button><span className="good">{note}</span></div></li>
      <li>Open <a href="https://script.google.com/create" target="_blank" rel="noreferrer">script.google.com/create</a>. Delete what is in the box, paste the script, and press the save button.</li>
      <li>Choose <b>start</b> in the list at the top, and press <b>Run</b>. Google asks for permission. If it says it has not verified the app, press <b>Advanced</b>, then <b>Go to</b> your project. It says this about scripts you add yourself.</li>
      <li>Press <b>Deploy</b>, then <b>New deployment</b>. Press the wheel beside “Select type” and choose <b>Web app</b>. For “Execute as” choose <b>Me</b>, and for “Who has access” choose <b>Anyone</b>. Press <b>Deploy</b>, and copy the <b>Web app</b> address that ends in /exec.</li>
      <li>Paste the address here and press <b>Connect</b>.
        <form className="actions" onSubmit={e => { e.preventDefault(); save.run(async () => { await api.driveConnect(address.trim(), d.pass); setAddress(''); await load.reload() }) }}><Field label="Web app address"><input type="url" value={address} onChange={e => setAddress(e.target.value)} placeholder={d.url || 'https://script.google.com/macros/s/…/exec'} required /></Field><button disabled={save.busy}>{save.busy ? 'Trying it…' : 'Connect'}</button></form><Problem>{save.error}</Problem></li></ol>
      <details><summary>See the script</summary><pre className="code">{script}</pre></details></section>
    <section><h2>Good to know</h2><ul className="steps">
      <li>“Anyone” lets phones reach the script. It does not make the photos public. The script opens a photo only with a pass from this app, which works for one photo and for 10 minutes, and only accounts that may see that member get one.</li>
      <li>Google Drive has the only copy. If someone deletes the folder, or a photo in it, the photo is lost once it leaves the Drive bin. Do not share the folder with people who should not see the photos.</li>
      <li>When you delete a member, refuse a form or change a photo, the old photo goes to the Drive bin.</li>
      <li>The script holds a secret code, so do not share it.</li></ul>
      <button className="link" onClick={() => setAgain(true)}>Make a new script</button></section>
    {again && <Confirm title="Make a new script" yes="Make a new script" onClose={() => setAgain(false)} onYes={async () => { await api.driveRestart(); setNote(''); await load.reload() }}>Do this only if someone else has seen the script. Photos will not show until you paste the new script over the old one, in the same Google account, and do steps 4 to 6 again. The photos stay in Drive.</Confirm>}</>
}
