// Serves dist/ with a small stand-in for Supabase sign-in, and passes data calls to the test database from up.sh.
const http = require('http'), fs = require('fs'), path = require('path'), { execFileSync } = require('child_process'), { createHmac } = require('crypto')
const D = path.join(__dirname, '..', process.argv[2] || 'dist'), PORT = +(process.argv[3] || 5190), b = o => Buffer.from(JSON.stringify(o)).toString('base64url')
const sql = q => execFileSync('psql', ['-h', '/tmp', '-p', '5490', '-U', 'postgres', '-qAt', '-v', 'ON_ERROR_STOP=1', '-c', q]).toString().trim()
const jwt = sub => { const h = b({ alg: 'HS256', typ: 'JWT' }) + '.' + b({ sub, role: 'authenticated', exp: 4e9 }); return h + '.' + createHmac('sha256', 'x'.repeat(40)).update(h).digest('base64url') }
const T = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.apk': 'application/vnd.android.package-archive' }, q = s => "'" + String(s).replaceAll("'", "''") + "'"
http.createServer((rq, rs) => { const c = []; rq.on('data', x => c.push(x)).on('end', () => {
  const body = Buffer.concat(c), u = new URL(rq.url, 'http://x'), p = u.pathname, J = (o, s = 200) => { rs.writeHead(s, { 'content-type': 'application/json' }); rs.end(JSON.stringify(o)) }
  if (p.startsWith('/auth/')) {
    const j = body.length ? JSON.parse(body) : {}, user = id => ({ id, aud: 'authenticated', email: j.email, app_metadata: {}, user_metadata: {}, created_at: '2026-01-01' })
    if (p.endsWith('/signup')) { const id = sql(`insert into auth.users(email, raw_user_meta_data) values(${q(j.email)}, ${q(JSON.stringify(j.data))}) returning id`); return J(user(id)) }
    if (p.endsWith('/token')) { const id = sql(`select id from auth.users where email=${q(j.email)}`); if (!id) return J({ code: 400, msg: 'Invalid login credentials', error_code: 'invalid_credentials' }, 400); return J({ access_token: jwt(id), token_type: 'bearer', expires_in: 9e8, expires_at: 4e9, refresh_token: 'x', user: user(id) }) }
    return J({})
  }
  if (p.startsWith('/rest/v1/')) {
    const h = { ...rq.headers }; if (!/^Bearer ey/.test(h.authorization || '')) delete h.authorization
    const x = http.request({ port: 3990, path: rq.url.replace('/rest/v1', ''), method: rq.method, headers: h }, y => { if (y.statusCode >= 400) console.log(y.statusCode, rq.method, rq.url); rs.writeHead(y.statusCode, y.headers); y.pipe(rs) }); x.on('error', () => J({ message: 'fetch failed' }, 503)); return x.end(body)
  }
  let f = path.join(D, p); if (p === '/' || !fs.existsSync(f)) f = path.join(D, 'index.html')
  rs.writeHead(200, { 'content-type': T[path.extname(f)] || 'text/plain' }); rs.end(fs.readFileSync(f))
}) }).listen(PORT, () => console.log('up ' + PORT))
