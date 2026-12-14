import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const DIST_DIR = path.join(__dirname, 'dist')
const INDEX_FILE = path.join(DIST_DIR, 'index.html')
const PORT = Number.parseInt(process.env.PORT || '4173', 10) || 4173

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2'
}

/**
 * Resolve a request URL safely inside the built dist directory.
 */
function resolveDistFile(pathname) {
  let decoded
  try {
    decoded = decodeURIComponent(pathname)
  } catch {
    return null
  }

  const relative = decoded.replace(/^\/+/, '')
  const candidate = path.resolve(DIST_DIR, relative)

  if (candidate !== DIST_DIR && !candidate.startsWith(`${DIST_DIR}${path.sep}`)) {
    return null
  }

  return candidate
}

function sendFile(res, filePath, method) {
  const ext = path.extname(filePath).toLowerCase()
  const isAsset = filePath.startsWith(path.join(DIST_DIR, 'assets'))

  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': isAsset ? 'public, max-age=31536000, immutable' : 'no-cache'
  })

  if (method === 'HEAD') {
    res.end()
    return
  }

  fs.createReadStream(filePath).pipe(res)
}

const server = http.createServer((req, res) => {
  const method = req.method || 'GET'
  if (method !== 'GET' && method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify({ error: { code: 'METHOD_NOT_ALLOWED', message: 'Method not allowed.' } }))
    return
  }

  const { pathname } = new URL(req.url || '/', 'http://localhost')

  // Guard against misconfigured API calls hitting the frontend host
  if (pathname === '/api' || pathname.startsWith('/api/')) {
    res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' })
    res.end(
      JSON.stringify({
        error: { code: 'API_MISROUTED', message: 'API request reached the frontend server. Set VITE_API_URL to your backend URL.' }
      })
    )
    return
  }

  const candidate = resolveDistFile(pathname)
  if (candidate && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
    sendFile(res, candidate, method)
    return
  }

  if (fs.existsSync(INDEX_FILE)) {
    sendFile(res, INDEX_FILE, method)
    return
  }

  res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' })
  res.end('dist/index.html not found. Run npm run build first.')
})

server.listen(PORT, () => {
  console.log(`EchoBoard client running on port ${PORT}`)
})
