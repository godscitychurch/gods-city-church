// Every call to the database is in this file. The database itself decides who may do what.
import { createClient } from '@supabase/supabase-js'
import { SUPABASE_KEY, SUPABASE_URL } from './config.js'

const url = import.meta.env.VITE_SUPABASE_URL || SUPABASE_URL, key = import.meta.env.VITE_SUPABASE_KEY || SUPABASE_KEY
export const configured = !!(url && key)
export const demo = null
const db = configured ? createClient(url, key) : null

const ok = async q => {
  const { data, error } = await q
  if (error) throw new Error(friendly(error))
  return data
}
function friendly(e) {
  const m = e.message || ''
  if (/fetch|network/i.test(m)) return 'No connection. Check your internet and try again.'
  if (e.code === '42501' || /row-level security|permission denied/i.test(m)) return 'Your account does not have access to do this.'
  if (e.code === '23505') return 'This has already been recorded.'
  if (e.code === '23503') return 'This cannot be deleted because other records use it.'
  if (e.code === '23514') return 'One of the values is not allowed. Check the form and try again.'
  if (/invalid login/i.test(m)) return 'Wrong email or password.'
  if (/not confirmed/i.test(m)) return 'Open the confirmation email we sent you first, then sign in.'
  return m || 'Something went wrong. Try again.'
}
// Supabase returns at most 1,000 rows at a time, so ask again until there are no more.
const all = async make => {
  const rows = []
  for (let from = 0; ; from += 1000) {
    const page = await ok(make().range(from, from + 999))
    rows.push(...page)
    if (page.length < 1000) return rows
  }
}
// Leaders may look at one branch or all of them. For everyone else the database shows their own branch only.
const within = (q, branch) => branch ? q.eq('branch_id', branch) : q
const rpc = (name, args) => ok(db.rpc(name, args))

// Signing in
export const onSession = cb => {
  const { data } = db.auth.onAuthStateChange((event, session) => cb(session?.user?.id ?? null, event === 'PASSWORD_RECOVERY'))
  return () => data.subscription.unsubscribe()
}
export const signIn = (email, password) => ok(db.auth.signInWithPassword({ email, password }))
export const signUp = ({ email, password, ...rest }) => ok(db.auth.signUp({ email, password, options: { data: rest, emailRedirectTo: location.origin } }))
export const signOut = () => db.auth.signOut({ scope: 'local' })
export const sendReset = email => ok(db.auth.resetPasswordForEmail(email, { redirectTo: location.origin }))
export const setPassword = password => ok(db.auth.updateUser({ password }))
export const myAccess = () => rpc('my_access')
export const updateMyDetails = (new_name, new_phone) => rpc('update_my_details', { new_name, new_phone })

// Branches
export const signupBranches = () => rpc('signup_branches')
export const branches = () => ok(db.from('branches').select('*').order('name'))
export const addBranch = b => ok(db.from('branches').insert(b).select().single())
export const changeBranch = (id, change) => ok(db.from('branches').update(change).eq('id', id))
export const formLink = () => rpc('form_link')
// Photos in Google Drive. The script needs the address and the publishable key, which are in every copy of the app anyway.
export const address = { url, key }
export const driveStatus = () => rpc('drive_status')
export const driveConnect = async (link, pass) => { await drive({ url: link, pass }); await rpc('drive_connect', { address: link }) }
// Talks to the script in the church's Google account. Plain text, because Google does not answer a browser that asks first.
async function drive({ url: link, pass }, photo) {
  let r
  try { r = await (await fetch(link, { method: 'POST', body: JSON.stringify({ pass, photo }), cache: 'no-store', credentials: 'omit' })).json() }
  catch { throw new Error('Google Drive did not answer. Check your internet and try again.') }
  if (r.error) throw new Error(r.error)
  return r
}
export const driveRestart = () => rpc('drive_restart')
export const newFormLink = () => rpc('new_form_link')
// Groups, departments and offices together. "kind" tells them apart.
export const departments = branch => { const q = db.from('departments').select('id,kind,name,active,branch_id').order('name'); return ok(branch ? q.eq('branch_id', branch) : q) }
export const addDepartment = (branch_id, kind, name) => ok(db.from('departments').insert({ branch_id, kind, name }))
export const changeDepartment = (id, change) => ok(db.from('departments').update(change).eq('id', id))

// The members' form, used by people without an account
export const openForm = form => rpc('open_form', { form })
// Gives back a pass for the photo, which then goes straight to Google Drive.
export const sendForm = (form, details) => rpc('send_form', { form, details })
export const sendFormPhoto = (to, photo) => drive(to, photo)
export const forms = branch => all(() => within(db.from('member_forms').select('id,branch_id,details,sent_at'), branch).order('sent_at').order('id'))
export const acceptForm = (form, existing) => rpc('accept_form', { form, existing: existing || null })
// Offices that members asked for. Only the Administrator can answer.
export const officesAsked = branch => all(() => within(db.from('members').select('id,branch_id,member_no,surname,first_name,other_names,office_id,office_asked').not('office_asked', 'is', null), branch).order('surname').order('id'))
export const decideOffice = (member, approve) => rpc('decide_office', { member, approve })
export const refuseForm = id => ok(db.from('member_forms').delete().eq('id', id))

