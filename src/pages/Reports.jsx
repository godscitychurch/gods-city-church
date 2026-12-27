import { useState } from 'react'
import * as api from '@api'
import { GIVING, METHODS, MONTHS, day, iso, money, month, today } from '../words.js'
import { Choose, DownloadButton, Field, Loading, PrintButton, PrintHead, useLoad } from '../ui.jsx'

const n = new Date(), y = n.getFullYear(), m = n.getMonth()
const SPANS = { month: ['This month', iso(new Date(y, m, 1)), today()], last: ['Last month', iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0))], quarter: ['Last three months', iso(new Date(y, m - 2, 1)), today()], year: [`This year, ${y}`, `${y}-01-01`, today()], before: [`Last year, ${y - 1}`, `${y - 1}-01-01`, `${y - 1}-12-31`] }
const add = rows => rows.reduce((a, r) => a + Math.round(Number(r.total) * 100), 0) / 100

export default function Reports({ branch }) {
  const [span, setSpan] = useState('year'), [dates, setDates] = useState([`${y}-01-01`, today()]), [from, to] = dates
  const load = useLoad(() => from && to ? api.financeSummary(from, to, branch?.id ?? null) : null, [from, to]), d = load.data
  return <><div className="top"><h1>Financial report</h1></div><PrintHead>{branch ? branch.name : 'All branches'}: financial report, {day(from)} to {day(to)}</PrintHead>
    <div className="tools"><Field label="Period"><Choose value={span} onChange={e => { setSpan(e.target.value); if (e.target.value !== 'own') setDates(SPANS[e.target.value].slice(1)) }} options={{ ...Object.fromEntries(Object.entries(SPANS).map(([k, v]) => [k, v[0]])), own: 'Choose dates' }} /></Field>
      <Field label="From"><input type="date" value={from} max={to} onChange={e => { setSpan('own'); setDates([e.target.value, to]) }} /></Field><Field label="To"><input type="date" value={to} min={from} onChange={e => { setSpan('own'); setDates([from, e.target.value]) }} /></Field></div>
    {!d ? <Loading load={load} /> : <Body d={d} from={from} to={to} />}</>
}

function Body({ d, from, to }) {
  const got = add(d.income), spent = add(d.expenses), end = d.brought_forward + got - spent, w = d.welfare, wEnd = w.brought_forward + w.contributions - w.support, top = Math.max(1, ...d.months.flatMap(x => [x.income, x.expenses]))
  const List = ({ rows, names, total, label }) => <table><tbody>{rows.map(r => <tr key={r.label}><td>{names?.[r.label] || r.label}</td><td className="n">{money(r.total)}</td></tr>)}{!rows.length && <tr><td className="quiet">Nothing in this period</td><td /></tr>}</tbody>{total !== undefined && <tfoot><tr><td>{label}</td><td className="n">{money(total)}</td></tr></tfoot>}</table>
  return <><div className="figures"><div><div className="big">{money(d.brought_forward)}</div><span>brought forward</span></div><div><div className="big">{money(got)}</div><span>received</span></div><div><div className="big">{money(spent)}</div><span>spent</span></div><div><div className="big">{money(end)}</div><span>left at {day(to)}</span></div></div>
    {d.months.length > 1 && <section><h2>Received and spent each month</h2><div className="bars">{d.months.slice(-12).map(x => <div key={x.month} title={`${month(x.month + '-01')}: received ${money(x.income)}, spent ${money(x.expenses)}`}><div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: '100%' }}><i style={{ flex: 1, height: x.income / top * 100 + '%', borderRadius: '4px 4px 0 0' }} /><i style={{ flex: 1, height: x.expenses / top * 100 + '%', background: 'var(--orange)' }} /></div>{MONTHS[+x.month.slice(5) - 1]}</div>)}</div><div className="key"><span>Received</span><span className="v">Spent</span></div></section>}
    {d.branches.length > 0 && <section><h2>By branch</h2><div className="scroll"><table><thead><tr><th>Branch</th><th className="n">Received</th><th className="n">Spent</th></tr></thead><tbody>{d.branches.map(b => <tr key={b.name}><td>{b.name}</td><td className="n">{money(b.income)}</td><td className="n">{money(b.expenses)}</td></tr>)}</tbody></table></div></section>}
    <div className="two"><section><h2>Money received</h2><List rows={d.income} names={GIVING} total={got} label="Total received" /></section><section><h2>Money spent</h2><List rows={d.expenses} total={spent} label="Total spent" /></section>
      <section><h2>Welfare fund, kept apart</h2><List rows={[{ label: 'Brought forward', total: w.brought_forward }, { label: 'Contributions', total: w.contributions }, { label: 'Support given', total: -w.support }]} total={wEnd} label={`Left at ${day(to)}`} /></section>
      <section><h2>How it was received</h2><List rows={d.methods} names={METHODS} /></section></div>
    <div className="actions"><PrintButton>Print the report</PrintButton><DownloadButton name={`financial-report-${from}-to-${to}`} rows={() => [['Financial report', from, to], ['Brought forward', d.brought_forward], [], ['Received'], ...d.income.map(r => [GIVING[r.label], r.total]), ['Total received', got], [], ['Spent'], ...d.expenses.map(r => [r.label, r.total]), ['Total spent', spent], [], ['Left at end', end], ...(d.branches.length ? [[], ['Branch', 'Received', 'Spent'], ...d.branches.map(b => [b.name, b.income, b.expenses])] : []), [], ['Welfare brought forward', w.brought_forward], ['Contributions', w.contributions], ['Support given', w.support], ['Welfare left', wEnd]]} /></div></>
}
