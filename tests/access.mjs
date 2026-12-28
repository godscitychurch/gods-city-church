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
is('new branch has departments', await len('me', 'departments?branch_id=eq.' + T), 17)
join('tA', 'church_admin', T); join('tR', 'attendance', T)
no('overseer cannot approve', await set('go', 'hqA', 'church_admin', HQ)); yes('I approve church admin', await set('me', 'hqA', 'church_admin', HQ)); await set('me', 'hqR', 'attendance', HQ); await set('me', 'tA', 'church_admin', T); await set('me', 'tR', 'attendance', T)
no('account needs a branch', await set('me', 'new', 'church_admin', null)); no('old kinds are gone', await set('me', 'new', 'pastor', HQ))
no('overseer cannot make overseer', await set('go', 'new', 'overseer')); no('overseer cannot touch me', await set('go', 'me', 'attendance', HQ)); no('I cannot lock myself out', await set('me', 'me', 'attendance', HQ))
no('church admin cannot approve', await set('hqA', 'new', 'attendance', HQ)); no('waiting person cannot approve self', await set('new', 'new', 'overseer'))
for (const w of ['hqA', 'hqR', 'new']) no(w + ' cannot create a branch', await add(w, 'branches', { name: 'Y ' + w, code: 'YY' }))

const M = (who, branch_id, surname) => add(who, 'members', { branch_id, first_name: 'Ama', surname, sex: 'female', phone: '0240000000', birth_date: new Date().toISOString().slice(0, 10).replace(/^\d+/, '1990') })
const h = (await M('hqA', HQ, 'Hq')).data[0], t = (await M('tA', T, 'Tema')).data[0]
is('numbers start at 1 in each branch', [h.member_no, t.member_no, (await M('me', HQ, 'Two')).data[0].member_no], [1, 1, 2])
no('hq admin cannot add to Tema', await M('hqA', T, 'X')); no('recorder cannot add', await M('tR', T, 'X')); no('waiting person cannot add', await M('new', HQ, 'X'))
is('cannot change Tema member', (await call('hqA', 'PATCH', 'members?id=eq.' + t.id, { surname: 'Z' })).data, []); no('cannot move a member', await call('hqA', 'PATCH', 'members?id=eq.' + h.id, { branch_id: T }))
const hd = (await call('hqA', 'GET', 'departments?kind=eq.department&limit=1')).data[0].id; no('no department from another branch', await call('tA', 'PATCH', 'members?id=eq.' + t.id, { department_ids: [hd] }))
const pickOf = async (w, kind) => (await call(w, 'GET', `departments?limit=1&kind=eq.${kind}`)).data[0].id, hg = await pickOf('hqA', 'group'), ho = await pickOf('hqA', 'office'), put = (w, id, c) => call(w, 'PATCH', 'members?id=eq.' + id, c)
for (const [w, k, v] of [['tA', 'group_id', hg], ['tA', 'office_id', ho]]) no(k + ' from another branch', await put(w, t.id, { [k]: v })); for (const c of [{ department_ids: [hg] }, { department_ids: [hd, ho] }, { department_ids: ['00000000-0000-0000-0000-000000000000'] }, { group_id: ho }, { office_id: hd }, { group_id: hd }]) no('wrong list ' + Object.keys(c), await put('hqA', h.id, c))
const hd2 = (await call('hqA', 'GET', 'departments?kind=eq.department&limit=1&offset=1')).data[0].id; yes('two departments', await put('hqA', h.id, { department_ids: [hd, hd2, hd], group_id: hg, office_id: ho })); is('both kept once', sql(`select cardinality(department_ids) from members where id='${h.id}'`), '2'); yes('same name in two lists', await add('hqA', 'departments', { branch_id: HQ, kind: 'office', name: 'Choir' })); no('not twice in one', await add('hqA', 'departments', { branch_id: HQ, kind: 'office', name: 'Choir' })); no('no other kind', await add('hqA', 'departments', { branch_id: HQ, kind: 'x', name: 'Zed' })); no('kind stays', await call('hqA', 'PATCH', 'departments?id=eq.' + hg, { kind: 'office' })); sql(`delete from departments where kind='office' and name='Choir'`)
yes('photo', await add('hqA', 'member_photos', { member_id: h.id, data: 'data:image/jpeg;base64,AA' })); no('overseer cannot add a member', await M('go', HQ, 'X')); is('overseer cannot change a member', (await call('go', 'PATCH', 'members?id=eq.' + h.id, { surname: 'Z' })).data, []); no('overseer cannot add a photo', await add('go', 'member_photos', { member_id: t.id, data: 'data:image/jpeg;base64,AA' })); is('overseer cannot delete a photo', (await call('go', 'DELETE', 'member_photos?member_id=eq.' + h.id)).data, []); no('no photo on another branch', await add('hqA', 'member_photos', { member_id: t.id, data: 'data:image/jpeg;base64,AA' }))