// Church news, for people without an account: only posts marked for members.
export const churchNews = () => rpc('church_news')
export const churchPost = async post => /^[0-9a-f-]{36}$/i.test(post) ? rpc('church_post', { post }) : null
export const addComment = (post, my_name, comment) => rpc('add_comment', { post, my_name, comment })
// Comments, for accounts that may write posts. The database gives them only the ones they may check.
export const commentsWaiting = async branch => (await ok(db.from('post_comments').select('id,name,body,created_at,posts(title,branch_id)').eq('shown', false).order('created_at').limit(500))).filter(c => !branch || !c.posts.branch_id || c.posts.branch_id === branch)
export const commentsOf = post => ok(db.from('post_comments').select('id,name,body,created_at').eq('post_id', post).eq('shown', true).order('created_at').limit(1000))
export const showComment = id => ok(db.from('post_comments').update({ shown: true }).eq('id', id))
export const removeComment = id => ok(db.from('post_comments').delete().eq('id', id))
export const commentsChecked = () => rpc('comments_checked')
export const setCommentsChecked = yes => rpc('set_comments_checked', { yes })

export const dashboard = b => rpc('dashboard', { b })
export const posts = branch => ok((branch ? db.from('posts').select('*').or(`branch_id.eq.${branch},branch_id.is.null`) : db.from('posts').select('*')).order('created_at', { ascending: false }).limit(60))
export const addPost = p => ok(db.from('posts').insert(p))
export const changePost = async (id, p) => { if (!(await ok(db.from('posts').update(p).eq('id', id).select('id'))).length) throw new Error('Your account does not have access to do this.') }
export const deletePost = id => ok(db.from('posts').delete().eq('id', id))

// Members
export const members = branch => all(() => within(db.from('members').select('*'), branch).order('surname').order('first_name').order('id'))
export const saveMember = (id, m) => ok(id ? db.from('members').update(m).eq('id', id).select().single() : db.from('members').insert(m).select().single())
export const addMembers = rows => ok(db.from('members').insert(rows))
export const deleteMember = async id => {
  const gone = await ok(db.from('members').delete().eq('id', id).select('id'))
  if (!gone.length) throw new Error('Only the administrator can delete a member.')
}
// Photos live only in Google Drive. Ones already opened are remembered until the app is closed, and never saved on the device.
const seen = {}
const fromDrive = async to => !to ? null : to.data || (seen[to.pass.split('.')[1]] ??= (await drive(to)).photo)
export const photo = async member => fromDrive(await rpc('see_photo', { member }))
export const formPhoto = async form => fromDrive(await rpc('see_photo', { form }))
export const savePhoto = async (member, data) => drive(await rpc('add_photo', { member }), data)
export const people = b => all(() => db.rpc('people', { b }))
export const staffNames = () => rpc('staff_names')

// Attendance
export const services = b => rpc('service_list', { b, how_many: 200 })
export const addService = s => ok(db.from('services').insert(s).select().single())
export const changeService = (id, s) => ok(db.from('services').update(s).eq('id', id))
export const deleteService = async id => {
  const gone = await ok(db.from('services').delete().eq('id', id).select('id'))
  if (!gone.length) throw new Error('Members are already marked in this service, so only the administrator can delete it.')
}
export const marks = async service_id => (await all(() => db.from('attendance').select('member_id').eq('service_id', service_id).order('member_id'))).map(r => r.member_id)
export const mark = async (branch_id, service_id, member_id, present) => {
  if (!present) return ok(db.from('attendance').delete().match({ service_id, member_id }))
  const { error } = await db.from('attendance').insert({ branch_id, service_id, member_id })
  if (error && error.code !== '23505') throw new Error(friendly(error)) // 23505: another usher marked them first
}
export const absent = (b, last_sundays) => rpc('absent_members', { b, last_sundays })
export const memberServices = id => ok(db.from('attendance').select('services(service_date,kind,title)').eq('member_id', id).order('marked_at', { ascending: false }).limit(20)).then(r => r.map(x => x.services))

// Money: book is 'giving', 'welfare' or 'expenses'
export const entries = (book, branch, from, to) => all(() => within(db.from(book).select('*'), branch).gte('paid_on', from).lte('paid_on', to).order('paid_on', { ascending: false }).order('number', { ascending: false }))
export const addEntry = (book, e) => ok(db.from(book).insert(e).select().single())
// Offerings taken in services. One service, or every service of a branch.
export const offerings = (branch, service) => all(() => { const q = within(db.from('giving').select('*').not('service_id', 'is', null), branch); return (service ? q.eq('service_id', service) : q).order('number').order('id') })
export const cancelEntry = (book, entry, reason) => rpc('cancel_entry', { book, entry, reason })
export const memberEntries = (book, id) => all(() => db.from(book).select('*').eq('member_id', id).order('paid_on', { ascending: false }).order('number', { ascending: false }))
export const yearGrid = (source, y, b) => all(() => db.rpc('year_grid', { source, y, b }))
export const welfareBalance = b => rpc('welfare_balance', { b })
export const financeSummary = (from_date, to_date, b) => rpc('finance_summary', { from_date, to_date, b })

// Accounts
export const accounts = () => ok(db.from('profiles').select('*').order('created_at', { ascending: false }))
export const setAccount = (account, a) => rpc('set_account', { account, new_status: a.status, new_role: a.role, new_branch: a.branch_id || null })
// What each kind of account can do. Rows of { role, area, level, usual }.
export const kinds = () => rpc('kinds')
export const addKind = k => rpc('add_kind', { new_name: k.name, works_everywhere: k.every_branch, copy_from: k.from || null })
export const renameKind = (kind, new_name) => rpc('rename_kind', { kind, new_name })
export const removeKind = kind => rpc('remove_kind', { kind })
export const access = () => ok(db.from('role_access').select('role,area,level,usual'))
export const saveAccess = choices => rpc('set_access', { choices })
export const activity = branch => ok(within(db.from('activity_log').select('*'), branch).order('id', { ascending: false }).limit(300))
