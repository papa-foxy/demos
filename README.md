# Demos

One website that shows all my public projects, with live demos for the ones that run in a browser.

Open it here: https://papa-foxy.github.io/demos/

## How it works

`npm run build` reads the project list in `site/projects.json`, then for each repo it:

1. downloads the latest version from GitHub
2. builds the demo if the project has one
3. turns the repo's Markdown files into readable pages

New public repos that aren't in the list are added to the end automatically. If any project fails to build, the whole build stops, so a broken version never replaces the one online.

GitHub Actions publishes the site to GitHub Pages on every push to `main` and every night at 2am Malaysia time. You can also start it by hand from the Actions tab.

## Run it

You need Node.js 22 and Git.

```bash
npm ci
npm run build
npm run preview
```

The preview opens at http://localhost:4600/demos/.

## Add a project

Add an entry to `site/projects.json`:

```json
{
  "id": "my-project",
  "name": "My Project",
  "about": "One sentence about it.",
  "repo": "my-project",
  "demo": true
}
```

Set `demo` to `true` only if the project is a static site or builds with Vite. For a project hosted somewhere else, use `url` instead.
