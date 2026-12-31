import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import qrcode from 'qrcode-generator'
import * as api from '@api'
import { Icon } from './icons.jsx'
import logo from './assets/logo.png'
import { CHURCH, memberNo } from './words.js'

// Loads data and gives { data, error, reload }.
export function useLoad(fn, deps = []) {
  const [s, set] = useState({ data: null, error: '' })
  const turn = useRef(0)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const reload = useCallback(async () => {
    const mine = ++turn.current
    try { const data = await fn(); if (mine === turn.current) set({ data, error: '' }) }
    catch (e) { if (mine === turn.current) set(o => ({ data: o.data, error: e.message })) }
  }, deps)
  useEffect(() => { reload() }, [reload])
  return { ...s, reload, setData: f => set(o => ({ ...o, data: f(o.data) })) }
}

// Runs a save once at a time and shows its error.
export function useSave() {
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), lock = useRef(false)
  const run = async fn => {
    if (lock.current) return
    lock.current = true; setBusy(true); setError('')
    try { return await fn() } catch (e) { setError(e.message) } finally { lock.current = false; setBusy(false) }
  }
  return { busy, error, setError, run }
}

export const Problem = ({ children }) => children ? <p className="problem" role="alert">{children}</p> : null
export const Loading = ({ load }) => load.error ? <Problem>{load.error} <button className="link" onClick={load.reload}>Try again</button></Problem> : <p className="quiet">Loading…</p>
export const Empty = ({ children }) => <p className="empty">{children}</p>

