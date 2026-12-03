// Димовий тест (етап 1): проходить сцени останньою кнопкою кожної сцени.
import { preview } from 'vite'
import { chromium } from 'playwright'
const server = await preview({ root: process.cwd(), preview: { port: 4174 }, logLevel: 'error' })
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 390, height: 844 } })
await p.goto(server.resolvedUrls.local[0])
const seen = []
for (let i = 0; i < 11; i++) {
  await p.waitForTimeout(800)
  seen.push(await p.locator('section.scene').last().innerText().then(t => t.split('\n')[0]))
  await p.locator('section.scene button').last().click()
}
await p.waitForTimeout(800)
seen.push(await p.locator('section.scene').last().innerText().then(t => t.split('\n')[0]))
console.log(seen.join(' → '))
await b.close(); server.httpServer.close()
