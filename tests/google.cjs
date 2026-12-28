// A small stand-in for Google Apps Script and Drive, so the tests can run the real script from the app.
const { execFileSync } = require('child_process'), { createHash } = require('crypto'), vm = require('vm')
const signed = b => [...b].map(x => x > 127 ? x - 256 : x) // Google gives bytes from -128 to 127
module.exports = (code, before) => {
  const world = before?.world || { items: [{ id: 'root', kind: 'folder', name: 'My Drive', parent: null }], made: 0, props: {}, timers: 0, n: 0, calls: 0 }; let fail = false
  const list = a => ({ hasNext: () => a.length > 0, next: () => a.shift() }), of = id => world.items.find(x => x.id === id), lock = () => ({ tryLock: () => true, waitLock() {}, releaseLock() {} })
  const add = (kind, name, parent, more) => { const i = { id: `g-${++world.n}_${Math.random().toString(36).slice(2)}`, kind, name, parent, trash: false, ...more }; world.items.push(i); return i }, get = id => { const i = of(id); if (!i) throw new Error('not found'); return item(i) }
  const item = i => ({ getId: () => i.id, setTrashed: t => { i.trash = t }, isTrashed: () => i.trash, setName: n => { i.name = n }, moveTo: f => { i.parent = f.getId() }, getParents: () => list(i.parent ? [item(of(i.parent))] : []), getBlob: () => ({ getBytes: () => signed(i.bytes) }),
    createFile: b => { if (world.full) throw new Error('Drive is full'); world.made++; return item(add('file', b.name, i.id, { bytes: Buffer.from(b.bytes), type: b.type })) }, createFolder: n => item(add('folder', n, i.id)),
    getFoldersByName: n => list(world.items.filter(x => x.kind === 'folder' && x.parent === i.id && x.name === n).map(item)) })
  const box = vm.createContext({ console: { log() {} },
    DriveApp: { getRootFolder: () => get('root'), getFolderById: get, getFileById: get },
    Utilities: { base64Decode: s => signed(Buffer.from(s, 'base64')), base64Encode: b => Buffer.from(b).toString('base64'), newBlob: (bytes, type, name) => ({ bytes, type, name }), DigestAlgorithm: { SHA_256: 1 }, Charset: { UTF_8: 1 }, computeDigest: (a, text) => signed(createHash('sha256').update(text, 'utf8').digest()) },
    ContentService: { MimeType: { JSON: 1 }, createTextOutput: t => ({ setMimeType: () => t }) },
    LockService: { getScriptLock: lock, getUserLock: lock },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => world.props[k] ?? null, setProperty: (k, v) => { world.props[k] = v } }) },
    ScriptApp: { getProjectTriggers: () => Array(world.timers).fill(0), deleteTrigger: () => { world.timers-- }, newTrigger: () => ({ timeBased: () => ({ everyMinutes: () => ({ create: () => { world.timers++ } }) }) }) },
    UrlFetchApp: { fetch: (url, o) => { if (fail && (JSON.parse(o.payload).done?.saved || JSON.parse(o.payload).which)) { fail = false; throw new Error('cut off') }
      const out = execFileSync('curl', ['-s', '-w', '\n%{http_code}', '-X', 'POST', url, '-H', 'content-type: ' + o.contentType, '-H', 'apikey: ' + o.headers.apikey, '--data-binary', '@-'], { input: o.payload, maxBuffer: 1e8 }).toString(), at = out.lastIndexOf('\n')
      return { getResponseCode: () => +out.slice(at + 1), getContentText: () => out.slice(0, at) } } } })
  vm.runInContext(code, box)
  const path = i => { const p = i.parent && i.parent !== 'root' && of(i.parent); return (p ? path(p) + '/' : '') + i.name }, files = trash => world.items.filter(i => i.kind === 'file' && i.trash === trash)
  return { world, run: f => vm.runInContext(f + '()', box), post: body => { world.calls++; box.E = { postData: { contents: body } }; return vm.runInContext('doPost(E)', box) },
    files: () => files(false).map(i => ({ id: i.id, path: path(i), jpeg: i.type === 'image/jpeg' && i.bytes[0] === 0xff && i.bytes[1] === 0xd8 })), bin: () => files(true).length, other: () => add('file', 'Church accounts.pdf', 'root', { bytes: Buffer.from('secret') }), failNext: () => { fail = true } }
}
