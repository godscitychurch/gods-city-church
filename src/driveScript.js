// The script the Administrator pastes into Google. It runs in the church's own Google account, saves the photos there and gives them back to the app.
export const driveScript = ({ url, key, code }) => `// God's City Ministry International: keeps members' photos in this Google Drive.
// Keep this script private. The app shows how to set it up, on the page "Photos in Google Drive".
const APP = ${JSON.stringify(url)}
const KEY = ${JSON.stringify(key)}
const CODE = ${JSON.stringify(code)}
const FOLDER = "God's City members' photos"

// Run this once. After that, tidy runs by itself every 10 minutes.
function start() {
  topFolder()
  ScriptApp.getProjectTriggers().forEach(t => ScriptApp.deleteTrigger(t))
  ScriptApp.newTrigger('tidy').timeBased().everyMinutes(10).create()
  tidy()
  console.log('Done. Next, press Deploy and make the web app.')
}

// The app calls this to save or open one photo. Without a good pass it does nothing.
function doPost(e) {
  let answer
  try {
    const asked = JSON.parse(e.postData.contents), pass = read(asked.pass)
    if (pass.what === 'try') answer = { ok: true }
    else if (pass.what === 'see') answer = { photo: 'data:image/jpeg;base64,' + Utilities.base64Encode(ours(pass.which).getBlob().getBytes()) }
    else if (pass.what === 'add') answer = add(pass.which, asked.photo)
    else throw new Error('Not known')
  } catch (err) { answer = { error: String(err.message || err) } }
  return ContentService.createTextOutput(JSON.stringify(answer)).setMimeType(ContentService.MimeType.JSON)
}

// A pass comes from the church app's database: what, which photo, until when, and a seal made with the secret code.
function read(pass) {
  const p = String(pass).split('.'), body = p.slice(0, 3).join('.')
  if (p.length !== 4 || p[3] !== hash(CODE + hash(CODE + body))) throw new Error('This pass is not good')
  if (Number(p[2]) < Date.now() / 1000) throw new Error('This pass is too old. Try again.')
  return { what: p[0], which: p[1] }
}
function hash(text) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8).map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('')
}

function add(which, photo) {
  const head = 'data:image/jpeg;base64,'
  if (typeof photo !== 'string' || photo.indexOf(head) !== 0 || photo.length > 700000) throw new Error('That photo cannot be used. Try another one.')
  const file = make(topFolder(), 'New photo.jpg', photo.slice(head.length))
  let place
  try { place = ask('drive_saved', { which: which, file: file.getId() }) } catch (err) { file.setTrashed(true); throw err }
  // The photo is safe now. If this part fails, tidy puts it right later.
  try { put(file, place) } catch (err) { console.log(err) }
  return { ok: true }
}

// Moves photos out of Supabase, keeps names and folders right, and puts unwanted photos in the bin.
function tidy() {
  const lock = LockService.getScriptLock()
  if (!lock.tryLock(1000)) return
  try {
    const began = Date.now(), top = topFolder()
    let jobs = ask('drive_jobs', { done: {} })
    while (jobs.save.length + jobs.move.length + jobs.bin.length) {
      const done = { saved: [], moved: [], binned: [] }
      let trouble = null
      for (const j of jobs.save) {
        try {
          const file = make(inside(top, j.place.folder), j.place.name, j.photo)
          done.saved.push({ which: j.which, mark: j.mark, file: file.getId(), place: j.place })
        } catch (err) { trouble = err; break }
      }
      // A file that someone deleted by hand cannot be moved, so go on to the next one.
      jobs.move.forEach(j => { try { put(ours(j.file), j.place) } catch (err) { console.log(err) } done.moved.push({ file: j.file, place: j.place }) })
      jobs.bin.forEach(id => { try { ours(id).setTrashed(true) } catch (err) { console.log(err) } done.binned.push(id) })
      jobs = ask('drive_jobs', { done: done })
      if (trouble) throw trouble
      if (Date.now() - began > 240000) break // Google allows 6 minutes. The rest is done next time.
    }
  } finally { lock.releaseLock() }
}

function ask(what, more) {
  const r = UrlFetchApp.fetch(APP + '/rest/v1/rpc/' + what, { method: 'post', contentType: 'application/json', headers: { apikey: KEY }, payload: JSON.stringify(Object.assign({ secret: CODE }, more)), muteHttpExceptions: true })
  const text = r.getContentText()
  if (r.getResponseCode() !== 200) { let m = text.slice(0, 300); try { m = JSON.parse(text).message || m } catch (err) { /* not JSON */ } throw new Error(m) }
  return JSON.parse(text)
}

const make = (folder, name, photo) => folder.createFile(Utilities.newBlob(Utilities.base64Decode(photo), 'image/jpeg', name))
function put(file, place) {
  file.setName(place.name)
  file.moveTo(inside(topFolder(), place.folder))
}

// Only photos inside the church's photo folder can be opened, moved or binned. Nothing else in this Drive.
function ours(id) {
  const file = DriveApp.getFileById(id), top = topFolder().getId(), up = file.getParents(), folder = up.hasNext() ? up.next() : null
  if (file.isTrashed() || !folder) throw new Error('This photo is no longer in Google Drive')
  if (folder.getId() !== top) { const above = folder.getParents(); if (!above.hasNext() || above.next().getId() !== top) throw new Error('This photo is no longer in Google Drive') }
  return file
}

// Remembers the folder itself, so it can be renamed or moved.
function topFolder() {
  const memory = PropertiesService.getScriptProperties(), id = memory.getProperty('folder')
  if (id) try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f } catch (err) { /* deleted */ }
  const folder = inside(DriveApp.getRootFolder(), FOLDER)
  memory.setProperty('folder', folder.getId())
  return folder
}
function inside(top, name) {
  const look = () => { const found = top.getFoldersByName(name); while (found.hasNext()) { const f = found.next(); if (!f.isTrashed()) return f } return null }
  const there = look()
  if (there) return there
  const lock = LockService.getUserLock() // two photos at once must not make two folders
  lock.waitLock(20000)
  try { return look() || top.createFolder(name) } finally { lock.releaseLock() }
}
`
