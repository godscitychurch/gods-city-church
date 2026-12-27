export const CHURCH = 'God’s City Ministry International'
export const ROLES = { admin: 'Administrator', overseer: 'General Overseer', church_admin: 'Church Administrator', attendance: 'Attendance recorder' }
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
