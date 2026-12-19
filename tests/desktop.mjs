import { chromium } from 'playwright-core'
import { spawn, execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, rmSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join, dirname } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { createServer } from 'node:net'
const id = randomUUID().replaceAll('-', '')
const root = join(tmpdir(), 'LumeHarbor-test-' + id)
const exe = resolve(process.argv[2] || 'artifacts/win-x64/LumeHarbor.exe')
if (!existsSync(exe)) throw Error('Build desktop app first')
const server = createServer()
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const port = server.address().port
await new Promise((resolve) => server.close(resolve))
mkdirSync(root)
const workspace = join(root, '本地测试 space')
const folder = join(workspace, '.agents', 'skills', 'lh-demo')
mkdirSync(folder, { recursive: true })
const file = join(folder, 'SKILL.md')
writeFileSync(file, '---\nname: lh-demo\ndescription: Local LumeHarbor test skill\n---\nTest text')
const data = resolve('artifacts/test')
mkdirSync(data, { recursive: true })
const manage = process.argv.includes('--manage')
const target = manage ? workspace : process.argv[3] || process.cwd()
const home = join(root, 'codex-test-home')
mkdirSync(home)
mkdirSync(join(workspace, '.git'))
const child = spawn(exe, [target], {
  windowsHide: true,
  env: {
    ...process.env,
    LUMEHARBOR_TEST_PROFILE: id,
    CODEX_HOME: home,
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:
      '--remote-debugging-port=' + port + ' --remote-debugging-address=127.0.0.1',
  },
})
console.log('testing', exe, 'pid', child.pid)
let browser, page
try {
  const url = 'http://127.0.0.1:' + port
  for (let j = 0; j < 100; j++) {
    if (child.exitCode != null) throw Error('App exited with ' + child.exitCode)
    try {
      if ((await (await fetch(url + '/json/list')).json()).length) break
    } catch {}
    await sleep(220)
  }
  browser = await chromium.connectOverCDP(url)
  page = browser.contexts()[0]?.pages()[0]
  if (!page) throw Error('No WebView')
  const issues = []
  page.on('pageerror', (e) => issues.push(e.message))
  page.on('console', (x) => {
    if (x.type() === 'error') console.log('console', x.text().slice(0, 160))
  })
  page.setDefaultTimeout(29000)
  console.log('URL', page.url().slice(0, 50), 'title', await page.title())
  const sel = (s) => page.locator(s).first()
  const click = async (s) => sel(s).click()
  const nav = (k) => click('[data-page="' + k + '"]')
  const shot = async (name) => {
    await sleep(320)
    await page.screenshot({ path: join(data, name + '.png') })
  }
  await sel('.hero').waitFor()
  await sel('.loading').waitFor({ state: 'hidden' })
  if (manage) {
    const { checkManagement } = await import('./management.mjs')
    const sample = join(dirname(exe), 'examples', 'release-digest')
    const example = existsSync(sample) ? sample : resolve('examples', 'release-digest')
    await checkManagement({ page, home, root, workspace, example, nav, shot, sel, click })
    assert.equal(issues.length, 0, issues.join(' / '))
  } else {
    console.log(
      'home',
      (await page.locator('.stat').allTextContents()).join(', '),
      'width',
      await page.evaluate(() => [innerWidth, innerHeight]),
    )
    await shot('overview')
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 800,
      height: 610,
      deviceScaleFactor: 1,
      mobile: false,
    })
    await shot('compact')
    assert(
      await page.evaluate(
        () =>
          document.body.scrollWidth <= innerWidth &&
          document.querySelector('.scroll').scrollWidth <= document.querySelector('.scroll').clientWidth,
      ),
    )
    await cdp.send('Emulation.clearDeviceMetricsOverride')
    await nav('diff')
    if ((await page.locator('.comparison:first-child button').count()) === 3) {
      await click('.comparison:first-child button:nth-of-type(3)')
      await sel('.tabs').waitFor()
      console.log('two clients compared', await sel('.tabs').innerText())
    }
    await nav('home')
    await click('[data-metric=duplicate]')
    if (await page.locator('.row').count()) {
      await shot('library')
      await click('.row')
      await sel('.drawer').waitFor()
      await shot('details')
      await page.keyboard.press('Escape')
    }
    await nav('issues')
    if (await page.locator('[data-topic=error]:enabled').count()) await click('[data-topic=error]')
    await nav('skills')
    await sel('input[data-id=search]').fill('lh-no-such-skill-test-' + id)
    await sel('.empty').waitFor()
    await click('.empty button')
    await click('[data-id=lang]')
    assert.equal(await sel('[data-page=home]').textContent(), 'Overview')
    await nav('home')
    await shot('english')
    await click('[data-id=lang]')
    await nav('history')
    await click('.headline button')
    await sel('input.wide').fill('测试 / snapshot')
    await click('.end .primary')
    await sel('.snap').waitFor()
    await click('.snap .ghost')
    await sel('.library').waitFor()
    await click('.hint .link')
    await click('.snap .ghost:nth-of-type(2)')
    await sel('.tabs').waitFor()
    console.log('snapshot vs original', await sel('.tabs').innerText())
    await shot('diff')
    await nav('history')
    await click('.remove')
    await click('.danger')
    await sel('.empty').waitFor()
    await click('[data-id=workspace]')
    await sel('.combo input').fill(workspace)
    await click('.end .primary')
    await sel('.loading').waitFor({ state: 'hidden' })
    await sel('.hero').waitFor()
    await nav('skills')
    await sel('[data-id=search]').fill('lh-demo')
    assert.equal(await sel('.row b').textContent(), 'lh-demo')
    console.log('new project state', await sel('.row .badge').textContent())
    await nav('history')
    await click('.headline button')
    await click('.end .primary')
    await sel('.snap').waitFor()
    writeFileSync(file, '---\nname: lh-demo\ndescription: After edit\n---\nUpdated')
    await click('[data-id=refresh]')
    await sel('.loading').waitFor({ state: 'hidden' })
    await click('.snap .ghost:nth-of-type(2)')
    await sel('.tabs').waitFor()
    assert.match(await sel('.tabs').innerText(), /入口变化 [1-9]/)
    await page.locator('.delta').filter({ hasText: 'lh-demo' }).first().click()
    assert.match(await sel('.drawer').innerText(), /lh-demo/)
    await page.keyboard.press('Escape')
    await nav('home')
    await click('header .ghost')
    await sel('.dialog .hint').waitFor()
    const dest = join(root, await sel('.dialog .path code').innerText())
    await sel('[data-id=report-dir]').fill(root)
    await click('.end .primary')
    await sel('.dialog').waitFor({ state: 'hidden' })
    for (let i = 0; i < 40 && !existsSync(dest); i++) await sleep(120)
    const report = readFileSync(dest, 'utf8')
    assert(
      report.includes('LumeHarbor') &&
        !report.includes('lh-demo') &&
        !report.includes(workspace) &&
        !report.includes('SKILL.md') &&
        !report.includes('After edit'),
    )
    console.log('native export: PASS')
    await click('[data-id=workspace]')
    await sel('.combo input').fill(join(root, 'does-not-exist'))
    await click('.end .primary')
    await sel('[role=alert]').waitFor()
    console.log('invalid directory preserved old data', await sel('.workspace').innerText())
    assert((await sel('.workspace').innerText()).includes('本地测试'))
    assert.equal(issues.length, 0, issues.join('; '))
    console.log('PASS desktop smoke')
  }
} catch (e) {
  if (page) {
    console.log(
      'state',
      (
        await page
          .locator('body')
          .innerText({ timeout: 1500 })
          .catch(() => '?')
      ).slice(0, 250),
    )
    await page.screenshot({ path: join(data, 'failure.png') }).catch(() => {})
  }
  console.error(e.message.slice(0, 700))
  process.exitCode = 1
} finally {
  if (browser) await browser.close().catch(() => {})
  if (child.exitCode == null) {
    try {
      execFileSync('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], {
        windowsHide: true,
        stdio: 'ignore',
      })
    } catch {}
  }
  await sleep(800)
  if (
    /^LumeHarbor-test-[a-f0-9]{32}$/.test('LumeHarbor-test-' + id) &&
    root === resolve(tmpdir(), 'LumeHarbor-test-' + id)
  )
    rmSync(root, { recursive: true, force: true, maxRetries: 12, retryDelay: 350 })
}
