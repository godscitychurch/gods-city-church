// Checks what each kind of account can really do, against the real database rules. Run tests/up.sh first (it must be a fresh database).
import { execSync } from 'node:child_process'
import { createHmac } from 'node:crypto'
const sql = q => execSync('psql -h /tmp -p 5490 -U postgres -qAt -v ON_ERROR_STOP=1', { input: q }).toString().trim()
const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url')
const jwt = sub => { const h = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + b64({ sub, role: 'authenticated', exp: 4e9 }); return h + '.' + createHmac('sha256', 'x'.repeat(40)).update(h).digest('base64url') }
const ids = {}
const call = async (who, method, path, body) => {
  const r = await fetch('http://localhost:3990/' + path, { method, headers: { ...(who && { authorization: 'Bearer ' + jwt(ids[who]) }), 'content-type': 'application/json', prefer: 'return=representation' }, body: body && JSON.stringify(body) })
  const t = await r.text(); return { ok: r.ok, data: t ? JSON.parse(t) : null }
}
const rpc = (who, f, a = {}) => call(who, 'POST', 'rpc/' + f, a), add = (who, t, row) => call(who, 'POST', t, row), len = async (who, path) => (await call(who, 'GET', path)).data?.length ?? 'refused'
let bad = 0, n = 0
const is = (name, got, want) => { n++; if (JSON.stringify(got) !== JSON.stringify(want)) { bad++; console.log('FAIL', name, '| got', JSON.stringify(got), '| want', JSON.stringify(want)) } }
const yes = (name, r) => is(name + (r.ok ? '' : ' ' + JSON.stringify(r.data)), r.ok, true), no = (name, r) => is(name, r.ok, false)
const join = (key, role, branch) => { ids[key] = sql(`insert into auth.users(email, raw_user_meta_data) values('${key}@x.org', '${JSON.stringify({ full_name: key, role, branch_id: branch, status: 'approved' })}') returning id`) }

const HQ = sql(`select id from branches`)
join('me', 'admin', HQ); is('admin cannot be requested', sql(`select requested_role||status from profiles`), 'attendancepending')
no('app cannot make an administrator', await rpc('me', 'make_administrator', { their_email: 'me@x.org' })); sql(`select make_administrator('ME@x.org')`)
join('go', 'overseer'); join('hqA', 'church_admin', HQ); join('hqR', 'attendance', HQ); join('new', 'overseer', HQ)
const set = (who, k, role, branch, status = 'approved') => rpc(who, 'set_account', { account: ids[k], new_status: status, new_role: role, new_branch: branch ?? null })
yes('I approve the overseer', await set('me', 'go', 'overseer'))
no('overseer cannot create a branch', await add('go', 'branches', { name: 'X branch', code: 'XX' }))
const T = (await add('me', 'branches', { name: 'Tema', code: 'TEMA' })).data[0].id
is('new branch has departments', await len('me', 'departments?branch_id=eq.' + T), 13)
join('tA', 'church_admin', T); join('tR', 'attendance', T)
yes('overseer approves church admin', await set('go', 'hqA', 'church_admin', HQ)); await set('go', 'hqR', 'attendance', HQ); await set('me', 'tA', 'church_admin', T); await set('me', 'tR', 'attendance', T)
no('account needs a branch', await set('me', 'new', 'church_admin', null)); no('old kinds are gone', await set('me', 'new', 'pastor', HQ))
no('overseer cannot make overseer', await set('go', 'new', 'overseer')); no('overseer cannot touch me', await set('go', 'me', 'attendance', HQ)); no('I cannot lock myself out', await set('me', 'me', 'attendance', HQ))
no('church admin cannot approve', await set('hqA', 'new', 'attendance', HQ)); no('waiting person cannot approve self', await set('new', 'new', 'overseer'))
for (const w of ['hqA', 'hqR', 'new']) no(w + ' cannot create a branch', await add(w, 'branches', { name: 'Y ' + w, code: 'YY' }))

