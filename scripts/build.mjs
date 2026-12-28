// Builds the website into dist/. For every public repo it pulls the latest version
// from GitHub, prepares the demo if the repo has one, and turns its .md files into pages.
// Any failure stops the build, so a broken version never replaces the one online.
import { execFile } from 'node:child_process'
import { access, cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { promisify } from 'node:util'
import { buildDocs } from './docs.mjs'

const run = promisify(execFile)
const root = resolve(import.meta.dirname, '..')
const work = join(tmpdir(), 'demo-site-work') // short path: Git on Windows rejects long ones
const dist = join(root, 'dist')
const exists = (p) => access(p).then(() => true, () => false)
const windows = process.platform === 'win32'
const npm = (args, cwd) => run(windows ? 'npm.cmd' : 'npm', args, { cwd, shell: windows, maxBuffer: 1e8 })

// Repo housekeeping that visitors should not be served.
const skip = new Set(['.git', '.github', '.gitignore', 'README.md', 'package.json', 'vercel.json'])

const { owner, projects } = JSON.parse(await readFile(join(root, 'site/projects.json'), 'utf8'))

// Public repos that are not in projects.json yet are added to the end of the list.
async function addNewRepos() {
  const token = process.env.GITHUB_TOKEN
  const res = await fetch(`https://api.github.com/users/${owner}/repos?per_page=100`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  })
  if (!res.ok) {
    console.warn(`Could not check GitHub for new repos (${res.status}); using projects.json as it is.`)
    return
  }
  const listed = new Set(projects.map((p) => p.repo.toLowerCase()))
  const self = (process.env.GITHUB_REPOSITORY?.split('/')[1] ?? 'demos').toLowerCase()
  for (const r of await res.json()) {
    const key = r.name.toLowerCase()
    if (r.fork || r.private || key === self || listed.has(key)) continue
    projects.push({ id: key.replace(/[^a-z0-9]+/g, '-'), name: r.name, about: r.description ?? '', repo: r.name })
    console.log(`${r.name}: new repo, added`)
  }
}

async function build(p) {
  const started = Date.now()
  const src = join(work, p.repo)
  if (await exists(join(src, '.git'))) await rm(join(src, 'demo-out'), { recursive: true, force: true })
  else await run('git', ['clone', '-q', '--depth', '1', `https://github.com/${owner}/${p.repo}.git`, src])

  const empty = !(await run('git', ['ls-remote', 'origin', 'HEAD'], { cwd: src })).stdout.trim()
  if (!empty) {
    await run('git', ['fetch', '-q', '--depth', '1', 'origin', 'HEAD'], { cwd: src })
    await run('git', ['reset', '-q', '--hard', 'FETCH_HEAD'], { cwd: src })
  }
  const files = empty ? [] : (await run('git', ['ls-files', '-z'], { cwd: src })).stdout.split('\0').filter(Boolean)

  if (p.demo) {
    const out = join(dist, p.id)
    const pkg = files.includes('package.json') ? JSON.parse(await readFile(join(src, 'package.json'), 'utf8')) : {}
    if (pkg.scripts?.build) {
      await npm(['ci', '--no-audit', '--no-fund', '--prefer-offline'], src)
      await npm(['exec', '--', 'vite', 'build', '--base', './', '--outDir', 'demo-out', '--emptyOutDir'], src)
      await cp(join(src, 'demo-out'), out, { recursive: true })
    } else {
      await cp(src, out, { recursive: true, filter: (f) => !skip.has(basename(f)) })
    }
    if (!(await exists(join(out, 'index.html')))) throw new Error('no index.html was produced')
  }

  const md = files.filter((f) => /\.(md|markdown)$/i.test(f) && !f.includes('node_modules/'))
  if (md.length) p.docs = await buildDocs({ ...p, owner, src, out: join(dist, 'docs', p.id), files: md })
  console.log(`${p.repo}: ${p.demo ? 'demo, ' : ''}${md.length} .md files, ${((Date.now() - started) / 1000).toFixed(1)}s`)
}

await addNewRepos()
const ids = new Set(['docs'])
for (const p of projects) {
  if (!/^[a-z0-9-]+$/.test(p.id) || ids.has(p.id)) throw new Error(`Bad or repeated project id: "${p.id}"`)
  ids.add(p.id)
}

await rm(dist, { recursive: true, force: true })
await mkdir(work, { recursive: true })
await cp(join(root, 'site'), dist, { recursive: true, filter: (f) => basename(f) !== 'projects.json' })

const results = await Promise.allSettled(projects.map((p) =>
  build(p).catch((e) => { throw new Error(`${p.repo}: ${e.stderr || e.message}`) })))
const failed = results.filter((r) => r.status === 'rejected')
for (const f of failed) console.error(f.reason.message)
if (failed.length) process.exit(1)

// The list is written into the page, so it shows without a second request.
const page = await readFile(join(root, 'site/index.html'), 'utf8')
const data = JSON.stringify({ owner, projects }).replaceAll('<', '\\u003c')
await writeFile(join(dist, 'index.html'), page.replace('"__PROJECTS__"', () => data))
