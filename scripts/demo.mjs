// Record a real interaction in the offline preview. No desktop, user profile or network access.
import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import gifenc from 'gifenc'
import { PNG } from 'pngjs'

const { GIFEncoder, quantize, nearestColorIndex } = gifenc
const width = 1100
const height = 808
const guide = `
  .shell { position: relative; height: calc(100dvh - 64px) }
  .dialog { max-height: calc(100dvh - 96px) }
  #guide { position:relative; z-index:12; display:flex; align-items:center; gap:16px; height:64px; padding:0 28px;
    background:#103a40; color:white; font-size:21px; font-weight:600; }
  #guide .num { color:#83e2cb; font: bold 17px Consolas,monospace; letter-spacing:1px }
  #guide .track { display:flex; gap:6px; margin-left:auto }
  #guide i { width:31px; height:5px; background:#386268; border-radius:8px }
  #guide i.done { background:#83e2cb }
  #pointer { position:fixed; left:0; top:0; z-index:99; pointer-events:none; width:44px; height:44px;
    border-radius:50%; background:#ffbe4738; border:2px solid #e2a028; }
  #pointer svg { margin:17px; stroke:#fff; stroke-width:1.6; filter:drop-shadow(0 1px 2px #1236) }
  #pointer.pressed { background:#ffbc49a6; box-shadow:0 0 0 6px #ffbc4944 }
  .demo-risk { outline:2px solid #b64336; outline-offset:2px; border-radius:3px; background:#fff2e9 }
`

export async function recordDemo(page, lang, path) {
  const zh = lang === 'zh'
  const captions = zh
    ? [
        '按 Ctrl + K 搜索技能',
        '核对更新包的来源',
        '这次更新会删掉 notes.local.md',
        '取消更新，看看之前的备份',
      ]
    : [
        'Press Ctrl + K to find a skill',
        'Check the update source',
        'This update would delete notes.local.md',
        'Cancel the update and check earlier backups',
      ]
  await page.setViewportSize({ width, height })
  await page.addStyleTag({ content: guide })
  await page.evaluate(() => {
    document.body.insertAdjacentHTML(
      'beforeend',
      `
      <div id="guide"><span class="num"></span><span class="caption"></span>
      <div class="track"><i></i><i></i><i></i><i></i></div></div>
      <div id="pointer" hidden><svg width="25" height="30" viewBox="0 0 25 30">
        <path fill="#122e39" d="M2 1L22 17L13 18L18 26L13 29L8 20L2 26Z" />
      </svg></div>`,
    )
  })
  const frames = []
  async function step(index) {
    await page.evaluate(
      ([n, text]) => {
        document.querySelector('#guide .num').textContent = '0' + n + ' / 04'
        document.querySelector('#guide .caption').textContent = text
        document.querySelectorAll('#guide i').forEach((el, i) => el.classList.toggle('done', i < n))
      },
      [index, captions[index - 1]],
    )
    assert(
      !/\\Users\\|AppData|\.codex-attachments|LumeHarbor-test-|\bundefined\b/i.test(
        await page.locator('body').innerText(),
      ),
    )
  }
  async function frame(delay) {
    frames.push({ delay, png: await page.screenshot({ animations: 'disabled', caret: 'hide' }) })
  }
  let x = 340,
    y = 194
  async function point(target, click = true) {
    await target.scrollIntoViewIfNeeded()
    const box = await target.boundingBox()
    assert(box && box.y >= 0 && box.y + box.height <= height - 64)
    const tx = box.x + Math.min(click ? 110 : 310, box.width * 0.55)
    const ty = box.y + box.height * 0.55
    const count = Math.min(12, Math.max(6, Math.ceil(Math.hypot(tx - x, ty - y) / 70)))
    for (let i = 1; i <= count; i++) {
      const t = (1 - Math.cos((i / count) * Math.PI)) / 2
      const a = Math.round(x + (tx - x) * t)
      const b = Math.round(y + (ty - y) * t)
      await page.mouse.move(a, b)
      await page.evaluate(
        ([a, b]) => {
          const el = document.getElementById('pointer')
          el.hidden = false
          el.style.transform = 'translate(' + (a - 22) + 'px,' + (b - 22) + 'px)'
        },
        [a, b],
      )
      await frame(i === count ? 240 : 50)
    }
    x = tx
    y = ty
    if (!click) return
    await page.evaluate(() => document.getElementById('pointer').classList.add('pressed'))
    await frame(130)
    await page.evaluate(() => document.getElementById('pointer').classList.remove('pressed'))
    await target.click()
  }

  await step(1)
  await frame(1350)
  await page.keyboard.press('Control+k')
  const search = page.locator('[data-id=search]')
  await search.waitFor()
  await search.focus()
  await frame(450)
  for (const text of ['r', 're', 'rel', 'relea', 'release']) {
    await search.fill(text)
    await frame(160)
  }
  assert.equal(await page.locator('.row').count(), 2)
  const skill = page.locator('.row').filter({ hasText: 'release-digest' })
  assert.equal(await skill.count(), 1)
  await point(skill)
  await page.locator('.drawer').waitFor()
  await step(2)
  await frame(550)
  await point(page.locator('[data-op=update]'))
  await page.locator('[data-id=source]').waitFor()
  await frame(1000)
  await point(page.locator('[data-id=read]'))
  await page.locator('[data-id=local-edits]').waitFor()
  assert(await page.locator('[data-id=apply]').isDisabled())
  const removed = page.locator('.changes .mono.count-remove').filter({ hasText: 'notes.local.md' })
  await removed.scrollIntoViewIfNeeded()
  await step(3)
  await frame(620)
  await removed.evaluate((el) => el.classList.add('demo-risk'))
  await point(removed, false)
  await frame(2050)
  await point(page.locator('[data-id=cancel]'))
  await page.locator('.manage-dialog').waitFor({ state: 'hidden' })
  await step(4)
  await frame(450)
  await point(page.locator('[data-page=vault]'))
  const prior = page.locator('.vault-row').filter({ hasText: 'release-digest' }).first()
  await prior.waitFor()
  await frame(400)
  await point(prior, false)
  await frame(1900)
  const bytes = encode(frames)
  assert(bytes.length < 4 * 1024 * 1024, 'Demo exceeds the README size budget')
  await writeFile(path, bytes)
  const time = frames.reduce((total, f) => total + f.delay, 0)
  console.log(lang, frames.length, 'frames', time / 1000, 'seconds', bytes.length, 'bytes')
}

