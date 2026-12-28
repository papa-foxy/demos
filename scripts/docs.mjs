// Turns every .md file in a repo into a readable page under dist/docs/<id>/.
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, posix } from 'node:path'
import { Marked } from 'marked'

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const url = (path) => path.split('/').map(encodeURIComponent).join('/')
const htmlName = (file) => file.replace(/\.(md|markdown)$/i, '') + '.html'
const external = (href) => /^[a-z][a-z0-9+.-]*:|^\/\//i.test(href)

export async function buildDocs({ id, name, repo, owner, src, out, files }) {
  // Root files first with the README on top, then folders.
  const rank = (f) => (/^readme\./i.test(f) ? 0 : f.includes('/') ? 2 : 1)
  files = [...files].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
  const known = new Set(files)
  let first // the first file with something in it

  for (const file of files) {
    const up = '../'.repeat(file.split('/').length - 1)
    const used = new Map()
    const resolvePath = (href) => {
      const [path, hash = ''] = href.split('#')
      let clean = path
      try { clean = decodeURIComponent(path) } catch {}
      const full = clean.startsWith('/') ? clean.slice(1) : posix.normalize(posix.join(posix.dirname(file), clean))
      return { full, hash: hash && '#' + hash }
    }
    const md = new Marked({
      gfm: true,
      renderer: {
        heading({ tokens, depth }) {
          const text = this.parser.parseInline(tokens)
          let slug = text.replace(/<[^>]+>|&\w+;/g, '').toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').trim().replace(/\s/g, '-')
          const n = used.get(slug) ?? 0
          used.set(slug, n + 1)
          if (n) slug += `-${n}`
          return `<h${depth} id="${esc(slug)}">${text}</h${depth}>\n`
        },
        link({ href, tokens }) {
          const text = this.parser.parseInline(tokens)
          if (href.startsWith('#')) return `<a href="${esc(href)}">${text}</a>`
          if (!external(href)) {
            const { full, hash } = resolvePath(href)
            if (known.has(full)) return `<a href="${up}${url(htmlName(full))}${esc(hash)}">${text}</a>`
            href = `https://github.com/${owner}/${repo}/blob/HEAD/${url(full)}${hash}`
          }
          return `<a href="${esc(href)}" target="_blank" rel="noopener">${text}</a>`
        },
        image({ href, text }) {
          const from = external(href) ? href : `https://raw.githubusercontent.com/${owner}/${repo}/HEAD/${url(resolvePath(href).full)}`
          return `<img src="${esc(from)}" alt="${esc(text)}" loading="lazy">`
        },
        table(token) {
          const cells = (row, tag) => '<tr>' + row.map((c) => `<${tag}>${this.parser.parseInline(c.tokens)}</${tag}>`).join('') + '</tr>'
          return `<div class="table"><table><thead>${cells(token.header, 'th')}</thead><tbody>${token.rows.map((r) => cells(r, 'td')).join('')}</tbody></table></div>`
        },
      },
    })

    const raw = (await readFile(join(src, file), 'utf8')).replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
    // Some files start with a settings block; show its title and leave the rest out.
    const front = raw.match(/^---\n([\s\S]*?)\n---\n?/)
    const title = front?.[1].match(/^title:\s*["']?(.+?)["']?\s*$/m)?.[1]
    const text = front ? raw.slice(front[0].length) : raw
    let body = md.parse(text)
    if (title && !/^\s*# /.test(text)) body = `<h1>${esc(title)}</h1>\n${body}`
    if (body.trim()) first ??= file
    else body = '<p>This file is empty.</p>'

    const nav = files.map((f) =>
      `<li><a href="${up}${url(htmlName(f))}"${f === file ? ' aria-current="page"' : ''}>${esc(f)}</a></li>`).join('')
    const page = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(file)} in ${esc(name)}</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400..600&display=swap">
<link rel="stylesheet" href="${up}../docs.css">
</head>
<body>
<nav aria-label="Files in ${esc(name)}">
<p><a class="home" href="${up}../../">All projects</a></p>
<details><summary>${esc(name)}: ${files.length} ${files.length === 1 ? 'file' : 'files'}</summary><ul>${nav}</ul></details>
</nav>
<main>
${body}
<p class="source"><a href="https://github.com/${owner}/${repo}/blob/HEAD/${url(file)}" target="_blank" rel="noopener">See ${esc(file)} on GitHub</a></p>
</main>
<script>
  // The file list stays open where there is room for it.
  const list = document.querySelector('details'), wide = matchMedia('(min-width: 800px)')
  const fit = () => { list.open = wide.matches }
  fit(); wide.addEventListener('change', fit)
  if (self !== top) document.querySelector('.home').parentElement.remove()
</script>
</body>
</html>
`
    const target = join(out, htmlName(file))
    await mkdir(dirname(target), { recursive: true })
    await writeFile(target, page)
  }
  return { count: files.length, first: `docs/${id}/${url(htmlName(first ?? files[0]))}` }
}