const S = (who, branch_id) => add(who, 'services', { branch_id, kind: 'sunday' })
const sh = (await S('hqR', HQ)).data[0].id, st = (await S('tR', T)).data[0].id; no('recorder cannot open service elsewhere', await S('hqR', T))
const mark = (who, branch_id, service_id, member_id) => add(who, 'attendance', { branch_id, service_id, member_id })
yes('recorder marks', await mark('hqR', HQ, sh, h.id)); yes('Tema recorder marks', await mark('tR', T, st, t.id))
for (const w of ['go', 'hqA']) { no(w + ' cannot start a service', await S(w, HQ)); no(w + ' cannot mark', await mark(w, HQ, sh, h.id)); is(w + ' cannot unmark', (await call(w, 'DELETE', 'attendance?service_id=eq.' + sh)).data, []); is(w + ' cannot change visitors', (await call(w, 'PATCH', 'services?id=eq.' + sh, { visitors_men: 5 })).data, []); is(w + ' cannot delete a service', (await call(w, 'DELETE', 'services?id=eq.' + sh)).data, []) }
yes('I start a service', await add('me', 'services', { branch_id: HQ, kind: 'prayer' })); const sp = sql(`select id from services where kind='prayer'`); yes('I mark', await mark('me', HQ, sp, h.id)); yes('I delete it', await call('me', 'DELETE', 'services?id=eq.' + sp))
no('cannot mark elsewhere', await mark('hqR', T, st, t.id)); no('cannot mark a Tema member in HQ', await mark('hqR', HQ, sh, t.id)); no('waiting person cannot mark', await mark('new', HQ, sh, h.id))
is('cannot delete marked service', (await call('hqR', 'DELETE', 'services?id=eq.' + sh)).data, [])

