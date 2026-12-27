import { useState } from 'react'
import * as api from '@api'
import { day, today } from '../words.js'
import { BranchField, Confirm, branchName, Empty, Field, Loading, Problem, useLoad, useSave } from '../ui.jsx'

const blank = { branch_id: '', title: '', body: '', event_on: '', event_time: '' }
export default function Posts({ me, may, branch, branches }) {
  const change = may('posts', 2), all = ['admin', 'overseer'].includes(me.role)
  const load = useLoad(() => api.posts(branch?.id)), [f, setF] = useState(null), [del, setDel] = useState(null), save = useSave()
  const bind = k => ({ value: f[k], onChange: e => setF({ ...f, [k]: e.target.value }) })
  return <><div className="top"><h1>Announcements</h1>{change && !f && <button onClick={() => setF(blank)}>Post an announcement</button>}</div>
    {f && <form className="panel" onSubmit={e => { e.preventDefault(); save.run(async () => { await api.addPost({ ...f, branch_id: f.branch_id || branch?.id || null, event_on: f.event_on || null }); setF(null); load.reload() }) }}>
      <div className="form"><Field label="Title" wide><input {...bind('title')} required maxLength={120} /></Field><Field label="Details" wide><textarea rows={4} {...bind('body')} /></Field>
        <BranchField {...{ branch, branches }} value={f.branch_id} onChange={v => setF({ ...f, branch_id: v })} all="Every branch" /><Field label="Event date, if there is one"><input type="date" min={today()} {...bind('event_on')} /></Field><Field label="Time"><input {...bind('event_time')} placeholder="6:30 PM" /></Field></div>
      <Problem>{save.error}</Problem><div className="actions"><button disabled={save.busy}>Post it</button><button type="button" className="plain" onClick={() => setF(null)}>Cancel</button></div></form>}
    {!load.data ? <Loading load={load} /> : !load.data.length ? <Empty>No announcements yet.</Empty> : load.data.map(p => <article className="post" key={p.id}><h3>{p.title}</h3><p>{p.body}</p>
      {p.event_on && <span className="when">{day(p.event_on)}{p.event_time && `, ${p.event_time}`}</span>} <small>{p.branch_id ? branchName(branches, p.branch_id) : 'Every branch'}, posted {day(p.created_at)}</small>
      {change && (all || p.branch_id === me.branch_id) && <button className="link" onClick={() => setDel(p)}>Remove</button>}</article>)}
    {del && <Confirm title="Remove announcement" yes="Remove it" onClose={() => setDel(null)} onYes={async () => { await api.deletePost(del.id); load.reload() }}>“{del.title}” will be removed.</Confirm>}
  </>
}
