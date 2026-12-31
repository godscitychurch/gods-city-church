// Made-up people kept in memory, for the clickable preview only. It is never part of the real app.
import { useEffect, useState } from 'react'
import { fullName, iso, mayDo } from '../words.js'

export const configured = true
let seed = 7
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, pick = a => a[Math.floor(rnd() * a.length)]
let next = 1
const uid = () => 'id' + next++
const now = new Date(), ago = d => iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() - d)), monthBack = m => iso(new Date(now.getFullYear(), now.getMonth() - m, 1))
const copy = x => JSON.parse(JSON.stringify(x))
const DEPS = { department: ['Administration', 'Choir', 'Evangelism', 'Finance', 'Media', 'Prayer', 'Protocol', 'Ushering', 'Welfare'], group: ['Children’s Ministry', 'Men’s Fellowship', 'Women’s Fellowship', 'Youth Ministry'], office: ['Deacon', 'Deaconess', 'General Overseer', 'Pastor'] }
const branchRows = [], deps = [], last_ = {}
const newBranch = (name, code, address, phone, created_at) => { const b = { id: uid(), name, code, address, phone, active: true, form_open: true, form_code: 'demo' + code.toLowerCase(), created_at }; branchRows.push(b); Object.entries(DEPS).forEach(([kind, names]) => names.forEach(name => deps.push({ id: uid(), branch_id: b.id, kind, name, active: true }))); return b }
const [HQ, TEMA, KASOA] = [['Headquarters', 'HQ', 'Accra'], ['Tema Branch', 'TEMA', 'Tema'], ['Kasoa Branch', 'KASOA', 'Kasoa']].map(([n, c, a], i) => newBranch(n, c, 'Sample address, ' + a, '030 555 010' + i, ago(900 - i * 300)).id)
const count = (b, book) => (last_[b + book] = (last_[b + book] || 0) + 1)