const month = new Date().toISOString().slice(0, 8) + '01', y = +month.slice(0, 4), G = (who, branch_id, member_id, x) => add(who, 'giving', { branch_id, member_id, kind: 'tithe', amount: 100, for_month: month, ...x })
const g = await G('hqA', HQ, h.id); yes('tithe', g); await G('tA', T, t.id, { amount: 40 }); is('receipt numbers per branch', sql('select string_agg(number::text, \',\') from giving'), '1,1')
for (const [b, k, x] of [[HQ, 'giving', { kind: 'offering' }], [HQ, 'welfare', { kind: 'contribution', person_name: 'x' }], [HQ, 'expenses', { category: 'Water', person_name: 'x' }], [HQ, 'posts', null], [HQ, 'departments', null]]) no('overseer cannot add ' + k, await add('go', k, { branch_id: b, ...(k === 'posts' ? { title: 'Hi all' } : k === 'departments' ? { name: 'New one' } : { amount: 1, ...x }) }))
no('tithe elsewhere', await G('hqA', T, t.id)); no('Tema member in HQ book', await G('hqA', HQ, t.id)); no('recorder no money', await G('hqR', HQ, h.id)); no('waiting no money', await G('new', HQ, h.id)); no('negative', await G('hqA', HQ, h.id, { amount: -1 })); no('fake recorder', await G('hqA', HQ, h.id, { recorded_by: ids.go })); no('chosen number', await G('hqA', HQ, h.id, { number: 9 }))
for (const w of ['me', 'hqA']) { no(w + ' cannot edit money', await call(w, 'PATCH', 'giving?id=eq.' + g.data[0].id, { amount: 1 })); no(w + ' cannot delete money', await call(w, 'DELETE', 'giving?id=eq.' + g.data[0].id)) }
for (const [w, b, m] of [['hqA', HQ, h.id], ['tA', T, t.id]]) { yes('welfare', await add(w, 'welfare', { branch_id: b, kind: 'contribution', member_id: m, amount: 20 })); yes('expense', await add(w, 'expenses', { branch_id: b, category: 'Water', person_name: 'GWCL', amount: 15 })); yes('post', await add(w, 'posts', { branch_id: b, title: 'News ' + w })) }
no('branch cannot post to all', await add('hqA', 'posts', { title: 'All' })); no('overseer cannot post', await add('go', 'posts', { title: 'All' })); yes('I post to all', await add('me', 'posts', { title: 'All' })); no('recorder cannot post', await add('hqR', 'posts', { branch_id: HQ, title: 'Hi' }))

// Offerings of a service
const O = (who, branch_id, service_id) => add(who, 'giving', { branch_id, service_id, kind: 'offering', amount: 7, person_name: 'Sunday service' })
const o1 = await O('hqA', HQ, sh); yes('church admin records offering', o1); const o2 = await O('me', T, st); yes('I record offering', o2)
no('recorder cannot record offering', await O('hqR', HQ, sh)); no('not in another branch', await O('hqA', T, st)); no('service of another branch refused', await O('hqA', HQ, st)); no('waiting person refused', await O('new', HQ, sh))
is('recorder sees no offering', await len('hqR', 'giving?service_id=not.is.null'), 0); is('admin sees own only', await len('tA', 'giving?service_id=not.is.null'), 1); no('service with money stays', await call('me', 'DELETE', 'services?id=eq.' + sh))
sql(`delete from giving where service_id is not null`)

