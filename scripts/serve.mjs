// Shows dist/ at http://localhost:4600/demos/, the same shape of address GitHub Pages uses.
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, join, resolve, sep } from 'node:path'

const dist = resolve(import.meta.dirname, '../dist')
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json', '.woff2': 'font/woff2' }
createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  if (!path.startsWith('/demos/')) return res.writeHead(path === '/' || path === '/demos' ? 302 : 404, { Location: '/demos/' }).end()
  let file = resolve(join(dist, path.slice(7)))
  if (file !== dist && !file.startsWith(dist + sep)) return res.writeHead(403).end()
  try {
    if ((await stat(file)).isDirectory()) file = join(file, 'index.html')
    const body = await readFile(file)
    res.writeHead(200, { 'Content-Type': types[extname(file)] || 'application/octet-stream' }).end(body)
  } catch { res.writeHead(404).end('Not found') }
}).listen(4600, '127.0.0.1', () => console.log('http://localhost:4600/demos/'))