const M = (who, branch_id, surname) => add(who, 'members', { branch_id, first_name: 'Ama', surname, sex: 'female', phone: '0240000000', birth_date: new Date().toISOString().slice(0, 10).replace(/^\d+/, '1990') })
const h = (await M('hqA', HQ, 'Hq')).data[0], t = (await M('tA', T, 'Tema')).data[0]
is('numbers start at 1 in each branch', [h.member_no, t.member_no, (await M('go', HQ, 'Two')).data[0].member_no], [1, 1, 2])
no('hq admin cannot add to Tema', await M('hqA', T, 'X')); no('recorder cannot add', await M('tR', T, 'X')); no('waiting person cannot add', await M('new', HQ, 'X'))
is('cannot change Tema member', (await call('hqA', 'PATCH', 'members?id=eq.' + t.id, { surname: 'Z' })).data, []); no('cannot move a member', await call('hqA', 'PATCH', 'members?id=eq.' + h.id, { branch_id: T }))
const hd = (await call('hqA', 'GET', 'departments?limit=1')).data[0].id; no('no department from another branch', await call('tA', 'PATCH', 'members?id=eq.' + t.id, { department_id: hd }))
yes('photo', await add('hqA', 'member_photos', { member_id: h.id, data: 'data:image/jpeg;base64,AA' })); no('no photo on another branch', await add('hqA', 'member_photos', { member_id: t.id, data: 'data:image/jpeg;base64,AA' }))

const S = (who, branch_id) => add(who, 'services', { branch_id, kind: 'sunday' })
const sh = (await S('hqR', HQ)).data[0].id, st = (await S('tR', T)).data[0].id; no('recorder cannot open service elsewhere', await S('hqR', T))
const mark = (who, branch_id, service_id, member_id) => add(who, 'attendance', { branch_id, service_id, member_id })
yes('recorder marks', await mark('hqR', HQ, sh, h.id)); await mark('tA', T, st, t.id)
no('cannot mark elsewhere', await mark('hqR', T, st, t.id)); no('cannot mark a Tema member in HQ', await mark('hqR', HQ, sh, t.id)); no('waiting person cannot mark', await mark('new', HQ, sh, h.id))
is('cannot delete marked service', (await call('hqR', 'DELETE', 'services?id=eq.' + sh)).data, [])

const month = new Date().toISOString().slice(0, 8) + '01', y = +month.slice(0, 4), G = (who, branch_id, member_id, x) => add(who, 'giving', { branch_id, member_id, kind: 'tithe', amount: 100, for_month: month, ...x })
const g = await G('hqA', HQ, h.id); yes('tithe', g); await G('tA', T, t.id, { amount: 40 }); is('receipt numbers per branch', sql('select string_agg(number::text, \',\') from giving'), '1,1')
no('tithe elsewhere', await G('hqA', T, t.id)); no('Tema member in HQ book', await G('hqA', HQ, t.id)); no('recorder no money', await G('hqR', HQ, h.id)); no('waiting no money', await G('new', HQ, h.id)); no('negative', await G('hqA', HQ, h.id, { amount: -1 })); no('fake recorder', await G('hqA', HQ, h.id, { recorded_by: ids.go })); no('chosen number', await G('hqA', HQ, h.id, { number: 9 }))
for (const w of ['me', 'hqA']) { no(w + ' cannot edit money', await call(w, 'PATCH', 'giving?id=eq.' + g.data[0].id, { amount: 1 })); no(w + ' cannot delete money', await call(w, 'DELETE', 'giving?id=eq.' + g.data[0].id)) }
for (const [w, b, m] of [['hqA', HQ, h.id], ['tA', T, t.id]]) { yes('welfare', await add(w, 'welfare', { branch_id: b, kind: 'contribution', member_id: m, amount: 20 })); yes('expense', await add(w, 'expenses', { branch_id: b, category: 'Water', person_name: 'GWCL', amount: 15 })); yes('post', await add(w, 'posts', { branch_id: b, title: 'News ' + w })) }
no('branch cannot post to all', await add('hqA', 'posts', { title: 'All' })); yes('overseer posts to all', await add('go', 'posts', { title: 'All' })); no('recorder cannot post', await add('hqR', 'posts', { branch_id: HQ, title: 'Hi' }))

