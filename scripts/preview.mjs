// Render the production UI against a fixed, artificial host. The source of the
// screenshots never connects to Codex, reads profiles or writes a skill.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, readFile } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { pathToFileURL } from 'node:url'

const write = process.argv.includes('--write')
const demo = process.argv.includes('--demo')
const out = resolve('docs/images')
if (write || demo) await mkdir(out, { recursive: true })
const executablePath = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
].find((p) => p && existsSync(p))
const browser = await chromium.launch({ executablePath })
const mark = JSON.parse(await readFile('package.json', 'utf8')).version
try {
  for (const lang of ['zh', 'en']) {
    const page = await browser.newPage({
      viewport: { width: 1320, height: 880 },
      deviceScaleFactor: 1,
      reducedMotion: 'reduce',
      timezoneId: 'UTC',
    })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.setDefaultTimeout(6500)
    await page.route(/^https?:/, (route) => route.abort())
    await page.addInitScript((language) => {
      const dir = 'D:\\Projects\\Northwind'
      const roots = {
        repo: dir + '\\.agents\\skills\\',
        user: 'D:\\Demo\\.codex\\skills\\',
        system: 'D:\\Demo\\.codex\\skills\\.system\\',
        plugin: 'D:\\Demo\\.codex\\plugins\\cache\\tools\\skills\\',
      }
      const time = '2026-12-19T10:24:00Z'
      const clients = [
        { kind: 'cli', exe: 'D:\\Demo\\CLI\\codex.exe', version: '0.177.4' },
        { kind: 'desktop', exe: 'D:\\Demo\\Desktop\\codex.exe', version: '0.179.0-alpha.5.1' },
      ]
      function entry(name, scope, enabled = true, flags = [], restriction = null) {
        const file = roots[scope] + name + '\\SKILL.md'
        const localControl = scope === 'user' || scope === 'repo'
        return {
          name,
          scope,
          file,
          enabled,
          flags,
          restriction,
          title: name.replaceAll('-', ' '),
          local: true,
          manageable: localControl && !restriction,
          switchable: localControl && enabled !== null,
          digest: 'a'.repeat(64),
          bytes: 2908,
          missing: [],
        }
      }
      const release = entry('release-digest', 'repo')
      const git = entry('api-review', 'user', true, [], 'git')
      const items = [
        git,
        entry('assets-check', 'user', false, ['disabled']),
        entry('build-notes', 'user', true, ['duplicate', 'changed']),
        entry('build-notes', 'repo', true, ['duplicate', 'changed']),
        entry('docs-index', 'plugin'),
        entry('format-check', 'repo', null, ['absent']),
        entry('imagegen', 'system'),
        entry('local-review', 'user', true, ['link']),
        entry('openai-docs', 'system'),
        entry('project-map', 'repo'),
        release,
        entry('release-summary', 'user'),
        entry('repo-guide', 'user', null, ['absent', 'nested']),
        entry('skill-creator', 'system'),
        entry('test-report', 'repo'),
        entry('type-scan', 'user'),
        entry('ui-check', 'user'),
        entry('write-changes', 'repo'),
      ]
      const scan = {
        dir,
        time,
        client: clients[0],
        failure: null,
        items,
        listed: items.filter((i) => i.enabled !== null).length,
        local: items.length,
        enabled: items.filter((i) => i.enabled).length,
        errors: 0,
        groups: 1,
        skipped: 0,
      }
      const records = [release, git, items[4], items[1], items[2], items[9]].map((s, i) => ({
        id: String(i),
        name: s.name,
        file: s.file,
        reason: ['update', 'disable', 'backup', 'enable', 'backup', 'uninstall'][i],
        stateOnly: i === 1,
        enabled: i !== 3,
        count: i === 1 ? 0 : i + 3,
        bytes: i === 1 ? 0 : 10190 + i * 10833,
        time: new Date(Date.parse(time) - 1500000 - i * 3300000).toISOString(),
      }))
      records[2] = { ...records[2], name: 'test-report', file: items[14].file }
      const source = 'D:\\Downloads\\release-digest.zip'
      const data = {
        init: { dir, preferred: clients[0].exe, lang: language, state: { snapshots: [], invalid: 0 } },
        clients,
        scan: { result: scan, remembered: true },
        origin: { source },
        import: {
          id: 'package',
          source,
          single: false,
          choices: [{ entry: '', name: release.name, title: release.title, count: 4, bytes: 30546 }],
        },
        preview: {
          id: 'example',
          items: [
            {
              name: release.name,
              file: release.file,
              count: 4,
              bytes: 30546,
              enabled: true,
              desired: null,
              added: ['references/links.md'],
              changed: ['SKILL.md', 'references/outline.md'],
              removed: ['notes.local.md'],
              localEdits: true,
              saveFirst: true,
            },
          ],
        },
        backups: { items: records, invalid: 0, folder: 'D:\\Demo\\Backups' },
        discard: true,
      }
      let listener
      const webview = {
        addEventListener(_event, cb) {
          listener = cb
        },
        postMessage({ id, action }) {
          if (!(action in data)) throw Error('Unexpected host request ' + action)
          queueMicrotask(() => listener({ data: { id, value: data[action] } }))
        },
      }
      if (!window.chrome) window.chrome = {}
      Object.defineProperty(window.chrome, 'webview', { value: webview })
    }, lang)
    await page.goto(pathToFileURL(resolve('app/index.html')).href)
    const loc = (s) => page.locator(s).first()
    await loc('.hero').waitFor()
    await page.locator('.loading').waitFor({ state: 'hidden' })
    await page.evaluate(() => document.fonts.ready)
    assert.equal(await loc('.about small').textContent(), 'v' + mark)
    if (demo) {
      const { recordDemo } = await import('./demo.mjs')
      await recordDemo(page, lang, join(out, 'demo-' + lang + '.gif'))
      assert.deepEqual(errors, [])
      await page.close()
      continue
    }
    const snap = async (name) => {
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))))
      const text = await page.locator('body').innerText()
      assert(
        !/\\Users\\|AppData|\.codex-attachments|LumeHarbor-test-|\bundefined\b/i.test(text),
        'unexpected path or label',
      )
      assert(
        await page.evaluate(() =>
          [...document.querySelectorAll('body,.scroll,.dialogbody,.library,.vault')].every(
            (e) => e.scrollWidth <= e.clientWidth + 1,
          ),
        ),
      )
      const path = join(out, name + '-' + lang + '.png')
      if (write) await page.screenshot({ path, animations: 'disabled' })
      const png = await readFile(path)
      assert(
        png.readUInt32BE(0) === 0x89504e47 &&
          png.readUInt32BE(16) === 1320 &&
          png.readUInt32BE(20) === 880,
      )
    }
    await snap('overview')
    await loc('[data-page=skills]').click()
    assert.equal(await page.locator('.row').count(), 18)
    await snap('library')
    await page.locator('.row').filter({ hasText: 'api-review' }).click()
    assert.match(await loc('[data-id=restriction]').innerText(), /Git/)
    assert.equal(await page.locator('[data-op=uninstall]').count(), 0)
    await page.keyboard.press('Escape')
    await page.locator('.row').filter({ hasText: 'release-digest' }).click()
    await loc('[data-op=update]').click()
    await loc('[data-id=read]').click()
    await loc('[data-id=local-edits]').waitFor()
    assert(await loc('[data-id=apply]').isDisabled())
    assert.match(await loc('.changes').innerText(), /notes\.local\.md/)
    await snap('update')
    await loc('[data-id=cancel]').click()
    await loc('[data-page=vault]').click()
    await loc('.vault-row').waitFor()
    assert.equal(await page.locator('.vault-row').count(), 6)
    await snap('backups')
    await page.setViewportSize({ width: 800, height: 580 })
    await loc('[data-page=skills]').click()
    await loc('[data-id=batch]').click()
    assert(
      await page.evaluate(() =>
        [...document.querySelectorAll('body,.scroll,.batchbar,.library')].every(
          (e) => e.scrollWidth <= e.clientWidth + 1,
        ),
      ),
    )
    assert.deepEqual(errors, [])
    await page.close()
    console.log(lang + ' UI check passed · ' + (write ? 'wrote' : 'validated') + ' 4 public demo images')
  }
} finally {
  await browser.close()
}