// Members' form, with no account
const code = sql(`select form_code from branches where id='${HQ}'`), form = { surname: 'Form', first_name: 'Efua', sex: 'female', phone: '0245555555', birth_date: '1999-02-03', status: 'deceased', notes: 'x', department_ids: [hd, hd2, hg, 'rubbish'], group_id: hg, office_id: ho }
is('form opens', (await rpc(null, 'open_form', { form: code })).data.branch, 'Headquarters'); is('wrong link', (await rpc(null, 'open_form', { form: 'abc' })).data, null); no('wrong link cannot send', await rpc(null, 'send_form', { form: 'abc', details: form }))
yes('form sent', await rpc(null, 'send_form', { form: code, details: form })); yes('sent again replaces', await rpc(null, 'send_form', { form: code, details: { ...form, address: 'Tema' } })); yes('second person, old page', await rpc(null, 'send_form', { form: code, details: { ...form, department_ids: undefined, department_id: hd2, first_name: 'Ama', surname: 'Hq', phone: '0200000000' } }))
for (const [k, v] of [['surname', ''], ['sex', 'x'], ['phone', '1'], ['birth_date', '2999-01-01'], ['birth_date', 'rubbish'], ['address', 'x'.repeat(300)]]) no('form refuses bad ' + k, await rpc(null, 'send_form', { form: code, details: { ...form, [k]: v } }))
no('form refuses bad photo', await rpc(null, 'send_form', { form: code, details: form, photo: 'http://x' }))
is('extra answers dropped', sql(`select bool_or(details ? 'status' or details ? 'notes') from member_forms`), 'f'); is('not a member yet', sql(`select count(*) from members where surname='Form'`), '0')
const forms = (await call('hqA', 'GET', 'member_forms?order=sent_at')).data, F1 = forms.find(f => f.details.surname === 'Form').id, F2 = forms.find(f => f.details.surname === 'Hq').id
const counts = async (path, want) => { for (const w of Object.keys(ids)) is(w + ' sees ' + path, await len(w, path), want[w] ?? 0) }
await counts('member_forms', { me: 2, hqA: 2 })
no('Tema admin cannot accept', await rpc('tA', 'accept_form', { form: F1 })); no('recorder cannot accept', await rpc('hqR', 'accept_form', { form: F1 })); no('overseer cannot accept', await rpc('go', 'accept_form', { form: F1 })); is('overseer cannot refuse', (await call('go', 'DELETE', 'member_forms?id=eq.' + F1)).data, []); no('overseer cannot renew link', await rpc('go', 'new_form_link', { b: HQ })); no('visitor cannot accept', await rpc(null, 'accept_form', { form: F1 }))
yes('accept as new', await rpc('hqA', 'accept_form', { form: F1 })); is('added', sql(`select status||member_no||address||cardinality(department_ids)||(group_id is not null)||(office_id is null) from members where surname='Form'`), 'active3Tema2truetrue')
no('cannot fill in a Tema member', await rpc('hqA', 'accept_form', { form: F2, existing: t.id })); yes('fill in existing', await rpc('hqA', 'accept_form', { form: F2, existing: h.id })); is('filled in', sql(`select phone||member_no||(department_ids = array['${hd2}'::uuid]) from members where id='${h.id}'`), '02000000001true')
yes('new link', await rpc('hqA', 'new_form_link', { b: HQ })); is('old link dead', (await rpc(null, 'open_form', { form: code })).data, null); no('no new link elsewhere', await rpc('hqA', 'new_form_link', { b: T }))
yes('branch closes its form', await call('hqA', 'PATCH', 'branches?id=eq.' + HQ, { form_open: false })); is('closed', (await rpc(null, 'open_form', { form: sql(`select form_code from branches where id='${HQ}'`) })).data, null)
no('branch cannot rename itself', await call('hqA', 'PATCH', 'branches?id=eq.' + HQ, { name: 'Mine' })); is('branch cannot change another', (await call('hqA', 'PATCH', 'branches?id=eq.' + T, { phone: '1' })).data, [])