// Members' form, with no account
const code = sql(`select form_code from branches where id='${HQ}'`), form = { surname: 'Form', first_name: 'Efua', sex: 'female', phone: '0245555555', birth_date: '1999-02-03', status: 'deceased', notes: 'x', department_id: hd }
is('form opens', (await rpc(null, 'open_form', { form: code })).data.branch, 'Headquarters'); is('wrong link', (await rpc(null, 'open_form', { form: 'abc' })).data, null); no('wrong link cannot send', await rpc(null, 'send_form', { form: 'abc', details: form }))
yes('form sent', await rpc(null, 'send_form', { form: code, details: form })); yes('sent again replaces', await rpc(null, 'send_form', { form: code, details: { ...form, address: 'Tema' } })); yes('second person', await rpc(null, 'send_form', { form: code, details: { ...form, first_name: 'Ama', surname: 'Hq', phone: '0200000000' } }))
for (const [k, v] of [['surname', ''], ['sex', 'x'], ['phone', '1'], ['birth_date', '2999-01-01'], ['birth_date', 'rubbish'], ['address', 'x'.repeat(300)]]) no('form refuses bad ' + k, await rpc(null, 'send_form', { form: code, details: { ...form, [k]: v } }))
no('form refuses bad photo', await rpc(null, 'send_form', { form: code, details: form, photo: 'http://x' }))
is('extra answers dropped', sql(`select bool_or(details ? 'status' or details ? 'notes') from member_forms`), 'f'); is('not a member yet', sql(`select count(*) from members where surname='Form'`), '0')
const forms = (await call('hqA', 'GET', 'member_forms?order=sent_at')).data, F1 = forms.find(f => f.details.surname === 'Form').id, F2 = forms.find(f => f.details.surname === 'Hq').id
const counts = async (path, want) => { for (const w of Object.keys(ids)) is(w + ' sees ' + path, await len(w, path), want[w] ?? 0) }
await counts('member_forms', { me: 2, go: 2, hqA: 2 })
no('Tema admin cannot accept', await rpc('tA', 'accept_form', { form: F1 })); no('recorder cannot accept', await rpc('hqR', 'accept_form', { form: F1 })); no('visitor cannot accept', await rpc(null, 'accept_form', { form: F1 }))
yes('accept as new', await rpc('hqA', 'accept_form', { form: F1 })); is('added', sql(`select status||member_no||address||(department_id is not null) from members where surname='Form'`), 'active3Tematrue')
no('cannot fill in a Tema member', await rpc('hqA', 'accept_form', { form: F2, existing: t.id })); yes('fill in existing', await rpc('hqA', 'accept_form', { form: F2, existing: h.id })); is('filled in', sql(`select phone||member_no from members where id='${h.id}'`), '02000000001')
yes('new link', await rpc('hqA', 'new_form_link', { b: HQ })); is('old link dead', (await rpc(null, 'open_form', { form: code })).data, null); no('no new link elsewhere', await rpc('hqA', 'new_form_link', { b: T }))
yes('branch closes its form', await call('hqA', 'PATCH', 'branches?id=eq.' + HQ, { form_open: false })); is('closed', (await rpc(null, 'open_form', { form: sql(`select form_code from branches where id='${HQ}'`) })).data, null)
no('branch cannot rename itself', await call('hqA', 'PATCH', 'branches?id=eq.' + HQ, { name: 'Mine' })); is('branch cannot change another', (await call('hqA', 'PATCH', 'branches?id=eq.' + T, { phone: '1' })).data, [])