const men = ['Kwame', 'Kofi', 'Yaw', 'Kwabena', 'Kojo', 'Emmanuel', 'Samuel', 'Daniel', 'Isaac', 'Joseph', 'Prince', 'Felix'], women = ['Ama', 'Akosua', 'Abena', 'Efua', 'Adwoa', 'Grace', 'Mercy', 'Comfort', 'Esther', 'Gifty', 'Priscilla', 'Vida', 'Naomi']
const last = ['Mensah', 'Owusu', 'Boateng', 'Asante', 'Osei', 'Appiah', 'Agyeman', 'Darko', 'Tetteh', 'Quaye', 'Addo', 'Ofori', 'Amoah', 'Sarpong', 'Ansah'], work = ['Trader', 'Teacher', 'Nurse', 'Driver', 'Seamstress', 'Student', 'Electrician', 'Farmer', 'Accountant', 'Pastor']
const memberRows = [], used = new Set()
while (memberRows.length < 150) {
  const branch_id = memberRows.length < 84 ? HQ : memberRows.length < 122 ? TEMA : KASOA
  const sex = rnd() < .42 ? 'male' : 'female', first_name = pick(sex === 'male' ? men : women), surname = pick(last)
  if (used.has(first_name + surname)) continue
  used.add(first_name + surname)
  const n = memberRows.length, b = n % 17 === 3 ? new Date(now.getFullYear(), now.getMonth(), now.getDate() + n % 6) : new Date(2000, Math.floor(rnd() * 12), 1 + Math.floor(rnd() * 28))
  memberRows.push({ id: uid(), branch_id, member_no: count(branch_id, 'members'), first_name, surname, other_names: '', sex, birth_date: iso(new Date(1955 + Math.floor(rnd() * 53), b.getMonth(), b.getDate())), phone: '024 555 ' + String(1000 + n * 37).slice(-4), whatsapp: '', address: pick(['Ashaiman', 'Tema Community 4', 'Madina', 'Lashibi', 'Spintex']), marital_status: pick(['single', 'married', 'married', 'widowed']), occupation: pick(work), department_ids: rnd() < .55 ? [...new Set(Array.from({ length: n % 3 ? 1 : 2 }, () => pick(deps.filter(d => d.branch_id === branch_id && d.kind === 'department')).id))] : [], joined_on: n % 21 === 5 ? monthBack(0) : ago(200 + Math.floor(rnd() * 3000)), water_baptised: rnd() < .8, holy_ghost_baptised: rnd() < .6, status: n % 19 === 7 ? 'visitor' : n === 40 ? 'moved' : 'active', emergency_name: '', emergency_phone: '', notes: '' })
}
// Groups by age, and a few people with an office.
const listed = (m, name) => deps.find(d => d.branch_id === m.branch_id && d.name === name).id
memberRows.forEach((m, i) => { const age = now.getFullYear() - +m.birth_date.slice(0, 4), man = m.sex === 'male'; m.group_ids = [age < 13 && 'Children’s Ministry', age > 12 && age < 36 && 'Youth Ministry', age > 27 && (man ? 'Men’s Fellowship' : 'Women’s Fellowship')].filter(Boolean).map(x => listed(m, x)); m.office_id = age > 35 && i % 7 === 2 ? listed(m, man ? i % 2 ? 'Pastor' : 'Deacon' : 'Deaconess') : null })
memberRows.filter(m => m.status === 'active' && !m.office_id).slice(20, 22).forEach((m, i) => { m.office_asked = listed(m, i ? 'Pastor' : m.sex === 'male' ? 'Deacon' : 'Deaconess') })
// Drawn faces, so the preview shows where photos appear. Some members have none, as in real life.
const face = i => { const skin = ['#8d5a3b', '#6f432a', '#a56d48', '#5b3522'][i % 4], back = ['#cfd6ff', '#ffe0c2', '#d6efe0', '#f3d6e6', '#e4e0f7'][i % 5], cloth = ['#1b1f8a', '#e8751a', '#2c7a5b', '#8a2f5c'][(i >> 1) % 4]; return 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96"><rect width="96" height="96" fill="${back}"/><path d="M10 100c0-26 18-34 38-34s38 8 38 34z" fill="${cloth}"/><path d="M40 56h16v14a8 8 0 0 1-16 0z" fill="${skin}"/><circle cx="48" cy="38" r="21" fill="#1d1412"/><ellipse cx="48" cy="43" rx="16" ry="19" fill="${skin}"/></svg>`) }
const photos = Object.fromEntries([...memberRows].sort((a, b) => fullName(a).localeCompare(fullName(b))).flatMap((m, i) => i % 5 === 3 ? [] : [[m.id, face(i)]])), keen = memberRows.map((_, i) => i % 13 === 4 ? .05 : .55 + rnd() * .42), marked = {}, sunday = now.getDay()
const serviceRows = [HQ, TEMA, KASOA].flatMap(branch_id => Array.from({ length: 12 }, (_, i) => {
  const id = uid(), mid = i % 4 === 3
  marked[id] = new Set(memberRows.filter((m, k) => m.branch_id === branch_id && m.status !== 'moved' && rnd() < keen[k] * (mid ? .5 : 1)).map(m => m.id))
  return { id, branch_id, service_date: ago(mid ? sunday + 7 * (i - Math.floor(i / 4)) - 4 : sunday + 7 * (i - Math.floor(i / 4))), kind: mid ? 'midweek' : 'sunday', title: '', visitors_men: Math.floor(rnd() * 5), visitors_women: Math.floor(rnd() * 7), visitors_children: Math.floor(rnd() * 14), created_at: '' }
})).filter(s => s.service_date <= iso(now))

const people_ = { admin: ['Administrator', 'admin', null], overseer: ['Rev. Samuel Demo', 'overseer', null], hqadmin: ['Abena Demo', 'church_admin', HQ], temaadmin: ['Isaac Demo', 'church_admin', TEMA], kasoaadmin: ['Mercy Demo', 'church_admin', KASOA], hqcount: ['Kofi Demo', 'attendance', HQ], temacount: ['Esther Demo', 'attendance', TEMA] }
const profileRows = Object.entries(people_).map(([id, [full_name, role, branch_id]], i) => ({ id, full_name, role, branch_id, phone: '020 555 010' + i, email: id + '@example.org', status: 'approved', requested_role: role, requested_branch_id: branch_id, created_at: ago(60) }))
profileRows.push({ id: 'new1', full_name: 'Daniel Sample', role: 'attendance', branch_id: null, phone: '020 555 0191', email: 'daniel@example.org', status: 'pending', requested_role: 'attendance', requested_branch_id: KASOA, created_at: ago(1) })
const formRows = [
  { id: uid(), branch_id: HQ, sent_at: ago(0), photo: null, details: { surname: 'Sample', first_name: 'Naomi', sex: 'female', phone: '024 555 0193', birth_date: '1996-05-14', marital_status: 'single', occupation: 'Nurse', address: 'Madina', water_baptised: 'true', joined_on: '2024-02-04' } },
  { id: uid(), branch_id: HQ, sent_at: ago(1), photo: null, details: { surname: memberRows[4].surname, first_name: memberRows[4].first_name, sex: memberRows[4].sex, phone: memberRows[4].phone, birth_date: memberRows[4].birth_date, marital_status: 'married', occupation: 'Trader', address: 'Lashibi', emergency_name: 'Yaw Sample', emergency_phone: '024 555 0194' } },
  { id: uid(), branch_id: TEMA, sent_at: ago(0), photo: null, details: { surname: 'Sample', first_name: 'Felix', sex: 'male', phone: '024 555 0195', birth_date: '1988-11-02', marital_status: 'married', occupation: 'Driver', address: 'Tema Community 4' } }]

const books = { giving: [], welfare: [], expenses: [] }, logRows = []
const put = (book, r) => { const row = { id: uid(), number: count(r.branch_id, book), person_name: '', reference: '', note: '', method: 'cash', recorded_by: { [HQ]: 'hqadmin', [TEMA]: 'temaadmin', [KASOA]: 'kasoaadmin' }[r.branch_id], cancelled_at: null, created_at: r.paid_on, ...r }; books[book].push(row); return row }
const start = now.getMonth() + 1
for (let back = start; back >= 0; back--) {
  const m = monthBack(back), on = d => { const x = m.slice(0, 8) + String(d).padStart(2, '0'); return x > iso(now) ? iso(now) : x }
  memberRows.forEach((p, k) => { if (p.status !== 'active') return
    if (rnd() < keen[k] * .75) put('giving', { branch_id: p.branch_id, kind: 'tithe', member_id: p.id, amount: 20 * (1 + Math.floor(rnd() * 14)), paid_on: on(1 + Math.floor(rnd() * 26)), for_month: m, method: pick(['cash', 'cash', 'momo']) })
    if (rnd() < keen[k] * .85) put('welfare', { branch_id: p.branch_id, kind: 'contribution', category: '', member_id: p.id, amount: 10, paid_on: on(1 + Math.floor(rnd() * 26)), for_month: m }) })
  for (const [branch_id, size] of [[HQ, 1], [TEMA, .5], [KASOA, .35]]) { const here = memberRows.filter(p => p.branch_id === branch_id)
  for (const d of [3, 10, 17, 24]) if (m.slice(0, 8) + String(d).padStart(2, '0') <= iso(now)) put('giving', { branch_id, kind: 'offering', member_id: null, person_name: 'Service offering', amount: Math.round((60 + rnd() * 90) * size) * 10, paid_on: on(d), for_month: null })
  if (back % 2) put('giving', { branch_id, kind: 'building', member_id: pick(here).id, amount: 500, paid_on: on(12), for_month: null, method: 'bank' })
  put('expenses', { branch_id, category: 'Electricity', person_name: 'Power company', amount: Math.round(size * (380 + rnd() * 200)), paid_on: on(6) }); put('expenses', { branch_id, category: 'Salaries and allowances', person_name: 'Church staff', amount: 3200 * size, paid_on: on(25) }); put('expenses', { branch_id, category: pick(['Transport', 'Repairs', 'Evangelism', 'Instruments and sound']), person_name: 'Sample supplier', amount: Math.round(size * (200 + rnd() * 900)), paid_on: on(15) })
  if (back % 3 !== 1) put('welfare', { branch_id, kind: 'support', category: pick(['bereavement', 'sickness', 'naming']), member_id: pick(here).id, amount: 100 * Math.ceil(size * 2), paid_on: on(18) }) }
}
serviceRows.forEach((s, i) => { if (i % 12 !== (s.branch_id === HQ ? 0 : 5)) put('giving', { branch_id: s.branch_id, service_id: s.id, kind: 'offering', member_id: null, person_name: s.kind === 'sunday' ? 'Sunday service' : 'Midweek service', amount: (40 + Math.floor(rnd() * 60)) * (s.kind === 'sunday' ? 10 : 4), paid_on: s.service_date, for_month: null }) })
let postRows = [{ id: uid(), branch_id: HQ, title: 'Department heads’ meeting', body: 'Please come with your reports.', event_on: ago(-6), event_time: '5:00 PM' }, { id: uid(), title: 'All-night prayer', body: 'Theme: The city on a hill.', event_on: ago(-12), event_time: '9:00 PM' }, { id: uid(), title: 'Update your phone number', body: 'See the church office if your number has changed.', event_on: null, event_time: '' }, { id: uid(), kind: 'newsletter', for_members: true, title: 'December newsletter', author: 'Church office', link: 'https://drive.google.com/', body: 'What happened this month, the baptism pictures, and the programme for January.\n\nOpen the file to read the whole newsletter.' }, { id: uid(), kind: 'blog', for_members: true, title: 'A city on a hill cannot be hidden', author: 'Pastor Sample', body: 'When people pass through a dark place at night, one lit window is enough to show them the way. Jesus said that we are the light of the world.\n\nThis week, look for one person who needs a little light. A phone call, a visit or a shared meal can be enough.\n\nStart at home. Then think of the neighbour you have not greeted for a while, and the member who has been missing on Sundays.\n\nMay your light shine before others.' }, { id: uid(), branch_id: TEMA, for_members: true, title: 'New time for the Tema midweek service', body: 'The Wednesday service now starts at 6:30 PM.' }].map(p => ({ branch_id: null, event_on: null, event_time: '', kind: 'announcement', for_members: p.title === 'All-night prayer', author: '', link: '', comments_open: true, ...p, created_by: 'overseer', created_at: ago(2) }))

// What each kind of account can do: overseer, church_admin, attendance. The same usual choices as in the database.
let comments = [['A city on a hill cannot be hidden', 'Ama', 'This blessed me. Thank you, Pastor.', true], ['A city on a hill cannot be hidden', 'Kofi', 'I visited a neighbour on Saturday because of this.', true], ['All-night prayer', 'Esi', 'Will there be a bus from Tema?', false], ['New time for the Tema midweek service', 'Yaw', 'Thank you for the reminder.', false]].map(([title, name, body, shown]) => ({ id: uid(), post_id: postRows.find(p => p.title === title).id, name, body, shown, created_at: ago(1) }))
const accessRows = Object.entries({ attendance: [1, 1, 2], offerings: [1, 2, 0], members: [1, 2, 0], forms: [0, 2, 0], giving: [1, 2, 0], welfare: [1, 2, 0], expenses: [1, 2, 0], cancel: [0, 2, 0], reports: [1, 1, 0], posts: [2, 2, 1], settings: [0, 2, 0], accounts: [1, 0, 0], activity: [1, 1, 0] })
  .flatMap(([area, x]) => ['overseer', 'church_admin', 'attendance'].map((role, i) => ({ role, area, level: x[i], usual: x[i] })))
let kindRows = [{ id: 'overseer', name: 'General Overseer', every_branch: true, built_in: true }, { id: 'church_admin', name: 'Church Administrator', every_branch: false, built_in: true }, { id: 'attendance', name: 'Attendance recorder', every_branch: false, built_in: true }]
const levels = role => Object.fromEntries(accessRows.filter(r => r.role === role).map(r => [r.area, r.level]))

// Who is looking
let who = 'admin', tell = () => {}
const me = () => profileRows.find(p => p.id === who)
const boss = () => me().role === 'admin' || !!kindRows.find(k => k.id === me().role)?.every_branch, sees = r => boss() || r.branch_id === me().branch_id, inside = b => r => sees(r) && (!b || r.branch_id === b)
const may = (area, level) => mayDo({ role: me().role, access: levels(me().role) }, area, level), need = yes => { if (!yes) throw new Error('Your account does not have access to do this.') }
const log = (branch_id, action, about) => logRows.unshift({ id: next++, branch_id, at: new Date().toISOString(), who, action, about })
const wait = async v => { await new Promise(r => setTimeout(r, 60)); return v === undefined ? undefined : copy(v) }
const live = (book, b) => books[book].filter(r => !r.cancelled_at).filter(inside(b)), sum = rows => Math.round(rows.reduce((a, r) => a + r.amount * 100, 0)) / 100
const byName = (a, b) => a.name.localeCompare(b.name), person = m => ({ id: m.id, branch_id: m.branch_id, member_no: m.member_no, name: fullName(m), sex: m.sex, status: m.status })

const LOOK = { admin: 'Administrator (you)', overseer: 'General Overseer', hqadmin: 'Church Administrator, Headquarters', temaadmin: 'Church Administrator, Tema', hqcount: 'Attendance recorder, Headquarters', form: 'Member filling the form, no account', news: 'Member reading church news, no account', '': 'Sign-in and sign-up page' }
export const demo = { Bar() {
  const [v, setV] = useState(who)
  demo.sync = setV
  useEffect(() => { const f = () => setV(/^#join/.test(location.hash) ? 'form' : /^#news/.test(location.hash) ? 'news' : who); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  return <div className="demo"><span>Made-up people. See as</span><select aria-label="See the app as" value={v} onChange={e => { const w = e.target.value; setV(w); if (w === 'form') { location.hash = 'join-' + linkCode; return } if (w === 'news') { location.hash = 'news'; return } who = w; if (/^#(join|news)/.test(location.hash)) location.hash = 'home'; tell(who || null) }}>{Object.entries(LOOK).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></div>
} }

export const onSession = cb => { tell = cb; cb(who || null); return () => {} }
export const signIn = async () => { throw new Error('This is the preview. Use the orange bar to see each account.') }
export const signUp = () => wait()
export const signOut = () => { who = ''; demo.sync(''); tell(null) }
export const sendReset = () => wait(), setPassword = () => wait()
export const myAccess = () => { const p = me(); return wait({ ...p, kind: p.role === 'admin' ? 'Administrator' : kindRows.find(k => k.id === p.role)?.name, every_branch: p.role === 'admin' || !!kindRows.find(k => k.id === p.role)?.every_branch, requested_kind: kindRows.find(k => k.id === p.requested_role)?.name, access: levels(p.role), requested_branch: branchRows.find(b => b.id === p.requested_branch_id)?.name }) }
export const updateMyDetails = (full_name, phone) => { Object.assign(me(), { full_name, phone }); return wait() }

export const signupBranches = () => wait(branchRows.filter(b => b.active))
export const branches = () => wait(branchRows.filter(b => boss() || b.id === me().branch_id).sort((a, b) => a.name.localeCompare(b.name)))
export const addBranch = async b => { need(me().role === 'admin'); const n = newBranch(b.name, b.code, b.address, b.phone, iso(new Date())); log(n.id, 'created branch', b.name); return wait(n) }
export const changeBranch = async (id, c) => { Object.assign(branchRows.find(b => b.id === id), c); log(id, 'changed branch', branchRows.find(b => b.id === id).name) }
let driveOn = true
export const address = { url: 'https://your-project.supabase.co', key: 'your-publishable-key' }
export const driveStatus = () => wait({ code: 'made-up-code', pass: '', url: driveOn ? 'https://script.google.com/macros/s/made-up/exec' : null, last_seen: driveOn ? new Date(Date.now() - 240000).toISOString() : null, saved: 96, waiting: 0 })
export const driveRestart = async () => { driveOn = false }
export const driveConnect = async () => { driveOn = true }
let linkCode = 'demo'
export const formLink = () => wait(linkCode)
export const newFormLink = async () => { need(me().role === 'admin'); linkCode = 'demo' + uid() }
export const departments = b => wait(deps.filter(inside(b)))
export const addDepartment = async (branch_id, kind, name) => { if (deps.some(d => d.branch_id === branch_id && d.kind === kind && d.name === name)) throw new Error('This has already been recorded.'); deps.push({ id: uid(), branch_id, kind, name, active: true }) }
export const changeDepartment = async (id, c) => { Object.assign(deps.find(d => d.id === id), c) }
export const openForm = code => { const of = (b, kind) => deps.filter(d => d.branch_id === b.id && d.active && d.kind === kind); return wait(code === linkCode ? { photos: driveOn, branches: branchRows.filter(b => b.form_open && b.active).map(b => ({ id: b.id, name: b.name, departments: of(b, 'department'), groups: of(b, 'group'), offices: of(b, 'office') })) } : null) }
export const sendForm = async (code, d) => { const f = { id: uid(), branch_id: d.branch_id, sent_at: iso(new Date()), photo: null, details: Object.fromEntries(Object.entries(d).map(([k, v]) => [k, Array.isArray(v) ? v : String(v)])) }; formRows.push(f); return wait(f) }
export const sendFormPhoto = async (f, photo) => { f.photo = photo; await wait() }
export const formPhoto = id => wait(formRows.find(f => f.id === id)?.photo ?? null)
export const forms = b => wait(formRows.filter(inside(b)))
export const acceptForm = async (id, existing) => { const f = formRows.find(x => x.id === id), d = { ...f.details, water_baptised: f.details.water_baptised === 'true', holy_ghost_baptised: f.details.holy_ghost_baptised === 'true' }, m = await saveMember(existing, existing ? Object.fromEntries(Object.entries({ ...d, office_asked: d.office_id, office_id: null }).filter(([, v]) => Array.isArray(v) ? v.length : v)) : { address: '', whatsapp: '', occupation: '', marital_status: '', other_names: '', notes: '', ...d, birth_date: d.birth_date || null, department_ids: d.department_ids || [], group_ids: d.group_ids || [], office_id: null, office_asked: d.office_id || null, branch_id: f.branch_id, status: 'active' }); if (f.photo) photos[m.id] = f.photo; await refuseForm(id) }
export const officesAsked = b => wait(memberRows.filter(inside(b)).filter(m => m.office_asked))
export const decideOffice = async (id, yes) => { need(me().role === 'admin'); const m = memberRows.find(x => x.id === id); log(m.branch_id, yes ? 'approved office' : 'refused office', `${fullName(m)}, ${deps.find(d => d.id === m.office_asked).name}`); if (yes) m.office_id = m.office_asked; m.office_asked = null }
export const refuseForm = async id => { formRows.splice(formRows.findIndex(f => f.id === id), 1) }
export const posts = b => wait(postRows.filter(p => !p.branch_id || inside(b)(p)))
export const addPost = p => { postRows.unshift({ ...p, id: uid(), created_by: who, created_at: iso(new Date()) }); return wait() }
export const changePost = (id, p) => { Object.assign(postRows.find(x => x.id === id), p); return wait() }
const talkOf = (p, shown) => comments.filter(c => c.post_id === p.id && c.shown === shown), open = (p, whole) => ({ ...p, start: p.body.slice(0, 240), more: p.body.length > 240, has_link: !!p.link, branch: branchRows.find(b => b.id === p.branch_id)?.name, comments: whole ? talkOf(p, true) : talkOf(p, true).length })
export const churchNews = () => wait(postRows.filter(p => p.for_members).map(p => open(p))), churchPost = id => { const p = postRows.find(x => x.id === id && x.for_members); return wait(p ? open(p, true) : null) }
let checkFirst = true
export const addComment = (post_id, name, body) => { comments.push({ id: uid(), post_id, name, body, shown: !checkFirst, created_at: iso(new Date()) }); return wait(!checkFirst) }
export const commentsWaiting = async b => { const l = levels(me()?.role); if (me()?.role !== 'admin' && (l.posts ?? 0) < 2) return []; return comments.filter(c => !c.shown).map(c => ({ ...c, posts: postRows.find(p => p.id === c.post_id) })).filter(c => c.posts && (boss() ? !b || !c.posts.branch_id || c.posts.branch_id === b : c.posts.branch_id === me().branch_id)) }
export const commentsOf = id => wait(comments.filter(c => c.post_id === id && c.shown)), showComment = id => { comments.find(c => c.id === id).shown = true; return wait() }, removeComment = id => { comments = comments.filter(c => c.id !== id); return wait() }
export const commentsChecked = () => wait(checkFirst), setCommentsChecked = yes => { checkFirst = yes; return wait() }
export const deletePost = id => { postRows = postRows.filter(p => p.id !== id); return wait() }

const counts = s => { const g = memberRows.filter(m => marked[s.id].has(m.id)); return { ...s, men: g.filter(m => m.sex === 'male').length, women: g.filter(m => m.sex === 'female').length } }
const sorted = b => serviceRows.filter(inside(b)).map(counts).sort((a, b) => b.service_date.localeCompare(a.service_date))
const newest = s => s.men + s.women + s.visitors_men + s.visitors_women + s.visitors_children
export const dashboard = b => {
  const m0 = monthBack(0), d = {}, one = b || me().branch_id, mine = memberRows.filter(inside(b)), active = mine.filter(m => m.status === 'active'), month = (book, x = b) => sum(live(book, x).filter(r => r.paid_on >= m0))
  if (one && may('attendance')) d.services = sorted(one).slice(0, 8).reverse()
  if (me().role === 'admin') d.offices = mine.filter(m => m.office_asked).length
  if (may('forms', 2)) d.forms = formRows.filter(inside(b)).length
  if (may('giving')) d.giving_month = month('giving')
  if (may('expenses')) d.expenses_month = month('expenses')
  if (may('welfare')) d.welfare_balance = fund(b)
  if (may('accounts', 2)) d.pending = waiting().length
  if (may('members')) Object.assign(d, { members: active.length, new_members: mine.filter(m => m.joined_on >= m0).length,
    birthdays: Array.from({ length: 7 }, (_, i) => ago(-i)).flatMap(x => active.filter(m => m.birth_date?.slice(5) === x.slice(5)).map(m => ({ id: m.id, branch_id: m.branch_id, name: `${m.first_name} ${m.surname}`, phone: m.phone, day: x }))) })
  if (boss() && !b) d.branches = branchRows.map(x => { const s = sorted(x.id)[0]; return { id: x.id, name: x.name, members: active.filter(m => m.branch_id === x.id).length, last_date: s?.service_date, last_total: s && newest(s), giving_month: month('giving', x.id), expenses_month: month('expenses', x.id), welfare: fund(x.id) } })
  return wait(d)
}
export const members = b => wait(memberRows.filter(inside(b)).sort((a, b) => fullName(a).localeCompare(fullName(b))))
export const saveMember = async (id, given) => { const m = { ...given }, had = memberRows.find(x => x.id === id)?.office_id ?? null; if (me().role !== 'admin' && 'office_id' in m && (m.office_id ?? null) !== had) { m.office_asked = m.office_id; m.office_id = had } let row = memberRows.find(x => x.id === id); if (row) Object.assign(row, m); else { row = { ...m, id: uid(), member_no: count(m.branch_id, 'members') }; memberRows.push(row) } log(row.branch_id, id ? 'changed member' : 'added member', fullName(row)); return wait(row) }
export const addMembers = async rows => { for (const r of rows) await saveMember(null, { ...r, status: 'active' }) }
export const deleteMember = async id => { if (['giving', 'welfare'].some(b => books[b].some(r => r.member_id === id))) throw new Error('This cannot be deleted because other records use it.'); memberRows.splice(memberRows.findIndex(m => m.id === id), 1) }
export const photo = id => wait(photos[id] ?? null), savePhoto = (id, data) => { photos[id] = data; return wait() }
export const people = b => wait(memberRows.filter(inside(b)).map(person).sort(byName))
export const staffNames = () => wait(profileRows.filter(p => p.status !== 'pending').map(p => ({ id: p.id, full_name: p.full_name })))

export const services = b => wait(sorted(b))
export const addService = async s => { if (serviceRows.some(x => x.branch_id === s.branch_id && x.service_date === s.service_date && x.kind === s.kind && x.title === s.title)) throw new Error('This has already been recorded.'); const row = { visitors_men: 0, visitors_women: 0, visitors_children: 0, ...s, id: uid() }; serviceRows.push(row); marked[row.id] = new Set(); return wait(row) }
export const changeService = (id, s) => { Object.assign(serviceRows.find(x => x.id === id), s); return wait() }
export const deleteService = id => { serviceRows.splice(serviceRows.findIndex(s => s.id === id), 1); return wait() }
export const marks = id => wait([...marked[id]])
export const mark = async (b, s, m, on) => { on ? marked[s].add(m) : marked[s].delete(m) }
export const absent = (b, n) => wait(branchRows.flatMap(x => { const here = sorted(x.id), r = here.filter(s => s.kind === 'sunday').slice(0, n); return r.length < n ? [] : memberRows.filter(inside(b)).filter(m => m.branch_id === x.id && m.status === 'active' && !r.some(s => marked[s.id].has(m.id))).map(m => ({ ...person(m), phone: may('members') ? m.phone : '', last_seen: here.find(s => marked[s.id].has(m.id))?.service_date ?? null })) }).sort(byName))
export const memberServices = id => wait(sorted().filter(s => marked[s.id].has(id)))

export const entries = (book, b, from, to) => wait(books[book].filter(inside(b)).filter(r => r.paid_on >= from && r.paid_on <= to).sort((x, y) => y.paid_on.localeCompare(x.paid_on) || y.number - x.number))
export const addEntry = async (b, e) => { need(may(e.service_id ? 'offerings' : b, 2)); const r = put(b, { ...e, recorded_by: who }); log(r.branch_id, 'recorded', `${b} no. ${r.number}, GHS ${r.amount}`); return wait(r) }
export const offerings = (b, service) => wait(books.giving.filter(inside(b)).filter(r => service ? r.service_id === service : r.service_id))
export const cancelEntry = async (b, id, reason) => { const r = books[b].find(x => x.id === id); Object.assign(r, { cancelled_at: 'now', cancel_reason: reason }); log(r.branch_id, 'cancelled', `${b} no. ${r.number}, GHS ${r.amount}. Reason: ${reason}`); return wait() }
export const memberEntries = (b, id) => wait(books[b].filter(r => r.member_id === id).sort((x, y) => y.paid_on.localeCompare(x.paid_on)))
export const yearGrid = (source, y, b) => { const rows = source === 'tithe' ? live('giving', b).filter(r => r.kind === 'tithe') : live('welfare', b).filter(r => r.kind === 'contribution'); return wait(memberRows.filter(inside(b)).filter(m => m.status === 'active').map(m => { const mine = rows.filter(r => r.member_id === m.id && r.for_month?.startsWith(y)), months = Array.from({ length: 12 }, (_, i) => sum(mine.filter(r => +r.for_month.slice(5, 7) === i + 1))); return { ...person(m), months, total: sum(mine) } }).sort(byName)) }
const signed = r => ({ amount: r.kind === 'support' ? -r.amount : r.amount }), fund = b => sum(live('welfare', b).map(signed))
export const welfareBalance = b => wait(fund(b))
export const financeSummary = async (from, to, b) => {
  const during = r => r.paid_on >= from && r.paid_on <= to, before = r => r.paid_on < from, g = live('giving', b).filter(during), e = live('expenses', b).filter(during), w = live('welfare', b)
  const group = (rows, k) => [...new Set(rows.map(r => r[k]))].map(label => ({ label, total: sum(rows.filter(r => r[k] === label)) })).sort((a, b) => b.total - a.total)
  const months = [...new Set([...g, ...e].map(r => r.paid_on.slice(0, 7)))].sort().map(month => ({ month, income: sum(g.filter(r => r.paid_on.startsWith(month))), expenses: sum(e.filter(r => r.paid_on.startsWith(month))) }))
  return wait({ brought_forward: sum(live('giving', b).filter(before)) - sum(live('expenses', b).filter(before)), income: group(g, 'kind'), expenses: group(e, 'category'), methods: group(g, 'method'), months, branches: boss() && !b ? branchRows.map(x => ({ name: x.name, income: sum(g.filter(r => r.branch_id === x.id)), expenses: sum(e.filter(r => r.branch_id === x.id)) })) : [], welfare: { brought_forward: sum(w.filter(before).map(signed)), contributions: sum(w.filter(r => during(r) && r.kind === 'contribution')), support: sum(w.filter(r => during(r) && r.kind === 'support')) } })
}

const waiting = () => profileRows.filter(p => p.status === 'pending' && (boss() || p.requested_branch_id === me().branch_id))
export const accounts = () => wait([...waiting(), ...profileRows.filter(p => p.status !== 'pending' && sees(p))])
export const access = () => wait([...accessRows]), kinds = () => wait([...kindRows])
const nameFree = (name, id) => { if ([{ name: 'Administrator' }, ...kindRows].some(k => k.id !== id && k.name.toLowerCase() === name.trim().toLowerCase())) throw new Error('There is already a kind of account with this name.') }
export const addKind = async k => { nameFree(k.name); const id = uid(); kindRows.push({ id, name: k.name.trim(), every_branch: k.every_branch, built_in: false }); accessRows.filter(r => r.role === (k.from || 'attendance')).forEach(r => { const level = k.from ? r.level : +(r.area === 'posts'); accessRows.push({ role: id, area: r.area, level, usual: level }) }); log(null, 'created kind of account', k.name); return wait(id) }
export const renameKind = async (id, name) => { nameFree(name, id); kindRows = kindRows.map(k => k.id === id ? { ...k, name: name.trim() } : k); await wait() }
export const removeKind = async id => { if (profileRows.some(p => p.role === id && p.status === 'approved')) throw new Error('People still use this kind of account. Give them another kind under Accounts first, or stop their accounts.'); kindRows = kindRows.filter(k => k.id !== id); await wait() }
export const saveAccess = async choices => { for (const r of accessRows) { const to = choices[r.role]?.[r.area] ?? r.level; if (to !== r.level) { r.level = to; log(null, 'changed what accounts can do', `${kindRows.find(k => k.id === r.role).name}, ${r.area}: ${['no access', 'see only', 'see and enter'][to]}`) } } return wait() }
export const setAccount = (id, a) => { Object.assign(profileRows.find(p => p.id === id), { ...a, branch_id: a.branch_id || null }); log(a.branch_id || null, 'changed account', `${profileRows.find(p => p.id === id).full_name}: ${a.status}, ${kindRows.find(k => k.id === a.role)?.name || 'Administrator'}`); return wait() }
export const activity = b => wait([...logRows, ...books.giving.slice(-60).reverse().map(r => ({ id: r.id, branch_id: r.branch_id, at: r.paid_on + 'T10:15:00', who: r.recorded_by, action: 'recorded', about: `giving no. ${r.number}, ${r.kind}, GHS ${r.amount}` }))].filter(l => l.branch_id ? inside(b)(l) : boss() && !b))