// Who sees what
const both = x => ({ me: 2 * x, go: 2 * x, hqA: x, tA: x }), all4 = x => ({ ...both(x), hqR: x, tR: x })
await counts('branches', all4(1)); await counts('departments', all4(17)); await counts('members', { me: 4, go: 4, hqA: 3, tA: 1 }); await counts('member_photos', { me: 1, go: 1, hqA: 1 }); await counts('services', all4(1)); await counts('attendance', all4(1))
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
no('Tema cannot cancel HQ', await rpc('tA', 'cancel_entry', { book: 'giving', entry: g.data[0].id, reason: 'wrong' })); no('overseer cannot cancel', await rpc('go', 'cancel_entry', { book: 'giving', entry: g.data[0].id, reason: 'wrong' })); no('unknown book', await rpc('me', 'cancel_entry', { book: 'profiles', entry: ids.go, reason: 'wrong' })); yes('cancel', await rpc('hqA', 'cancel_entry', { book: 'giving', entry: g.data[0].id, reason: 'wrong' })); no('cancel twice', await rpc('hqA', 'cancel_entry', { book: 'giving', entry: g.data[0].id, reason: 'wrong' }))
const logs = await len('go', 'activity_log'), hl = await len('hqA', 'activity_log'), tl = await len('tA', 'activity_log'); is('log split by branch', [logs > hl && hl > tl && tl > 0, await len('hqR', 'activity_log')], [true, 0])
no('own profile not writable', await call('hqR', 'PATCH', 'profiles?id=eq.' + ids.hqR, { role: 'admin' })); is('church admin cannot delete members', (await call('hqA', 'DELETE', 'members?id=eq.' + h.id)).data, []); no('member with money stays', await call('me', 'DELETE', 'members?id=eq.' + h.id))
// The Administrator's choices
const choose = (who, role, c) => rpc(who, 'set_access', { choices: { [role]: c } }), levels = async w => (await rpc(w, 'my_access')).data.access, AREAS = ['attendance', 'offerings', 'members', 'forms', 'giving', 'welfare', 'expenses', 'cancel', 'reports', 'posts', 'settings', 'accounts', 'activity']
for (const w of ['go', 'hqA', 'hqR', 'new', null]) no((w || 'visitor') + ' cannot change the choices', await choose(w, 'church_admin', { accounts: 2 }))
for (const w of ['go', 'hqA', 'hqR']) { no(w + ' cannot write the table', await call(w, 'PATCH', 'role_access?role=eq.church_admin', { level: 2 })); is(w + ' cannot read the table', await len(w, 'role_access'), 0) } no('not even me by hand', await call('me', 'PATCH', 'role_access?role=eq.church_admin', { level: 2 })); is('I read it', await len('me', 'role_access'), 39)
for (const [r, c] of [['admin', { members: 0 }], ['church_admin', { nothing: 1 }], ['church_admin', { members: 3 }], ['church_admin', { forms: 1 }], ['church_admin', { reports: 2 }], ['church_admin', { posts: 0 }], ['attendance', { accounts: 1 }]]) no('bad choice ' + r + JSON.stringify(c), await choose('me', r, c))
// Everything off, then one area at a time for the General Overseer (every branch), the Church Administrator and the recorder (own branch).
const off = Object.fromEntries(AREAS.map(a => [a, a === 'posts' ? 1 : 0])); for (const r of ['overseer', 'church_admin', 'attendance']) yes('all off ' + r, await choose('me', r, off))
sql(`insert into services (branch_id, kind, title) values ('${HQ}','special','x'),('${T}','special','x')`); const sv = b => sql(`select id from services where kind='special' and branch_id='${b}'`), sH = sv(HQ), sT = sv(T); sql(`insert into giving (branch_id, kind, amount, service_id) values ('${HQ}','offering',7,'${sH}'),('${T}','offering',7,'${sT}')`)
sql(`insert into member_forms (branch_id, details) values ('${HQ}','{"surname":"Q","first_name":"Q","sex":"male","phone":"0201112223"}'),('${T}','{"surname":"Q","first_name":"Q","sex":"male","phone":"0201112223"}')`)
const TABLES = { attendance: ['services', 'attendance'], members: ['members'], forms: ['member_forms'], giving: ['giving'], welfare: ['welfare'], expenses: ['expenses'], activity: ['activity_log'] }, WHO = [['go', 'overseer'], ['hqA', 'church_admin'], ['hqR', 'attendance']]
const total = (x, b) => +sql(`select count(*) from ${x}${b ? ` where branch_id='${b}'` : ''}`), figures = async w => Object.keys((await rpc(w, 'dashboard')).data || {}).filter(k => k !== 'branches').sort().join()
// Every way of entering something, tried in the branch b. The right level lets exactly its own ones through.
const tries = b => { const sid = b === HQ ? sH : sT, mid = b === HQ ? h.id : t.id; return {
  attendance: w => add(w, 'services', { branch_id: b, kind: 'prayer', title: 'z' + Math.random() }), offerings: w => add(w, 'giving', { branch_id: b, kind: 'offering', amount: 1, service_id: sid }), members: w => add(w, 'members', { branch_id: b, first_name: 'A', surname: 'Z', sex: 'male' }), giving: w => add(w, 'giving', { branch_id: b, kind: 'offering', amount: 1 }),
  welfare: w => add(w, 'welfare', { branch_id: b, kind: 'contribution', member_id: mid, amount: 1 }), expenses: w => add(w, 'expenses', { branch_id: b, category: 'Water', person_name: 'x', amount: 1 }), posts: w => add(w, 'posts', { branch_id: b, title: 'Hello' }), settings: w => add(w, 'departments', { branch_id: b, name: 'd' + Math.random() }), forms: w => rpc(w, 'new_form_link', { b }) } }