export function Field({ label, hint, children, wide }) {
  return <label className={'field' + (wide ? ' wide' : '')}><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>
}
// A password box with a button that shows or hides what was typed. It always starts hidden.
export function Password(p) {
  const [seen, setSeen] = useState(false)
  return <span className="password"><input {...p} type={seen ? 'text' : 'password'} autoCapitalize="none" autoCorrect="off" spellCheck={false} /><button type="button" className="link" aria-label={seen ? 'Hide password' : 'Show password'} onClick={() => setSeen(!seen)}>{seen ? 'Hide' : 'Show'}</button></span>
}
export const Choose = ({ options, blank, ...p }) => <select {...p}>{blank !== undefined && <option value="">{blank}</option>}{(Array.isArray(options) ? options.map(o => [o, o]) : Object.entries(options)).map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
// Several answers from one list.
export const ChooseMany = ({ label, value, options, onChange }) => <fieldset className="many wide"><legend>{label}</legend><div>{options.map(o => <label key={o.id} className="check"><input type="checkbox" checked={value.includes(o.id)} onChange={e => onChange(e.target.checked ? [...value, o.id] : value.filter(x => x !== o.id))} />{o.name}</label>)}{!options.length && <span className="quiet">None yet</span>}</div></fieldset>
export function Tabs({ tabs, value, onChange }) {
  const row = useRef(null)
  // Many tabs slide sideways on a phone, so bring the chosen one into view.
  useEffect(() => { const r = row.current, b = r?.querySelector('[aria-selected=true]'); if (b) r.scrollLeft = b.offsetLeft - r.offsetLeft - 40 }, [value])
  return <div ref={row} className="tabs" role="tablist">{Object.entries(tabs).map(([k, t]) => <button key={k} role="tab" aria-selected={k === value} onClick={() => onChange(k)}>{t}</button>)}</div>
}

// One search box, with the other choices behind a Filter button on a phone. A computer shows them all.
export function Filters({ search, children, used = 0 }) {
  const [open, setOpen] = useState(false)
  return <div className="tools filters">{search}<button type="button" className="plain only-phone" aria-expanded={open} onClick={() => setOpen(!open)}><Icon name="filter" />Filter{used > 0 && <span className="count">{used}</span>}</button><div className={'more' + (open ? ' open' : '')}>{children}</div></div>
}

export function Dialog({ title, onClose, children, wide }) {
  const ref = useRef()
  useEffect(() => { const d = ref.current; d.showModal(); return () => d.close() }, [])
  return createPortal(<dialog ref={ref} className={wide ? 'wide' : ''} onCancel={e => { e.preventDefault(); onClose() }} aria-label={title}>
    <header><h2>{title}</h2><button type="button" className="link" onClick={onClose}>Close</button></header>{children}</dialog>, document.body)
}

export function Confirm({ title, children, yes, onYes, onClose, ask }) {
  const [text, setText] = useState(''), save = useSave()
  return <Dialog title={title} onClose={onClose}>
    <form onSubmit={e => { e.preventDefault(); save.run(async () => { await onYes(text); onClose() }) }}>
      <p>{children}</p>{ask && <Field label={ask}><input value={text} onChange={e => setText(e.target.value)} required minLength={3} /></Field>}
      <Problem>{save.error}</Problem>
      <div className="actions"><button className="danger" disabled={save.busy}>{yes}</button><button type="button" className="plain" onClick={onClose}>Keep it</button></div>
    </form></Dialog>
}

// Type part of a name or number, then tap the person.
export function PersonPicker({ people, value, onChange, label = 'Member', required }) {
  const [text, setText] = useState(''), id = useId(), chosen = people.find(p => p.id === value)
  const found = useMemo(() => text.trim() ? search(people, text).slice(0, 8) : [], [people, text])
  return <div className="field picker"><label htmlFor={id}>{label}</label>
    {chosen ? <div className="chosen"><b>{chosen.name}</b><span>{memberNo(chosen)}</span><button type="button" className="link" onClick={() => { onChange(null); setText('') }}>Change</button></div>
      : <><input id={id} value={text} onChange={e => setText(e.target.value)} placeholder="Type a name or number" autoComplete="off" required={required} />
        {text.trim() && <ul>{found.map(p => <li key={p.id}><button type="button" onClick={() => onChange(p.id)}>{p.name}<span>{memberNo(p)}</span></button></li>)}{!found.length && <li className="quiet">Nobody found</li>}</ul>}</>}
  </div>
}
export const search = (people, text) => {
  const words = text.toLowerCase().split(/\s+/).filter(Boolean)
  return people.filter(p => { const s = `${p.name} ${memberNo(p)} ${p.phone || ''}`.toLowerCase(); return words.every(w => s.includes(w)) })
}

// The public address of the church news page, or of one post on it.
export const newsLink = id => (api.demo ? 'https://your-church-app.example' : location.origin) + '/news' + (id && '#' + id)

// A link to share, with its code to print.
export function ShareBox({ link, head, title, alt, see, onSee, children, below }) {
  const [note, setNote] = useState(''), qr = useMemo(() => { const q = qrcode(0, 'M'); q.addData(link); q.make(); return q.createDataURL(6, 12) }, [link])
  return <section className="panel share"><PrintHead>{head}</PrintHead><img src={qr} alt={alt} /><div><h2>{title}</h2><p>{children}</p><p className="linkbox">{link}</p>
    <div className="actions"><button onClick={async () => { try { await navigator.clipboard.writeText(link); setNote('Link copied') } catch { setNote('Press and hold the link to copy it') } }}>Copy the link</button><PrintButton>Print the code</PrintButton><button className="plain" onClick={onSee}>{see}</button><span className="good">{note}</span></div>{below}</div></section>
}

// True when the app was opened from the phone's Home Screen, so there is nothing to install.
export const installed = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true

export function Avatar({ member, size = 44, src, ref }) {
  return src ? <img ref={ref} className="avatar" src={src} alt="" style={{ width: size, height: size }} /> : <span ref={ref} className="avatar" style={{ width: size, height: size, fontSize: size * .38 }} aria-hidden="true">{member.first_name?.[0]}{member.surname?.[0]}</span>
}

// Photos for a long list. Each one is asked for when its row comes into view, and four at a time, because Google answers slowly.
const waiting = []
let busy = 0
function nextPhoto() {
  while (busy < 4 && waiting.length) { busy++; waiting.shift()().finally(() => { busy--; nextPhoto() }) }
}
export function MemberPhoto({ member }) {
  const spot = useRef(null), [src, setSrc] = useState(null), { id } = member
  useEffect(() => {
    let here = true
    const leave = () => { const at = waiting.indexOf(get); if (at >= 0) waiting.splice(at, 1) }
    const eye = new IntersectionObserver(seen => { leave(); if (seen.at(-1).isIntersecting) { waiting.push(get); nextPhoto() } }, { rootMargin: '150px' })
    async function get() {
      eye.disconnect()
      // Without a photo the initials stay. The member's own page says what went wrong.
      for (let go = 0; here && go < 2; go++) try { const photo = await api.photo(id); if (here) setSrc(photo); return } catch { /* once more */ }
    }
    eye.observe(spot.current)
    return () => { here = false; eye.disconnect(); leave() }
  }, [id])
  return <Avatar ref={spot} member={member} src={src} />
}

const cell = v => { let s = String(v ?? ''); if (/^[=+\-@\t]/.test(s) && isNaN(s)) s = "'" + s; return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s }
export function DownloadButton({ name, rows, children = 'Download for Excel' }) {
  const [note, setNote] = useState('')
  return <><button className="plain" onClick={() => {
    if (api.demo) return setNote('Downloads work in the real app.')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob(['\ufeff' + rows().map(r => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }))
    a.download = name + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  }}>{children}</button>{note && <span className="quiet">{note}</span>}</>
}
export function PrintButton({ children = 'Print' }) {
  const [note, setNote] = useState('')
  return <><button className="plain" onClick={() => api.demo ? setNote('Printing works in the real app.') : window.print()}>{children}</button>{note && <span className="quiet">{note}</span>}</>
}

// The shapes of the church logo: the globe, the cross, the people and the orange arc.
export const Scene = () => <svg className="scene" viewBox="0 0 600 220" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
  <defs><radialGradient id="globe" cx=".5" cy=".56" r=".55"><stop offset="0" stopColor="#dcdce6" /><stop offset=".45" stopColor="#8f8cc0" /><stop offset="1" stopColor="#2222a8" /></radialGradient></defs>
  <circle cx="430" cy="128" r="122" fill="url(#globe)" />
  <path d="M424 34h13v34h34v12h-34v72h-13V80h-34V68h34z" fill="#fff" />
  {[[250, 197], [293, 184], [338, 174], [384, 168], [430, 166], [476, 168], [522, 174], [567, 184]].map(([x, y], i) => <circle key={x} cx={x} cy={y} r={i % 3 === 1 ? 15 : 13} fill="#fff" />)}
  <path d="M190 220Q430 132 670 220z" fill="#fff" /><path d="M170 240Q430 158 690 240z" fill="#ff7f22" /></svg>

export const PrintHead = ({ children }) => <div className="printhead"><img src={logo} alt="" /><div><h2>{CHURCH}</h2><p>{children}</p></div></div>

// Shown in a form only when someone is looking at every branch at once.
export const BranchField = ({ branch, branches, value, onChange, all }) => branch ? null : <Field label="Branch"><Choose value={value} onChange={e => onChange(e.target.value)} blank={all || 'Choose the branch'} required={!all} options={Object.fromEntries(branches.filter(b => b.active).map(b => [b.id, b.name]))} /></Field>
export const branchName = (branches, id) => branches.find(b => b.id === id)?.name || ''

// Makes a picture small before it is sent, so it goes and comes quickly on a phone.
export async function shrink(file, size = 480, quality = .82) {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(() => { throw new Error('That file is not a picture the app can read. Try a JPG.') })
  const c = document.createElement('canvas'), side = Math.min(img.width, img.height)
  c.width = c.height = size
  c.getContext('2d').drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size)
  return c.toDataURL('image/jpeg', quality)
}
