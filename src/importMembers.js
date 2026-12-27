import { iso } from './words.js'

export const TEMPLATE = ['Surname', 'First name', 'Other names', 'Sex', 'Date of birth', 'Phone', 'WhatsApp', 'Address', 'Marital status', 'Occupation', 'Date joined']
const KEYS = ['surname', 'first_name', 'other_names', 'sex', 'birth_date', 'phone', 'whatsapp', 'address', 'marital_status', 'occupation', 'joined_on']

function csv(text) {
  const rows = [[]]; let cell = '', quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) { if (c !== '"') cell += c; else if (text[i + 1] === '"') { cell += '"'; i++ } else quoted = false }
    else if (c === '"') quoted = true
    else if (c === ',') { rows.at(-1).push(cell); cell = '' }
    else if (c === '\n') { rows.at(-1).push(cell); cell = ''; rows.push([]) }
    else if (c !== '\r') cell += c
  }
  rows.at(-1).push(cell)
  return rows
}
// Accepts real Excel dates, 2001-03-25 and 25/03/2001 (day first).
function date(v) {
  if (!v) return null
  if (v instanceof Date) return v.toISOString().slice(0, 10)
  let m = String(v).trim().match(/^(\d{4})-(\d{1,2})-(\d{1,2})/), y, mo, d
  if (m) [, y, mo, d] = m.map(Number)
  else if ((m = String(v).trim().match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/))) [, d, mo, y] = m.map(Number)
  else return undefined
  const t = new Date(y, mo - 1, d)
  return t.getMonth() === mo - 1 && t.getDate() === d && y >= 1900 && t <= new Date() ? iso(t) : undefined
}
// Excel often drops the first 0 of a phone number.
const phone = v => { const s = String(v ?? '').trim(); return /^[2-9]\d{8}$/.test(s) ? '0' + s : s }

export async function readMembers(file, existing = []) {
  let sheet
  if (/\.csv$/i.test(file.name)) sheet = csv((await file.text()).replace(/^\ufeff/, ''))
  else { const { readSheet } = await import('read-excel-file/browser'); sheet = await readSheet(file) }
  const clean = s => String(s ?? '').toLowerCase().replace(/[^a-z]/g, ''), head = (sheet[0] || []).map(clean), at = TEMPLATE.map(t => head.indexOf(clean(t)))
  if (at[0] < 0 || at[1] < 0 || at[3] < 0) throw new Error('The first row must have the headings Surname, First name and Sex.')
  const same = m => `${m.surname} ${m.first_name} ${m.other_names}`.toLowerCase().replace(/\s+/g, ' ').trim() + '|' + (m.phone || '')
  const seen = new Set(existing.map(same)), rows = [], problems = []; let repeated = 0
  sheet.slice(1).forEach((r, i) => {
    if (!r.some(c => String(c ?? '').trim())) return
    const m = Object.fromEntries(KEYS.map((k, j) => [k, at[j] < 0 ? '' : r[at[j]] instanceof Date ? r[at[j]] : String(r[at[j]] ?? '').trim()])), bad = w => problems.push(`Row ${i + 2}: ${w}`)
    if (!m.surname || !m.first_name) return bad('the surname or first name is missing')
    m.sex = { m: 'male', male: 'male', f: 'female', female: 'female' }[String(m.sex).toLowerCase()]
    if (!m.sex) return bad(`sex must be Male or Female for ${m.surname} ${m.first_name}`)
    m.birth_date = date(m.birth_date); m.joined_on = date(m.joined_on)
    if (m.birth_date === undefined || m.joined_on === undefined) return bad(`write dates like 25/03/2001 for ${m.surname} ${m.first_name}`)
    m.marital_status = m.marital_status.toLowerCase()
    if (!['', 'single', 'married', 'widowed', 'divorced'].includes(m.marital_status)) return bad(`marital status must be Single, Married, Widowed or Divorced for ${m.surname} ${m.first_name}`)
    m.phone = phone(m.phone); m.whatsapp = phone(m.whatsapp)
    if (seen.has(same(m))) { repeated++; return }
    seen.add(same(m)); rows.push(m)
  })
  return { rows, problems, repeated }
}
