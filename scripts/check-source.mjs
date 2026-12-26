// Check exactly the files distributed as source. Untracked working files are
// never read or copied into the archive.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, lstatSync, readFileSync } from 'node:fs'
import { posix } from 'node:path'
import { fileURLToPath } from 'node:url'

process.chdir(fileURLToPath(new URL('../', import.meta.url)))
const text = (name) => readFileSync(name, 'utf8')
const files = text('scripts/source-files.txt').trim().split(/\r?\n/)
const names = new Set(files)
assert.equal(new Set(files.map((name) => name.toLowerCase())).size, files.length, 'Duplicate path')
const forbidden =
  /^(?:node_modules|artifacts|bin|obj|\.git|\.env.*|\.codex|\.agents|snapshots|backups|origins|WebView|NEXT\.md)$/i
let links = 0
for (const name of files) {
  const segments = name.split('/')
  let path = ''
  for (const part of segments) {
    assert(
      /^[a-z0-9_.-]+$/i.test(part) && !part.endsWith('.') && !forbidden.test(part),
      'Unsafe source name',
    )
    path = path ? path + '/' + part : part
    assert(!lstatSync(path).isSymbolicLink(), 'Linked path in source list')
  }
  assert(
    lstatSync(name).isFile() && !/\.(?:exe|zip|pfx|pem|key|log)$/i.test(name),
    'Invalid source entry',
  )
  if (name.endsWith('.gif')) {
    const gif = readFileSync(name)
    assert.equal(gif.subarray(0, 6).toString(), 'GIF89a')
    assert(gif.includes('NETSCAPE2.0') && gif.at(-1) === 0x3b, 'Expected a complete looping GIF')
    assert(gif.length < 4 * 1024 * 1024, 'Oversized README demo')
    continue
  }
  if (/\.(?:png|ico)$/.test(name)) continue
  const body = text(name)
  assert(!/[a-z]:[\\/]+Users[\\/]+[^\\/\s]+[\\/]/i.test(body), 'Review personal path in ' + name)
  if (!name.endsWith('.md')) continue
  const refs = body.matchAll(/\[[^\]\n]*\]\(([^)\n]+)\)|(?:href|src)="([^"]+)"/g)
  for (const ref of refs) {
    const href = ref[1] || ref[2]
    if (/^(?:https:\/\/|#)/.test(href)) continue
    const target = posix.join(posix.dirname(name), decodeURIComponent(href.split('#')[0]))
    assert(names.has(target), 'Missing local link in ' + name + ' to ' + target)
    links++
  }
}
if (existsSync('.git')) {
  const tracked = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
    .split('\0')
    .filter(Boolean)
  // Avoid printing a private filename in CI if an unexpected file was tracked.
  const missing = tracked.filter((name) => !names.has(name)).length
  assert.equal(missing, 0, 'Tracked files outside the public allowlist. Review the index before release.')
}
const { version } = JSON.parse(text('package.json'))
assert.match(version, /^\d+\.\d+\.\d+$/)
const lock = JSON.parse(text('package-lock.json'))
assert.equal(lock.version, version)
assert.equal(lock.packages[''].version, version)
for (const name of [
  'app/LumeHarbor.csproj',
  'app/Codex.cs',
  'app/Package.cs',
  'ui/index.tsx',
  'README.md',
  'README.en.md',
  'docs/QUICKSTART.md',
  'CHANGELOG.md',
]) {
  assert(text(name).includes(version), 'Check version in ' + name)
}
console.log(
  'Checked ' + files.length + ' public files and ' + links + ' local documentation links for ' + version,
)
