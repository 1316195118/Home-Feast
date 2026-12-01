// 本轮改动验收截图：今日卡片（分享按钮 + 家名）、已下单日期切换、设置页更新卡片。
import { spawn } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'
import fs from 'node:fs'
import { killProcessTree } from './browser-cleanup.mjs'

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const BASE = 'http://127.0.0.1:8090'
const OUT = 'D:/WorkBuddy AI/家庭点菜系统/scripts/_ui/shots'
fs.mkdirSync(OUT, { recursive: true })

const PORT = 9500 + Math.floor(Math.random() * 40)
const PROFILE = `C:/Users/Administrator/AppData/Local/Temp/fm-verify-${Date.now()}`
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
const ev = async (x) => (await cdp('Runtime.evaluate', { expression: x, returnByValue: true, awaitPromise: true }))?.result?.value
const shot = async (name) => {
  const s = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false })
  fs.writeFileSync(`${OUT}/${name}.png`, Buffer.from(s.data, 'base64'))
}

await cdp('Page.enable')
await cdp('Emulation.setEmulatedMedia', { media: 'screen', features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] })
await cdp('Emulation.setDeviceMetricsOverride', {
  width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenWidth: 390, screenHeight: 844,
})

// 1) 菜谱页点两道菜，制造「已下单」数据
await cdp('Page.navigate', { url: `${BASE}/?v=${Date.now()}#menu` })
await sleep(3000)
await ev(`document.querySelector('.user-pick-item')?.click()`)
await sleep(400)
await ev(`(()=>{
  const btns=[...document.querySelectorAll('.dish-foot .btn')].slice(0,2);
  btns.forEach(b=>b.click()); return btns.length;
})()`)
await sleep(1400)

// 2) 今日页：分享按钮 + 家名
await ev(`document.querySelector('#tab-today')?.click() || (location.hash='#today')`)
await sleep(1500)
await ev(`document.querySelector('#today-menu-panel')?.scrollIntoView({block:'center'})`)
await sleep(600)
const panel = await ev(`(()=>{
  const p=document.querySelector('#today-menu-panel'); if(!p) return 'no-panel';
  const btn=p.querySelector('.panel-share-btn'); const t=p.querySelector('.panel-title');
  const pr=p.getBoundingClientRect(); const br=btn&&btn.getBoundingClientRect();
  return JSON.stringify({
    title: t&&t.textContent.trim(),
    hasShare: !!btn,
    sharePos: br&&{top:Math.round(br.top-pr.top), right:Math.round(pr.right-br.right), w:Math.round(br.width)},
    hidden: btn? btn.offsetParent===null : true,
  });
})()`)
console.log('today-panel', panel)
await shot('phone-today-panel')

// 3) 已下单面板 + 日期切换
await ev(`(()=>{ location.hash='#menu'; return 1 })()`)
await sleep(1400)
await ev(`document.querySelector('.order-fab')?.click()`)
await sleep(900)
const day1 = await ev(`(()=>{
  const bar=document.querySelector('.order-day-bar');
  return bar? bar.textContent.replace(/\\s+/g,' ').trim() : 'no-bar';
})()`)
console.log('order-day-1', day1)
await shot('phone-order-day1')
await ev(`[...document.querySelectorAll('.day-step')].at(-1)?.click()`)
await sleep(900)
const day2 = await ev(`(()=>{
  const bar=document.querySelector('.order-day-bar');
  return bar? bar.textContent.replace(/\\s+/g,' ').trim() : 'no-bar';
})()`)
console.log('order-day-2', day2)
await shot('phone-order-day2')

// 4) 设置页：家的名字 + 系统分组更新卡片
await ev(`(()=>{ document.querySelector('.modal-backdrop')?.click(); location.hash='#settings'; return 1 })()`)
await sleep(1800)
await ev(`document.querySelector('.sc-name')?.scrollIntoView({block:'center'})`)
await sleep(500)
await shot('phone-settings-name')
// 家的名字改成「整行按钮 + 弹窗编辑」形态：卡上量按钮，弹窗里量输入框与保存键
const nameRow = await ev(`(()=>{
  const c=document.querySelector('.sc-name'); if(!c) return 'no-card';
  const btn=c.querySelector('.cuisine-manage-btn');
  return JSON.stringify({cardH:Math.round(c.getBoundingClientRect().height), btnH:btn?Math.round(btn.getBoundingClientRect().height):null});
})()`)
console.log('name-card', nameRow)
await ev(`document.querySelector('.sc-name .cuisine-manage-btn')?.click()`)
await sleep(800)
const nameModal = await ev(`(()=>{
  const m=document.querySelector('.modal'); if(!m) return 'no-modal';
  const input=m.querySelector('input'), btn=m.querySelector('.modal-foot .btn-primary');
  return JSON.stringify({inputH:input?Math.round(input.getBoundingClientRect().height):null, saveH:btn?Math.round(btn.getBoundingClientRect().height):null});
})()`)
console.log('name-modal', nameModal)
await ev(`document.querySelector('.modal-head .icon-btn')?.click()`)
await sleep(500)
await ev(`document.querySelector('.sc-update')?.scrollIntoView({block:'center'})`)
await sleep(700)
await shot('phone-settings-update')
const cards = await ev(`(()=>{
  const pick=(sel)=>{const e=document.querySelector(sel); if(!e) return null; const r=e.getBoundingClientRect(); return {w:Math.round(r.width),h:Math.round(r.height)};};
  return JSON.stringify({update:pick('.sc-update'), version:pick('.sc-version'), about:pick('.sc-about'), name:pick('.sc-name')});
})()`)
console.log('cards', cards)

ws.close()
killProcessTree(proc)
