export const CHURCH = 'God’s City Ministry International'
// The kinds of account come from the database, because the Administrator can create more. "kinds" is a list of { id, name, every_branch, built_in }.
const ADMIN = { id: 'admin', name: 'Administrator', every_branch: true, built_in: true }
export const kindOf = (kinds, id) => id === 'admin' ? ADMIN : kinds.find(k => k.id === id)
export const kindNames = kinds => Object.fromEntries(kinds.map(k => [k.id, k.name]))
export const leads = me => !!me.every_branch
// What the Administrator can choose for each kind of account. The levels an area can have are the keys of its options.
const SEE = { 0: 'No access', 1: 'See only', 2: 'See and enter' }, YES = { 0: 'No', 2: 'Yes' }, LOOK = { 0: 'No access', 1: 'See' }
export const AREAS = {
  attendance: ['Attendance', 'Start services, tap names and enter visitors.', SEE],
  offerings: ['Offering after a service', 'The offering box on each service. It needs Attendance.', SEE],
  members: ['Members', 'Profiles, phone numbers and photos.', SEE],
  forms: ['Members’ forms', 'Share the form link, and add the people who filled it. It needs Members.', YES],
  giving: ['Tithes and giving', 'Payments, receipts and tithes by month.', SEE],
  welfare: ['Welfare', 'Contributions, support given and the fund.', SEE],
  expenses: ['Expenses', 'What the church has spent.', SEE],
  cancel: ['Cancel a money record', 'Only records this account can see. The reason is kept.', YES],
  reports: ['Financial report', 'All money received, spent and left, with the welfare fund.', LOOK],
  posts: ['Church news', 'Announcements, newsletters and blogs. Choose who can write, change and remove them, also on the page for members, and check the comments.', { 1: 'Read only', 2: 'Read and post' }],
  settings: ['Branch settings', 'The address and phone on receipts, and the lists of groups, departments and offices.', YES],
  accounts: ['Accounts', 'Approve, change or stop Church Administrators and attendance recorders. Only you deal with the other kinds.', { 0: 'No access', 1: 'See only', 2: 'See and approve' }],
  activity: ['Activity log', 'Who recorded or changed what, with names and amounts.', LOOK],
}
// The pages that get a place in the bar at the bottom of a phone, first to last. An account gets the first four it can open.
export const DOCK = ['home', 'attendance', 'members', 'giving', 'posts', 'me']
export const mayDo = (me, area, level = 1) => me.role === 'admin' || (me.access?.[area] ?? 0) >= level

// The three lists each branch keeps, and the field of a member that holds the choice.
export const LISTS = {
  group: { title: 'Generational groups', one: 'Generational groups', field: 'group_ids', many: true, add: 'Add a group', about: 'Where a member belongs by age, such as the youth or the men. A member can be in more than one.' },
  department: { title: 'Workers’ departments', one: 'Departments', field: 'department_ids', many: true, add: 'Add a department', about: 'Where a member works in the church, such as the choir or ushering. A member can be in more than one.' },
  office: { title: 'Offices', one: 'Office', field: 'office_id', add: 'Add an office', about: 'The title a member holds. It does not give them an account in this app.' },
}

// What a member has in one of those lists, as words.
export const inList = (m, list, all) => [].concat(m[list.field] || []).map(id => all.find(d => d.id === id)?.name).filter(Boolean).sort().join(', ')

export const POSTS = { announcement: { one: 'Announcement', many: 'Announcements' }, newsletter: { one: 'Newsletter', many: 'Newsletters' }, blog: { one: 'Blog', many: 'Blogs' } }
export const SERVICES = { sunday: 'Sunday service', midweek: 'Midweek service', prayer: 'Prayer meeting', special: 'Special programme' }
export const GIVING = { tithe: 'Tithe', offering: 'Offering', thanksgiving: 'Thanksgiving', seed: 'Seed', building: 'Building fund', donation: 'Donation', other: 'Other income' }
export const WELFARE = { contribution: 'Contribution', support: 'Support given' }
export const SUPPORT = { bereavement: 'Bereavement', sickness: 'Sickness', wedding: 'Wedding', naming: 'Naming ceremony', hardship: 'Hardship', other: 'Other' }
export const METHODS = { cash: 'Cash', momo: 'Mobile money', bank: 'Bank', cheque: 'Cheque' }
export const STATUSES = { active: 'Active', visitor: 'Visitor', moved: 'Moved away', deceased: 'Deceased' }
export const EXPENSES = ['Electricity', 'Water', 'Rent', 'Salaries and allowances', 'Transport', 'Instruments and sound', 'Repairs', 'Evangelism', 'Charity', 'Printing', 'Programmes', 'Other']
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const PREFIX = { giving: 'G', welfare: 'W', expenses: 'E' }

const pad = n => String(n).padStart(2, '0')
export const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const today = () => iso(new Date())
export const monthStart = () => today().slice(0, 8) + '01'
const parts = s => s.slice(0, 10).split('-').map(Number)
export const day = s => { if (!s) return ''; const [y, m, d] = parts(s); return `${d} ${MONTHS[m - 1]} ${y}` }
export const shortDay = s => { const [, m, d] = parts(s); return `${d} ${MONTHS[m - 1]}` }
export const month = s => { if (!s) return ''; const [y, m] = parts(s); return `${MONTHS[m - 1]} ${y}` }
export const money = n => (n < 0 ? '−' : '') + 'GH₵ ' + Math.abs(Number(n || 0)).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

// Numbers start with the code of the branch they belong to, such as HQ-0001 and HQ-G-00001.
const codes = {}
export const knowBranches = list => list.forEach(b => { codes[b.id] = b.code })
export const no = (book, r) => `${codes[r.branch_id] || ''}-${PREFIX[book]}-${String(r.number).padStart(5, '0')}`
export const memberNo = m => `${codes[m.branch_id] || ''}-${String(m.member_no).padStart(4, '0')}`
export const fullName = m => [m.surname, m.first_name, m.other_names].filter(Boolean).join(' ')