const entered = async (w, b) => { const out = []; for (const [k, f] of Object.entries(tries(b))) if ((await f(w)).ok) out.push(k); return out.sort().join() }
for (const [w, role] of WHO) {
  const wide = w === 'go'
  is(w + ' off: reads nothing', await Promise.all([...Object.values(TABLES).flat(), 'member_photos'].map(x => len(w, x))), Array(9).fill(0)); is(w + ' off: no names, services, absentees, grids', (await Promise.all([rpc(w, 'people'), rpc(w, 'service_list'), rpc(w, 'absent_members', { last_sundays: 1 }), rpc(w, 'year_grid', { source: 'tithe', y }), rpc(w, 'year_grid', { source: 'welfare', y })])).map(r => r.data.length), [0, 0, 0, 0, 0])
  no(w + ' off: no report', await rpc(w, 'finance_summary', span)); is(w + ' off: no fund', (await rpc(w, 'welfare_balance')).data, null); is(w + ' off: home', await figures(w), wide ? '' : 'services'); is(w + ' off: enters nothing', await entered(w, HQ), '')
  for (const a of AREAS.filter(a => !['cancel', 'accounts'].includes(a))) { const need = { offerings: { attendance: 1 }, forms: { members: 1 } }[a] || {}
    if (!['forms', 'settings'].includes(a)) { yes(`${w} see ${a}`, await choose('me', role, { ...off, ...need, [a]: 1 }))
      for (const x of TABLES[a] || []) is(`${w} sees ${x}`, await len(w, x), Math.min(1000, total(x, wide ? null : HQ)))
      const others = Object.entries(TABLES).filter(([k]) => k !== a && !need[k] && !(a === 'offerings' && k === 'giving')).flatMap(([, x]) => x); is(`${w} ${a} opens nothing else`, await Promise.all(others.map(x => len(w, x))), others.map(() => 0)); is(`${w} see ${a} enters nothing`, await entered(w, HQ), '')
      if (a === 'offerings') is(w + ' sees only offerings of services', await len(w, 'giving'), +sql(`select count(*) from giving where service_id is not null${wide ? '' : ` and branch_id='${HQ}'`}`)); if (a === 'reports') yes(w + ' opens the report', await rpc(w, 'finance_summary', span)) }
    if (!['reports', 'activity'].includes(a)) { yes(`${w} enter ${a}`, await choose('me', role, { ...off, ...need, [a]: 2 })); is(`${w} enters only ${a}`, await entered(w, HQ), a); is(`${w} ${a} in Tema`, await entered(w, T), wide ? a : '') } }
  // Cancelling needs both the choice and the right to see the record.
  await choose('me', role, { ...off, cancel: 2 }); const e1 = sql(`select id from expenses where branch_id='${HQ}' and cancelled_at is null limit 1`), o1 = sql(`select id from giving where service_id='${sH}' and cancelled_at is null limit 1`), g1 = sql(`select id from giving where service_id is null and branch_id='${HQ}' and cancelled_at is null limit 1`), stop = (book, entry) => rpc(w, 'cancel_entry', { book, entry, reason: 'testing' })
  no(w + ' cannot cancel unseen', await stop('expenses', e1)); await choose('me', role, { ...off, expenses: 2 }); no(w + ' cannot cancel without the choice', await stop('expenses', e1)); await choose('me', role, { ...off, expenses: 1, cancel: 2 }); yes(w + ' cancels', await stop('expenses', e1)); no(w + ' not another book', await stop('giving', o1)); await choose('me', role, { ...off, attendance: 1, offerings: 1, cancel: 2 }); yes(w + ' cancels an offering', await stop('giving', o1)); no(w + ' not a tithe', await stop('giving', g1))
  await choose('me', role, off)
}
is('forms and offerings switch off with their page', [(await choose('me', 'church_admin', { ...off, forms: 2, offerings: 2 })).ok, (await levels('hqA')).forms, (await levels('hqA')).offerings], [true, 0, 0])
// Form and settings do not open each other
await choose('me', 'church_admin', { ...off, members: 1, forms: 2 }); no('form choice: no address', await call('hqA', 'PATCH', 'branches?id=eq.' + HQ, { address: 'q' })); yes('form choice: open form', await call('hqA', 'PATCH', 'branches?id=eq.' + HQ, { form_open: true })); await choose('me', 'church_admin', { ...off, settings: 2 }); yes('settings: address', await call('hqA', 'PATCH', 'branches?id=eq.' + HQ, { address: 'q' })); no('settings: no form', await call('hqA', 'PATCH', 'branches?id=eq.' + HQ, { form_open: false })); no('settings: no rename', await call('hqA', 'PATCH', 'branches?id=eq.' + HQ, { name: 'Mine' }))
// Approving accounts
sql(`update profiles set status='pending', role='attendance', branch_id=null, requested_role='attendance', requested_branch_id='${T}' where id='${ids.new}'`)
await choose('me', 'church_admin', { ...off, accounts: 1 }); is('sees accounts of own branch', [await len('hqA', 'profiles'), await len('tA', 'profiles')], [2, 3]); no('see only: no approving', await set('tA', 'new', 'attendance', T)); await choose('me', 'church_admin', { ...off, accounts: 2 })
is('told who waits', [(await rpc('tA', 'dashboard')).data.pending, (await rpc('hqA', 'dashboard')).data.pending], [1, 0]); no('not a person of another branch', await set('hqA', 'new', 'attendance', HQ)); no('not into another branch', await set('tA', 'new', 'attendance', HQ)); no('not without a branch', await set('tA', 'new', 'attendance', null)); for (const r of ['admin', 'overseer']) no('branch cannot make ' + r, await set('tA', 'new', r, T)); no('not the overseer', await set('tA', 'go', 'attendance', T, 'stopped')); no('not me', await set('tA', 'me', 'attendance', T, 'stopped')); no('not self', await set('tA', 'tA', 'church_admin', T)); yes('branch approves its own', await set('tA', 'new', 'attendance', T))
await choose('me', 'overseer', { ...off, accounts: 2 }); yes('overseer approves', await set('go', 'new', 'church_admin', HQ)); for (const r of ['admin', 'overseer']) no('overseer cannot make ' + r, await set('go', 'new', r, null)); no('overseer cannot stop me', await set('go', 'me', 'attendance', HQ, 'stopped'))
is('I keep everything', [await len('me', 'members') > 0, (await entered('me', T)).split(',').length], [true, 9]); is('choices are in the log', sql(`select count(*) > 20 from activity_log where action='changed what accounts can do' and who='${ids.me}'`), 't')
sql('update role_access set level = usual')

no('overseer cannot stop an account', await set('go', 'hqA', 'church_admin', HQ, 'stopped')); await set('me', 'hqA', 'church_admin', HQ, 'stopped'); is('stopped account sees nothing', [await len('hqA', 'members'), await len('hqA', 'giving'), (await rpc('hqA', 'people')).data.length], [0, 0, 0])
for (const x of ['branches', 'counters', 'departments', 'profiles', 'members', 'member_photos', 'member_forms', 'services', 'attendance', 'giving', 'welfare', 'expenses', 'posts', 'activity_log', 'role_access']) no('no account: blocked from ' + x, await call(null, 'GET', x))
for (const f of ['people', 'dashboard', 'my_access', 'staff_names', 'welfare_balance', 'service_list']) no('no account: blocked from ' + f, await rpc(null, f)); is('no account: branch names', (await rpc(null, 'signup_branches')).data.map(b => Object.keys(b).join()), ['id,name', 'id,name'])
console.log(`${n - bad} of ${n} checks passed`); process.exit(bad ? 1 : 0)
