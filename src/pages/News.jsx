import { useEffect, useState } from 'react'
import * as api from '@api'
import logo from '../assets/logo.png'
import { CHURCH, POSTS, day } from '../words.js'
import { Choose, Empty, Field, Loading, Problem, Tabs, installed, newsLink, useLoad, useSave } from '../ui.jsx'

// The page for members without an account. It lives at /news, and shows only posts marked for members. Nothing here leads to the sign-in page.
const onPath = () => /^\/news\/?$/.test(location.pathname), KEY = 'opens'
const kept = v => { try { return v ? localStorage.setItem(KEY, v) : localStorage.getItem(KEY) } catch { return null } }

// Which post to show: '' for the list, null when this is not the news page. A phone that came in through /news, and never signed in, gets the news when the app is opened.
export function newsAt() {
  if (onPath()) return location.hash.slice(1)
  const m = location.hash.match(/^#news(?:-([\w-]+))?$/)
  return m ? m[1] || '' : !api.demo && !location.hash && !location.search && kept() === 'news' ? '' : null
}
export const signedInHere = () => kept('office')
const to = id => onPath() ? '#' + id : '#news' + (id && '-' + id)

const Facts = ({ p }) => <small>{[day(p.created_at), p.branch, p.author && `by ${p.author}`, p.comments > 0 && `${p.comments} ${p.comments === 1 ? 'comment' : 'comments'}`].filter(Boolean).join(', ')}</small>
const When = ({ p }) => p.event_on ? <p className="when">{day(p.event_on)}{p.event_time && `, ${p.event_time}`}</p> : null

export function News({ post }) {
  useEffect(() => {
    if (api.demo || !onPath()) return
    if (kept() !== 'office') kept('news')
    // An icon added from this page opens this page, not the sign-in page.
    document.querySelector('link[rel=manifest]')?.setAttribute('href', '/news.webmanifest')
  }, [])
  useEffect(() => { scrollTo(0, 0) }, [post])
  return <div className="news"><header><a href={to('')}><img src={logo} alt="" /><span>{CHURCH}<small>Church news</small></span></a></header>
    <main>{post ? <One key={post} id={post} /> : <List />}</main></div>
}

function List() {
  const load = useLoad(api.churchNews), [kind, setKind] = useState('all'), [at, setAt] = useState('')
  if (!load.data) return <><h1>Church news</h1><Loading load={load} /></>
  const places = [...new Set(load.data.map(p => p.branch).filter(Boolean))].sort()
  // A post for every branch shows whichever branch is chosen.
  const shown = load.data.filter(p => (kind === 'all' || p.kind === kind) && (!at || !p.branch || p.branch === at))
  return <><div className="top"><h1>Church news</h1>{places.length > 1 && <Choose aria-label="Branch" blank="All branches" options={places} value={at} onChange={e => setAt(e.target.value)} />}</div>
    <Tabs tabs={{ all: 'All', ...Object.fromEntries(Object.entries(POSTS).map(([k, x]) => [k, x.many])) }} value={kind} onChange={setKind} />
    {!shown.length ? <Empty>{kind === 'all' ? 'No news yet. Please come back later.' : `No ${POSTS[kind].many.toLowerCase()} yet.`}</Empty> : shown.map(p => <article className="post" key={p.id}><span className="tag">{POSTS[p.kind].one}</span>
      <h2><a href={to(p.id)}>{p.title}</a></h2><When p={p} />{p.start && <p>{p.start.trimEnd()}{p.more && '…'}</p>}<Facts p={p} />{(p.more || p.has_link) && <a className="read" href={to(p.id)} aria-label={`Read more: ${p.title}`}>Read more</a>}</article>)}
    {!installed() && <details className="keep"><summary>Keep church news on your phone</summary>
      <p><b>Android:</b> open this page in Chrome, press the three dots at the top, then <b>Add to Home screen</b>.</p><p><b>iPhone:</b> open this page in Safari, press the Share button, then <b>Add to Home Screen</b>.</p></details>}</>
}

function One({ id }) {
  const load = useLoad(async () => ({ post: await api.churchPost(id) }), [id]), p = load.data?.post
  return <><a className="back" href={to('')}>All church news</a>{!load.data ? <Loading load={load} /> : !p ? <><h1>Not here any more</h1><p>The church office has taken this down.</p></>
    : <article className="full"><span className="tag">{POSTS[p.kind].one}</span><h1>{p.title}</h1><Facts p={p} /><When p={p} /><p className="body">{p.body}</p>
      <div className="actions">{p.link && <a className="get" href={p.link} target="_blank" rel="noopener noreferrer">Open the file or link</a>}<a href={'https://wa.me/?text=' + encodeURIComponent(`${p.title}\n${newsLink(p.id)}`)} target="_blank" rel="noopener noreferrer">Share on WhatsApp</a></div></article>}{p && <Comments p={p} again={load.reload} />}</>
}

function Comments({ p, again }) {
  const [f, setF] = useState({ name: '', text: '' }), [sent, setSent] = useState(''), save = useSave(), bind = k => ({ value: f[k], onChange: e => { setSent(''); setF({ ...f, [k]: e.target.value }) } })
  if (!p.comments_open && !p.comments.length) return null
  return <section className="full"><h2>Comments</h2>{p.comments.length ? <ul className="rows">{p.comments.map(c => <li key={c.id}><span><b>{c.name}</b><span className="said">{c.body}</span><small>{day(c.created_at)}</small></span></li>)}</ul> : <p className="quiet">No comments yet.</p>}
    {!p.comments_open ? <p className="quiet">This post does not take new comments.</p> : <form onSubmit={e => { e.preventDefault(); save.run(async () => { const shown = await api.addComment(p.id, f.name, f.text); setF({ ...f, text: '' }); setSent(shown ? 'Thank you. Your comment is on the page.' : 'Thank you. Your comment shows here after the church office has checked it.'); if (shown) await again() }) }}>
      <Field label="Your name"><input {...bind('name')} autoComplete="name" required minLength={2} maxLength={60} /></Field><Field label="Your comment" hint="Everyone who opens this page can read it."><textarea rows={3} {...bind('text')} required maxLength={1000} /></Field>
      <Problem>{save.error}</Problem>{sent && <p className="good" role="status">{sent}</p>}<div><button disabled={save.busy}>{save.busy ? 'Sending…' : 'Send'}</button></div></form>}</section>
}