// Who sees what
const both = x => ({ me: 2 * x, go: 2 * x, hqA: x, tA: x }), all4 = x => ({ ...both(x), hqR: x, tR: x })
await counts('branches', all4(1)); await counts('departments', all4(13)); await counts('members', { me: 4, go: 4, hqA: 3, tA: 1 }); await counts('member_photos', { me: 1, go: 1, hqA: 1 }); await counts('services', all4(1)); await counts('attendance', all4(1))
for (const x of ['giving', 'welfare', 'expenses']) await counts(x, both(1))
await counts('posts', { me: 3, go: 3, hqA: 2, tA: 2, hqR: 2, tR: 2 }); await counts('profiles', { me: 7, go: 7, hqA: 1, hqR: 1, tA: 1, tR: 1, new: 1 })
is('recorder sees names of own branch only', [(await rpc('tR', 'people')).data.length, (await rpc('tR', 'people', { b: HQ })).data.length, (await rpc('new', 'people')).data.length], [1, 0, 0])
is('services list stays inside', [(await rpc('tA', 'service_list', { b: HQ })).data.length, (await rpc('go', 'service_list')).data.length, (await rpc('go', 'service_list', { b: T })).data.length], [0, 2, 1])
is('grid stays inside', [(await rpc('tA', 'year_grid', { source: 'tithe', y, b: HQ })).data, (await rpc('hqR', 'year_grid', { source: 'tithe', y })).data, (await rpc('tA', 'year_grid', { source: 'tithe', y })).data.map(r => r.total), (await rpc('go', 'year_grid', { source: 'tithe', y })).data.reduce((a, r) => a + r.total, 0)], [[], [], [40], 140])
const span = { from_date: month, to_date: `${y}-12-31` }, inc = async (w, b) => { const r = await rpc(w, 'finance_summary', { ...span, ...(b && { b }) }); return r.ok ? r.data.income[0].total : 'refused' }
is('reports', [await inc('me'), await inc('go', T), await inc('hqA'), await inc('hqA', HQ), await inc('hqA', T), await inc('hqR'), await inc('new')], [140, 40, 100, 100, 'refused', 'refused', 'refused'])
is('branch comparison only for leaders', [(await rpc('go', 'finance_summary', span)).data.branches.map(b => b.income), (await rpc('hqA', 'finance_summary', span)).data.branches], [[100, 40], []])
is('welfare balance', [(await rpc('go', 'welfare_balance')).data, (await rpc('tA', 'welfare_balance', { b: HQ })).data, (await rpc('tA', 'welfare_balance')).data, (await rpc('tR', 'welfare_balance')).data], [40, 0, 20, null])
is('home', [Object.keys((await rpc('hqR', 'dashboard')).data), (await rpc('hqA', 'dashboard', { b: T })).data.members, (await rpc('go', 'dashboard')).data.branches.map(b => [b.name, b.members, b.last_total, b.giving_month, b.welfare]), (await rpc('go', 'dashboard', { b: T })).data.members, (await rpc('new', 'dashboard')).data], [['services'], 3, [['Headquarters', 3, 1, 100, 20], ['Tema', 1, 1, 40, 20]], 1, null])
const abs = async (w, b) => (await rpc(w, 'absent_members', { last_sundays: 1, ...(b && { b }) })).data.map(m => m.phone).sort(); is('absent list, phone hidden from recorder', [await abs('hqA'), await abs('hqR'), await abs('tA')], [['0240000000', '0245555555'], ['', ''], []])
no('Tema cannot cancel HQ', await rpc('tA', 'cancel_entry', { book: 'giving', entry: g.data[0].id, reason: 'wrong' })); no('unknown book', await rpc('me', 'cancel_entry', { book: 'profiles', entry: ids.go, reason: 'wrong' })); yes('cancel', await rpc('hqA', 'cancel_entry', { book: 'giving', entry: g.data[0].id, reason: 'wrong' })); no('cancel twice', await rpc('hqA', 'cancel_entry', { book: 'giving', entry: g.data[0].id, reason: 'wrong' }))
const logs = await len('go', 'activity_log'), hl = await len('hqA', 'activity_log'), tl = await len('tA', 'activity_log'); is('log split by branch', [logs > hl && hl > tl && tl > 0, await len('hqR', 'activity_log')], [true, 0])
no('own profile not writable', await call('hqR', 'PATCH', 'profiles?id=eq.' + ids.hqR, { role: 'admin' })); is('church admin cannot delete members', (await call('hqA', 'DELETE', 'members?id=eq.' + h.id)).data, []); no('member with money stays', await call('me', 'DELETE', 'members?id=eq.' + h.id))
await set('go', 'hqA', 'church_admin', HQ, 'stopped'); is('stopped account sees nothing', [await len('hqA', 'members'), await len('hqA', 'giving'), (await rpc('hqA', 'people')).data.length], [0, 0, 0])
for (const x of ['branches', 'counters', 'departments', 'profiles', 'members', 'member_photos', 'member_forms', 'services', 'attendance', 'giving', 'welfare', 'expenses', 'posts', 'activity_log']) no('no account: blocked from ' + x, await call(null, 'GET', x))
for (const f of ['people', 'dashboard', 'my_access', 'staff_names', 'welfare_balance', 'service_list']) no('no account: blocked from ' + f, await rpc(null, f)); is('no account: branch names', (await rpc(null, 'signup_branches')).data.map(b => Object.keys(b).join()), ['id,name', 'id,name'])
console.log(`${n - bad} of ${n} checks passed`); process.exit(bad ? 1 : 0)
