import { build } from 'esbuild'
import { readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { chromium } from 'playwright-core'
const svg = await readFile('ui/beacon.svg', 'utf8')
const icon = 'app/harbor.ico'
if (!existsSync(icon) || process.argv.includes('--icon')) {
  const exe = [
    process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  ].find((p) => p && existsSync(p))
  const browser = await chromium.launch({ executablePath: exe })
  try {
    const page = await browser.newPage()
    const sizes = [16, 24, 32, 48, 64, 128, 256],
      entries = Buffer.alloc(6 + sizes.length * 16),
      pngs = []
    entries.writeUInt16LE(1, 2)
    entries.writeUInt16LE(sizes.length, 4)
    let start = entries.length
    for (const [i, size] of sizes.entries()) {
      await page.setViewportSize({ width: size, height: size })
      await page.setContent('<style>body{margin:0}</style>' + svg)
      const png = await page.screenshot({ omitBackground: true })
      const j = 6 + i * 16
      entries[j] = entries[j + 1] = size % 256
      entries.writeUInt16LE(1, j + 4)
      entries.writeUInt16LE(32, j + 6)
      entries.writeUInt32LE(png.length, j + 8)
      entries.writeUInt32LE(start, j + 12)
      pngs.push(png)
      start += png.length
    }
    await writeFile(icon, Buffer.concat([entries, ...pngs]))
  } finally {
    await browser.close()
  }
}
const { outputFiles } = await build({
  entryPoints: ['ui/index.tsx'],
  bundle: true,
  minify: true,
  charset: 'utf8',
  target: 'chrome120',
  loader: { '.svg': 'dataurl' },
  define: { 'process.env.NODE_ENV': '"production"' },
  outdir: 'app',
  legalComments: 'none',
  write: false,
})
const js = outputFiles.find((x) => x.path.endsWith('.js')).text
const css = outputFiles.find((x) => x.path.endsWith('.css')).text
const page =
  "<!DOCTYPE html><html><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'none'; base-uri 'none'; form-action 'none'; object-src 'none'\"><title>LumeHarbor</title><style>" +
  css +
  '</style></head><body><div id="root"></div><script>' +
  js.replace(/<\/script/gi, '<\\/script') +
  '</script></body></html>'
if (Buffer.byteLength(page, 'utf8') > 1900000) throw Error('WebView page too large')
await writeFile('app/index.html', page)
console.log('Built offline desktop UI', Buffer.byteLength(page), 'bytes')
