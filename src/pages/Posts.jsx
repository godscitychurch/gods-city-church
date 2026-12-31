import { useState } from 'react'
import * as api from '@api'
import { POSTS, day, leads, today } from '../words.js'
import { BranchField, Choose, Confirm, Dialog, Empty, Field, Loading, Problem, ShareBox, branchName, newsLink, useLoad, useSave } from '../ui.jsx'

const BLANK = { branch_id: '', kind: 'announcement', for_members: '', title: '', body: '', author: '', link: '', event_on: '', event_time: '', comments_open: true }
const READERS = { yes: 'Everyone, on the church news page', no: 'Only people with an account' }

// Everyone with an account reads the posts here. The ones for members also show on the church news page, which needs no account.
export default function Posts({ me, may, branch, branches }) {
  const change = may('posts', 2), all = leads(me), load = useLoad(() => api.posts(branch?.id)), [edit, setEdit] = useState(null), [del, setDel] = useState(null), [talk, setTalk] = useState(null)
  return <><div className="top"><h1>Church news</h1>{change && <button onClick={() => setEdit(BLANK)}>Write a post</button>}</div>
    {change && <ShareBox link={newsLink('')} head="Church news" title="The church news page" alt="QR code for the church news page" see="See the page" onSee={() => { if (api.demo) location.hash = 'news'; else open(newsLink(''), '_blank') }}>Members read it without an account, and it does not lead to the sign-in page. Send the link on WhatsApp, or print the code.</ShareBox>}
    {change && <Waiting me={me} branch={branch} />}
    {!load.data ? <Loading load={load} /> : !load.data.length ? <Empty>Nothing has been posted yet.</Empty> : load.data.map(p => <article className="post" key={p.id}><span className="tag">{POSTS[p.kind].one}</span> <span className={'tag' + (p.for_members ? ' warn' : ' off')}>{p.for_members ? 'On the church news page' : 'Accounts only'}</span>
      <h3>{p.title}</h3>{p.event_on && <p className="when">{day(p.event_on)}{p.event_time && `, ${p.event_time}`}</p>}{p.body.length > 400 ? <details><summary>Read it</summary><p>{p.body}</p></details> : <p>{p.body}</p>}{p.link && <p><a href={p.link} target="_blank" rel="noopener noreferrer">Open the file or link</a></p>}
      <small>{[p.branch_id ? branchName(branches, p.branch_id) : 'Every branch', p.author && `by ${p.author}`, `posted ${day(p.created_at)}`].filter(Boolean).join(', ')}</small>
      {change && (all || p.branch_id === me.branch_id) && <div><button className="link" onClick={() => setEdit(p)}>Change</button>{p.for_members && <button className="link" onClick={() => setTalk(p)}>Comments</button>}<button className="link" onClick={() => setDel(p)}>Remove</button></div>}</article>)}
    {edit && <Editor p={edit} branch={branch} branches={branches} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); load.reload() }} />}
    {talk && <Talk post={talk} onClose={() => setTalk(null)} />}
    {del && <Confirm title="Remove this post" yes="Remove it" onClose={() => setDel(null)} onYes={async () => { await api.deletePost(del.id); load.reload() }}>“{del.title}” will be removed{del.for_members && ', also from the church news page'}.</Confirm>}
  </>
}

// Comments that members sent and nobody has checked yet. The Administrator can also let them show at once.
function Waiting({ me, branch }) {
  const load = useLoad(async () => ({ list: await api.commentsWaiting(branch?.id), first: await api.commentsChecked() })), save = useSave(), d = load.data
  const act = fn => save.run(async () => { await fn(); await load.reload() })
  if (!d) return load.error ? <Loading load={load} /> : null
  return <section className="comments"><h2>Comments waiting to be checked</h2><Problem>{save.error}</Problem>{!d.list.length ? <Empty>No comments are waiting.</Empty> : <ul className="rows">{d.list.map(c => <li key={c.id}><span><b>{c.name}</b><span className="said">{c.body}</span><small>On “{c.posts.title}”, {day(c.created_at)}</small></span><span className="both"><button className="plain" disabled={save.busy} onClick={() => act(() => api.removeComment(c.id))}>Remove</button><button disabled={save.busy} onClick={() => act(() => api.showComment(c.id))}>Show it</button></span></li>)}</ul>}
    {me.role === 'admin' && <label className="check"><input type="checkbox" checked={d.first} disabled={save.busy} onChange={e => { const yes = e.target.checked; act(() => api.setCommentsChecked(yes)) }} />Check comments before they show on the page</label>}</section>
}