// A shared palette keeps identical backgrounds the same color as the pointer moves.
function encode(frames) {
  function pixels(png) {
    const data = PNG.sync.read(png)
    assert(data.width === width && data.height === height)
    return new Uint32Array(data.data.buffer, data.data.byteOffset, width * height)
  }
  const samples = []
  for (const { delay, png } of frames) {
    if (delay < 400) continue
    const words = pixels(png)
    for (let i = 0; i < words.length; i += 19) samples.push(words[i])
  }
  const colors = quantize(new Uint8Array(Uint32Array.from(samples).buffer), 255)
  const blank = colors.length
  const cache = new Map()
  const gif = GIFEncoder()
  let previous
  for (const { delay, png } of frames) {
    const words = pixels(png)
    const bitmap = new Uint8Array(words.length)
    for (let i = 0; i < words.length; i++) {
      const color = words[i]
      if (previous && previous[i] === color) {
        bitmap[i] = blank
        continue
      }
      let index = cache.get(color)
      if (index === undefined) {
        index = nearestColorIndex(colors, [color & 255, (color >>> 8) & 255, (color >>> 16) & 255])
        cache.set(color, index)
      }
      bitmap[i] = index
    }
    gif.writeFrame(bitmap, width, height, {
      palette: previous ? null : [...colors, [0, 0, 0]],
      delay,
      transparent: !!previous,
      transparentIndex: blank,
      dispose: 1,
      repeat: 0,
    })
    previous = words
  }
  gif.finish()
  return gif.bytes()
}
