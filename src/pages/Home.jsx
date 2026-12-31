import * as api from '@api'
import { SERVICES, day, money, shortDay, today } from '../words.js'
import { Loading, Scene, branchName, useLoad } from '../ui.jsx'

export const present = s => s.men + s.women
export const total = s => present(s) + s.visitors_men + s.visitors_women + s.visitors_children

export default function Home({ me, go, may, branch, branches, setBranch }) {
  const load = useLoad(() => api.dashboard(branch?.id ?? null)), posts = useLoad(() => api.posts(branch?.id)), waiting = useLoad(async () => may('posts', 2) ? await api.commentsWaiting(branch?.id) : []), d = load.data
  const hour = new Date().getHours(), hello = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  const last = d?.services?.at(-1), top = Math.max(1, ...(d?.services || []).map(total))
  const cols = [['members', 'Members', b => b.members], ['attendance', 'Last service', b => b.last_date ? `${b.last_total}, ${shortDay(b.last_date)}` : 'None yet'], ['giving', 'Received this month', b => money(b.giving_month)], ['expenses', 'Spent this month', b => money(b.expenses_month)], ['welfare', 'Welfare fund', b => money(b.welfare)]].filter(c => may(c[0]))
  const coming = (posts.data || []).filter(p => p.event_on && p.event_on >= today()).sort((a, b) => a.event_on.localeCompare(b.event_on)), news = (posts.data || []).filter(p => !p.event_on)
  return <>
    <div className="hero"><div><h1>{hello}, {me.full_name.split(' ')[0]}</h1><p>{branch ? branch.name : 'All branches'}, {day(today())}</p></div><Scene /></div>
    {!d ? <Loading load={load} /> : <>
      {d.pending > 0 && <section className="panel notice"><h2>{d.pending} {d.pending === 1 ? 'person is' : 'people are'} waiting for an account</h2><button onClick={() => go('accounts')}>Check and approve</button></section>}
      {d.forms > 0 && <section className="panel notice"><h2>{d.forms} {d.forms === 1 ? 'member has' : 'members have'} filled the form</h2><button onClick={() => go('forms')}>Check and add</button></section>}
      {d.offices > 0 && <section className="panel notice"><h2>{d.offices} {d.offices === 1 ? 'member' : 'members'} asked for an office</h2><button onClick={() => go('forms')}>Check and approve</button></section>}
      {waiting.data?.length > 0 && <section className="panel notice"><h2>{waiting.data.length} {waiting.data.length === 1 ? 'comment is' : 'comments are'} waiting</h2><button onClick={() => go('posts')}>Check the comments</button></section>}
      <div className="figures">
        {'members' in d && <div><div className="big">{d.members}</div><span>active members{d.new_members ? `, ${d.new_members} joined this month` : ''}</span></div>}
        {last && <div><div className="big">{total(last)}</div><span>at the last service, {shortDay(last.service_date)}</span></div>}
        {'giving_month' in d && <div><div className="big">{money(d.giving_month)}</div><span>received this month</span></div>}
        {'expenses_month' in d && <div><div className="big">{money(d.expenses_month)}</div><span>spent this month</span></div>}
        {'welfare_balance' in d && <div><div className="big">{money(d.welfare_balance)}</div><span>in the welfare fund</span></div>}
      </div>
      {d.branches && <section><h2>Branches</h2><div className="scroll"><table className="grid cards"><thead><tr><th className="name">Branch</th>{cols.map(c => <th key={c[0]} className="n">{c[1]}</th>)}</tr></thead><tbody>{d.branches.map(b => <tr key={b.id}><td className="name"><button className="person" onClick={() => setBranch(b.id)}>{b.name}</button></td>{cols.map(c => <td key={c[0]} className="n" data-l={c[1]}>{c[2](b)}</td>)}</tr>)}</tbody></table></div><small>Tap a branch to see only that branch.</small></section>}
      <div className="two">
        {d.services?.length > 0 && <section><h2>Attendance at recent services</h2>
          <div className="bars">{d.services.map(s => { const v = total(s) - present(s); return <div key={s.id} title={`${SERVICES[s.kind]}, ${day(s.service_date)}: ${present(s)} members, ${v} visitors`}><b>{total(s)}</b><i className="v" style={{ height: v / top * 72 + '%' }} /><i style={{ height: present(s) / top * 72 + '%' }} />{shortDay(s.service_date)}</div> })}</div>
          <div className="key"><span>Members</span><span className="v">Visitors</span></div></section>}
        <section><h2>Coming up</h2>{coming.length ? <ul className="rows">{coming.slice(0, 5).map(p => <li key={p.id}><span><b>{p.title}</b><small className="few">{p.body}</small></span><span className="tag warn">{shortDay(p.event_on)}{p.event_time && `, ${p.event_time}`}</span></li>)}</ul> : <p className="quiet">No events posted yet.</p>}</section>
        {d.birthdays && <section><h2>Birthdays this week</h2>{d.birthdays.length ? <ul className="rows">{d.birthdays.map(b => <li key={b.id}><span><b>{b.name}</b><small>{[b.phone, !branch && branchName(branches, b.branch_id)].filter(Boolean).join(', ')}</small></span><span className="tag">{b.day === today() ? 'Today' : shortDay(b.day)}</span></li>)}</ul> : <p className="quiet">No birthdays in the next seven days.</p>}</section>}
        <section><h2>Church news</h2>{news.length ? <ul className="rows">{news.slice(0, 4).map(p => <li key={p.id}><span><b>{p.title}</b><small className="few">{p.body}</small></span></li>)}</ul> : <p className="quiet">Nothing new.</p>}</section>
      </div></>}
  </>
}