function Talk({ post, onClose }) {
  const load = useLoad(() => api.commentsOf(post.id)), save = useSave()
  return <Dialog title={`Comments on ${post.title}`} onClose={onClose}><Problem>{save.error}</Problem>{!load.data ? <Loading load={load} /> : !load.data.length ? <Empty>No comments show on this post.</Empty> : <ul className="rows">{load.data.map(c => <li key={c.id}><span><b>{c.name}</b><span className="said">{c.body}</span><small>{day(c.created_at)}</small></span><button className="plain" disabled={save.busy} onClick={() => save.run(async () => { await api.removeComment(c.id); await load.reload() })}>Remove</button></li>)}</ul>}</Dialog>
}

function Editor({ p, branch, branches, onClose, onSaved }) {
  const [f, setF] = useState(() => ({ ...Object.fromEntries(Object.keys(BLANK).map(k => [k, p[k] ?? ''])), for_members: p.id ? p.for_members ? 'yes' : 'no' : '' })), save = useSave(), bind = k => ({ value: f[k], onChange: e => setF({ ...f, [k]: e.target.value }) })
  const send = async () => {
    const { branch_id, ...rest } = f, row = { ...rest, title: f.title.trim(), author: f.author.trim(), link: f.link.trim(), for_members: f.for_members === 'yes', event_on: f.event_on || null }
    if (row.link && !/^https:\/\/\S+$/i.test(row.link)) throw new Error('The link must start with https:// and have no spaces.')
    await (p.id ? api.changePost(p.id, row) : api.addPost({ ...row, branch_id: branch_id || branch?.id || null })); onSaved()
  }
  return <Dialog wide title={p.id ? 'Change the post' : 'Write a post'} onClose={onClose}><form onSubmit={e => { e.preventDefault(); save.run(send) }}><div className="form">
    <Field label="Kind of post"><Choose {...bind('kind')} options={Object.fromEntries(Object.entries(POSTS).map(([k, x]) => [k, x.one]))} /></Field>
    <Field label="Who can read it"><Choose {...bind('for_members')} blank="Choose" required options={READERS} /></Field>
    {!p.id && <BranchField {...{ branch, branches }} value={f.branch_id} onChange={v => setF({ ...f, branch_id: v })} all="Every branch" />}
    <Field label="Title" wide><input {...bind('title')} required minLength={2} maxLength={120} /></Field>
    <Field label="Text" wide hint="Leave an empty line between paragraphs."><textarea rows={9} {...bind('body')} maxLength={30000} /></Field>
    <Field label="Written by" hint="You can leave this empty."><input {...bind('author')} maxLength={80} /></Field>
    <Field label="Link to a file or video" hint="For example a newsletter PDF in Google Drive. Share the file as “Anyone with the link”."><input type="url" {...bind('link')} placeholder="https://" maxLength={500} /></Field>
    <Field label="Event date, if there is one"><input type="date" min={p.id ? undefined : today()} {...bind('event_on')} /></Field><Field label="Time"><input {...bind('event_time')} placeholder="6:30 PM" maxLength={40} /></Field></div>
    {f.for_members === 'yes' && <label className="check" style={{ marginTop: 14 }}><input type="checkbox" checked={f.comments_open} onChange={e => setF({ ...f, comments_open: e.target.checked })} />Members can comment on this</label>}
    {f.for_members === 'yes' && <p className="quiet">Anyone who has the link can read this. Leave out private phone numbers and personal matters.</p>}
    <Problem>{save.error}</Problem><div className="actions"><button disabled={save.busy}>{save.busy ? 'Saving…' : p.id ? 'Save' : 'Post it'}</button></div></form></Dialog>
}
