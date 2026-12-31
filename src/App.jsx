import { useCallback, useEffect, useState } from 'react'
import * as api from '@api'
import logo from './assets/logo.png'
import { CHURCH, DOCK, knowBranches, leads, mayDo } from './words.js'
import { Problem } from './ui.jsx'
import { Icon } from './icons.jsx'
import { Setup, SignIn, NewPassword, Waiting } from './pages/SignIn.jsx'
import Home from './pages/Home.jsx'
import Members from './pages/Members.jsx'
import Attendance from './pages/Attendance.jsx'
import Money from './pages/Money.jsx'
import Reports from './pages/Reports.jsx'
import Posts from './pages/Posts.jsx'
import Access from './pages/Access.jsx'
import Drive from './pages/Drive.jsx'
import { Accounts, Activity, MyAccount } from './pages/Admin.jsx'
import { Branches, BranchSettings } from './pages/Branches.jsx'
import { GetApp } from './pages/GetApp.jsx'
import { News, newsAt, signedInHere } from './pages/News.jsx'
import { Forms, Join } from './pages/Forms.jsx'

const anyone = () => true, admin = me => me.role === 'admin', may = (area, level) => me => mayDo(me, area, level)
// The last part says who gets the page. The Administrator decides it under "What accounts can do", and the database has the same rules.
const PAGES = {
  home: ['Home', Home, anyone],
  attendance: ['Attendance', Attendance, may('attendance')],
  members: ['Members', Members, may('members')],
  forms: ['Members’ forms', Forms, may('forms', 2)],
  giving: ['Tithes and giving', p => <Money key="giving" book="giving" {...p} />, may('giving')],
  welfare: ['Welfare', p => <Money key="welfare" book="welfare" {...p} />, may('welfare')],
  expenses: ['Expenses', p => <Money key="expenses" book="expenses" {...p} />, may('expenses')],
  reports: ['Financial report', Reports, may('reports')],
  posts: ['Church news', Posts, anyone],
  branches: ['Branches', Branches, leads],
  accounts: ['Accounts', Accounts, may('accounts')],
  access: ['What accounts can do', Access, admin],
  drive: ['Photos in Google Drive', Drive, admin],
  activity: ['Activity log', Activity, may('activity')],
  branch: ['Branch settings', BranchSettings, may('settings', 2)],
  me: ['My account', MyAccount, anyone],
}
const menuFor = me => Object.values(PAGES).filter(p => p[2](me)).map(p => p[0])
const pageNow = () => location.hash.slice(1).split('-')[0] || 'home', joinCode = () => location.hash.match(/^#join-(\w+)$/)?.[1] || ''

export default function App() {
  const [user, setUser] = useState(undefined), [me, setMe] = useState(null), [error, setError] = useState(''), [reset, setReset] = useState(false), [join, setJoin] = useState(joinCode), [get, setGet] = useState(() => pageNow() === 'app'), [news, setNews] = useState(newsAt)
  useEffect(() => { const f = () => { setJoin(joinCode()); setGet(pageNow() === 'app'); setNews(newsAt()) }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  useEffect(() => {
    if (!api.configured) return
    return api.onSession((id, recovery) => { setUser(id); if (id) signedInHere(); if (recovery) setReset(true) })
  }, [])
  const loadMe = useCallback(async () => {
    try { setError(''); const now = await api.myAccess(); setMe(old => JSON.stringify(old) === JSON.stringify(now) ? old : now) } catch (e) { setError(e.message) }
  }, [])
  useEffect(() => { setMe(null); if (user) loadMe() }, [user, loadMe])

  let view
  if (!api.configured) view = <Setup />
  else if (news !== null) view = <News post={news} />
  else if (join) view = <Join key={join} code={join} />
  else if (get) view = <GetApp />
  else if (user === undefined) view = <main><p className="quiet">Opening…</p></main>
  else if (!user) view = <SignIn />
  else if (reset) view = <NewPassword onDone={() => setReset(false)} />
  else if (!me) view = <main>{error ? <><Problem>{error}</Problem><button onClick={loadMe}>Try again</button></> : <p className="quiet">Opening…</p>}</main>
  else if (me.status !== 'approved') view = <Waiting me={me} again={loadMe} />
  else view = <Shell me={me} reloadMe={loadMe} key={me.id} />
  return <>{api.demo && <api.demo.Bar />}{view}</>
}

function Shell({ me, reloadMe }) {
  const [page, setPage] = useState(pageNow), [open, setOpen] = useState(false), [badge, setBadge] = useState({}), [branches, setBranches] = useState(null), [error, setError] = useState(''), [at, setAt] = useState(''), [visit, setVisit] = useState(0), [comments, setComments] = useState(0)
  useEffect(() => { const f = () => { setPage(pageNow()); setOpen(false); scrollTo(0, 0) }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  // The Administrator may have changed what this account can do, so ask again when a page or the app is opened.
  useEffect(() => { const f = () => { if (!document.hidden) reloadMe() }; addEventListener('hashchange', f); document.addEventListener('visibilitychange', f); return () => { removeEventListener('hashchange', f); document.removeEventListener('visibilitychange', f) } }, [reloadMe])
  const reloadBranches = useCallback(async () => { try { const list = await api.branches(); knowBranches(list); setError(''); setBranches(list) } catch (e) { setError(e.message) } }, [])
  useEffect(() => { reloadBranches() }, [reloadBranches])
  const all = leads(me), branch = branches?.find(b => b.id === (all ? at : me.branch_id)) || null
  const allowed = Object.entries(PAGES).filter(([, p]) => p[2](me)), current = allowed.find(([k]) => k === page) ?? allowed[0], Page = current[1][1]
  const go = k => { location.hash = k }, choose = (id, k) => { setAt(id); scrollTo(0, 0); if (k) go(k) }
  useEffect(() => { if (mayDo(me, 'forms', 2) || mayDo(me, 'accounts', 2)) api.dashboard(branch?.id ?? null).then(d => setBadge({ accounts: d?.pending, forms: (d?.forms || 0) + (d?.offices || 0) }), () => {}) }, [me, page, branch?.id])
  useEffect(() => { if (mayDo(me, 'posts', 2)) api.commentsWaiting(branch?.id).then(c => setComments(c.length), () => {}) }, [me, page, branch?.id])
  // Pressing the page you are already on goes back to its first screen.
  const shut = k => { if (k === current[0]) { setVisit(visit + 1); reloadMe(); scrollTo(0, 0) } go(k); setOpen(false) }, dock = DOCK.filter(k => allowed.some(([x]) => x === k)).slice(0, 4), count = { ...badge, posts: comments }, news = allowed.some(([k]) => count[k] > 0 && !dock.includes(k))
  const places = all && branches && <><option value="">All branches</option>{branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</>
  return <div className="shell">
    <div className="bar"><img src={logo} alt="" /><span>{CHURCH}{places ? <select aria-label="Branch to show" value={at} onChange={e => choose(e.target.value)}>{places}</select> : <small>{branch?.name}</small>}</span></div>
    {open && <button className="shade" aria-label="Close menu" onClick={() => setOpen(false)} />}
    <aside className={'side' + (open ? ' open' : '')}>
      <div className="brand"><img src={logo} alt="" /><span>{CHURCH}</span></div>
      {places ? <label className="where"><span>Showing</span><select value={at} onChange={e => choose(e.target.value)}>{places}</select></label> : <p className="where"><b>{branch?.name}</b></p>}
      <nav>{allowed.map(([k, p]) => <button key={k} aria-current={k === current[0] ? 'page' : undefined} onClick={() => shut(k)}><Icon name={k} /><span className="t">{p[0]}</span>{count[k] > 0 && <span className="count">{count[k]} new</span>}</button>)}</nav>
      <div className="who"><div><b>{me.full_name}</b>{me.kind}</div><button onClick={api.signOut}>Sign out</button></div>
    </aside>
    <main>{!branches ? error ? <><Problem>{error}</Problem><button onClick={reloadBranches}>Try again</button></> : <p className="quiet">Opening…</p>
      : <Page key={current[0] + (branch?.id || '') + visit} {...{ me, branch, branches, go, reloadMe, reloadBranches, menuFor }} may={(area, level) => mayDo(me, area, level)} setBranch={choose} />}</main>
    <nav className="dock" aria-label="Main pages">{dock.map(k => <button key={k} aria-current={k === current[0] && !open ? 'page' : undefined} onClick={() => shut(k)}><Icon name={k} />{{ giving: 'Giving', posts: 'News', me: 'Me' }[k] || PAGES[k][0]}</button>)}
      <button aria-expanded={open} aria-current={open || !dock.includes(current[0]) ? 'page' : undefined} onClick={() => setOpen(!open)}><Icon name="more" />Menu{news && <i className="dot" />}</button></nav>
  </div>
}
