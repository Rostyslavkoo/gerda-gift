// Деплой на GitHub Pages: dist/ → гілка gh-pages репозиторію origin (силоміць, без історії).
// Запуск: npm run deploy (спершу збирає сайт).
import { execFileSync } from 'node:child_process'
import { mkdtempSync, cpSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const sh = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: 'inherit' })
const remote = execFileSync('git', ['remote', 'get-url', 'origin']).toString().trim()
const dir = mkdtempSync(join(tmpdir(), 'gerda-pages-'))
try {
  cpSync('dist', dir, { recursive: true })
  writeFileSync(join(dir, '.nojekyll'), '') // без Jekyll: файли й папки віддаються як є
  sh('git', ['init', '-q', '-b', 'gh-pages'], dir)
  sh('git', ['add', '-A'], dir)
  sh('git', ['-c', 'user.name=deploy', '-c', 'user.email=deploy@localhost', 'commit', '-qm', `deploy ${new Date().toISOString()}`], dir)
  sh('git', ['-c', 'http.postBuffer=524288000', 'push', '-f', remote, 'gh-pages'], dir)
  console.log('готово: гілка gh-pages оновлена')
} finally {
  rmSync(dir, { recursive: true, force: true })
}
