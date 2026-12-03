// Перевірка взаємодій сцен у Playwright (потрібен свіжий build).
// node scripts/check.mjs <сценарій>   — сценарії нижче, скриншоти в screenshots/<stage>/
import { preview } from 'vite'
import { chromium } from 'playwright'
import { mkdir } from 'node:fs/promises'

const MOBILE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
const DESKTOP = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }

const log = []
const ok = (cond, msg) => log.push(`${cond ? 'OK  ' : 'FAIL'} ${msg}`)

async function centerOf(page, selector) {
  const b = await page.locator(selector).first().boundingBox()
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
}
const sceneText = (page) => page.locator('section.scene').last().innerText()

const scenarios = {
  async letter(browser, base) {
    const dir = 'screenshots/stage3'
    await mkdir(dir, { recursive: true })
    const sizes = [['390x844', MOBILE], ['1440x900', DESKTOP], ['360x640', { ...MOBILE, viewport: { width: 360, height: 640 } }]]
    for (const [name, opts] of sizes) {
      const ctx = await browser.newContext(opts)
      const page = await ctx.newPage()
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
      await page.goto(`${base}?scene=letter`)
      await page.evaluate(() => document.fonts.ready)
      if (name === '390x844') {
        // кадри таймлайну
        for (const t of [250, 450, 450, 600, 500]) {
          await page.waitForTimeout(t)
          await page.screenshot({ path: `${dir}/letter-t${Date.now() % 100000}-${name}.png` })
        }
      } else await page.waitForTimeout(2700)
      // тап по картці показує все
      const card = await centerOf(page, '.card')
      if (opts.hasTouch) await page.touchscreen.tap(card.x, card.y)
      else await page.mouse.click(card.x, card.y)
      await page.waitForTimeout(700)
      const onCount = await page.locator('.line.on').count()
      ok(onCount === 10, `[${name}] тап показує всі рядки (${onCount}/10)`)
      ok(await page.locator('.actions.on').count(), `[${name}] кнопка з'явилась`)
      const btn = await page.locator('.actions button').boundingBox()
      const vh = opts.viewport.height
      ok(btn && btn.y + btn.height <= vh, `[${name}] кнопка на екрані (низ ${Math.round(btn.y + btn.height)} ≤ ${vh})`)
      const scroll = await page.locator('.card-body').evaluate((el) => [el.scrollHeight, el.clientHeight])
      log.push(`     [${name}] card-body scrollHeight/clientHeight = ${scroll.join('/')}`)
      await page.screenshot({ path: `${dir}/letter-full-${name}.png` })
      await page.locator('.actions button').click()
      await page.waitForTimeout(1000)
      ok((await sceneText(page)).includes('Виріж спогад'), `[${name}] кнопка веде у «Виріж спогад»`)
      ok(errors.length === 0, `[${name}] без помилок ${errors.join('; ')}`)
      await ctx.close()
    }
  },

  async night(browser, base) {
    const dir = 'screenshots/stage2'
    await mkdir(dir, { recursive: true })

    // 1) мобільний: тап по подушці → підняття → тап по конверту → «Лист»
    for (const [name, opts] of [['390x844', MOBILE], ['1440x900', DESKTOP], ['360x640', { ...MOBILE, viewport: { width: 360, height: 640 } }]]) {
      const ctx = await browser.newContext(opts)
      const page = await ctx.newPage()
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
      await page.goto(`${base}?scene=night`)
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(900)
      const p = await centerOf(page, '.pillow-hit')
      if (opts.hasTouch) await page.touchscreen.tap(p.x, p.y)
      else await page.mouse.click(p.x, p.y)
      await page.waitForTimeout(1300)
      const tag = await page.locator('.tag-text').innerText()
      ok(tag.includes('конверт'), `[${name}] тап піднімає подушку, ярлик: «${tag.replace(/\n/g, ' / ')}»`)
      await page.screenshot({ path: `${dir}/night-lifted-${name}.png` })
      const e = await centerOf(page, '.env-body')
      if (opts.hasTouch) await page.touchscreen.tap(e.x, e.y)
      else await page.mouse.click(e.x, e.y)
      await page.waitForTimeout(300)
      await page.screenshot({ path: `${dir}/night-envelope-fly-${name}.png` })
      await page.waitForTimeout(1200)
      const t = await sceneText(page)
      ok(t.includes('Дорога Гердо'), `[${name}] тап по конверту веде в «Лист»`)
      ok(errors.length === 0, `[${name}] без помилок у консолі ${errors.join('; ')}`)
      await ctx.close()
    }

    // 2) свайп угору мишкою (Pointer Events) > 50px
    {
      const ctx = await browser.newContext(DESKTOP)
      const page = await ctx.newPage()
      await page.goto(`${base}?scene=night`)
      await page.waitForTimeout(900)
      const p = await centerOf(page, '.pillow-hit')
      await page.mouse.move(p.x, p.y)
      await page.mouse.down()
      for (let i = 1; i <= 8; i++) await page.mouse.move(p.x, p.y - i * 5)
      await page.waitForTimeout(100)
      const mid = await page.locator('.pillow').evaluate((el) => getComputedStyle(el).transform)
      ok(mid !== 'none', `свайп: подушка тягнеться за пальцем (${mid})`)
      await page.mouse.up() // 40px — замало
      await page.waitForTimeout(900)
      ok(!(await page.locator('.bed.lifted').count()), 'свайп 40px не піднімає')
      await page.mouse.move(p.x, p.y)
      await page.mouse.down()
      for (let i = 1; i <= 10; i++) await page.mouse.move(p.x, p.y - i * 8)
      await page.mouse.up()
      await page.waitForTimeout(900)
      ok(await page.locator('.bed.lifted').count(), 'свайп 80px піднімає подушку')
      await ctx.close()
    }

    // 3) клавіатура: Tab → Enter піднімає
    {
      const ctx = await browser.newContext(DESKTOP)
      const page = await ctx.newPage()
      await page.goto(`${base}?scene=night`)
      await page.waitForTimeout(900)
      await page.keyboard.press('Tab')
      await page.keyboard.press('Enter')
      await page.waitForTimeout(900)
      ok(await page.locator('.bed.lifted').count(), 'Tab + Enter піднімає подушку')
      await ctx.close()
    }
  },
}

const which = process.argv[2]
if (!scenarios[which]) {
  console.log(`сценарії: ${Object.keys(scenarios).join(', ')}`)
  process.exit(1)
}
const server = await preview({ preview: { port: 4175 }, logLevel: 'error' })
const browser = await chromium.launch()
try {
  await scenarios[which](browser, server.resolvedUrls.local[0])
} finally {
  await browser.close()
  await new Promise((r) => server.httpServer.close(r))
}
console.log(log.join('\n'))
if (log.some((l) => l.startsWith('FAIL'))) process.exit(1)
