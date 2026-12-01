// 手机端弹窗（表单页）验收：底部升起、通栏、顶部圆角、抓手、安全区内边距。
import { spawn } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'
import fs from 'node:fs'
import { killProcessTree } from './browser-cleanup.mjs'

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const BASE = 'http://127.0.0.1:8090'
const OUT = 'D:/WorkBuddy AI/家庭点菜系统/scripts/_ui/shots'

const PORT = 9420 + Math.floor(Math.random() * 40)
const PROFILE = `C:/Users/Administrator/AppData/Local/Temp/fm-sheet-${Date.now()}`
const proc = spawn(EDGE, [
  '--headless=new', '--disable-gpu', '--no-sandbox',
  `--remote-debugging-port=${PORT}`, `--user-data-dir=${PROFILE}`, 'about:blank',
], { stdio: 'ignore' })

let targets
for (let i = 0; i < 60; i++) {
  try {
    const r = await fetch(`http://127.0.0.1:${PORT}/json/list`)
    targets = await r.json()
    if (targets.some((t) => t.type === 'page')) break
  } catch {}
  await sleep(250)
}
const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl)
await new Promise((res, rej) => { ws.addEventListener('open', res); ws.addEventListener('error', rej) })
let seq = 0
const cdp = (m, p = {}) => new Promise((r) => {
  const id = ++seq
  const f = (e) => { const j = JSON.parse(e.data); if (j.id !== id) return; ws.removeEventListener('message', f); r(j.result) }
  ws.addEventListener('message', f)
  ws.send(JSON.stringify({ id, method: m, params: p }))
})
const ev = async (x) => (await cdp('Runtime.evaluate', { expression: x, returnByValue: true }))?.result?.value
const shot = async (name) => {
  const s = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
  fs.writeFileSync(`${OUT}/${name}.png`, Buffer.from(s.data, 'base64'))
}

await cdp('Page.enable')
await cdp('Emulation.setEmulatedMedia', { media: 'screen', features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] })
await cdp('Emulation.setDeviceMetricsOverride', {
  width: 390, height: 844, deviceScaleFactor: 1, mobile: true, screenWidth: 390, screenHeight: 844,
})
await cdp('Page.addScriptToEvaluateOnNewDocument', { source: "try{localStorage.setItem('fm.theme','dark')}catch(e){}" })
await cdp('Page.navigate', { url: `${BASE}/?v=${Date.now()}#today` })
await sleep(3200)
await ev(`document.querySelector('.user-pick-item')?.click()`)
await sleep(500)
await sleep(600)
const info = await ev(`(()=>{
  const m=document.querySelector('.modal');
  if(!m) return 'no-modal';
  const r=m.getBoundingClientRect(), s=getComputedStyle(m);
  return JSON.stringify({
    top:Math.round(r.top), bottom:Math.round(r.bottom), left:Math.round(r.left), width:Math.round(r.width),
    vw:innerWidth, vh:innerHeight,
    radius:s.borderTopLeftRadius, padBottom:s.paddingBottom,
    hasGrabber:getComputedStyle(m,'::before').width!=='0px' && getComputedStyle(m,'::before').display!=='none',
  })
})()`)
console.log('dark', info)
await shot('phone-today-dark')
ws.close()
killProcessTree(proc)
