// 配图清晰度与按钮规格审计：
// 1) 卡片配图实际选中哪一档（currentSrc 与显示宽度的比值 = 有效像素密度）
// 2) 全站按钮的 高度/圆角/字号 分布，找出偏离主群体规格的按钮
import { spawn } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'
import { killProcessTree } from './browser-cleanup.mjs'

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const BASE = 'http://127.0.0.1:8090'
const PORT = 9600 + Math.floor(Math.random() * 30)
const PROFILE = `C:/Users/Administrator/AppData/Local/Temp/fm-consistency-${Date.now()}`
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

await cdp('Page.enable')
await cdp('Emulation.setDeviceMetricsOverride', {
  width: 390, height: 844, deviceScaleFactor: 2, mobile: true, screenWidth: 390, screenHeight: 844,
})
await cdp('Page.navigate', { url: `${BASE}/?v=${Date.now()}#menu` })
await sleep(3200)
await ev(`document.querySelector('.user-pick-item')?.click()`)
await sleep(600)

// 配图：显示宽度 vs 实际图片宽度
const imgs = await ev(`(()=>{
  return JSON.stringify([...document.querySelectorAll('.dish-photo img')].slice(0,6).map(im=>({
    cs: (im.currentSrc||'').replace(location.origin,''),
    nw: im.naturalWidth, nh: im.naturalHeight,
    cw: Math.round(im.getBoundingClientRect().width),
    dpr: +(im.naturalWidth / Math.max(1, im.getBoundingClientRect().width)).toFixed(2),
  })))
})()`)
console.log('配图密度(2x 屏):', imgs)

// 按钮规格分布
const stats = await ev(`(()=>{
  const out=[];
  document.querySelectorAll('button, .btn, .chip, .icon-btn').forEach(el=>{
    const r=el.getBoundingClientRect(); if(!r.width||!r.height) return;
    const s=getComputedStyle(el);
    out.push({
      cls:(el.className||'').toString().split(' ').slice(0,2).join('.'),
      h:Math.round(r.height), w:Math.round(r.width),
      rad:s.borderRadius.split(' ')[0],
      fs:s.fontSize,
    });
  });
  return JSON.stringify(out);
})()`)
const list = JSON.parse(stats || '[]')
const groups = new Map()
for (const b of list) {
  const key = `${b.h}px / ${b.rad} / ${b.fs}`
  if (!groups.has(key)) groups.set(key, [])
  groups.get(key).push(b.cls || 'plain')
}
console.log(`\n按钮总数 ${list.length}，规格组合 ${groups.size} 组（高度/圆角/字号）`)
for (const [k, v] of [...groups.entries()].sort((a, b) => b[1].length - a[1].length)) {
  const uniq = [...new Set(v)]
  console.log(`${String(v.length).padStart(3)} 个  ${k.padEnd(34)} ${uniq.slice(0, 4).join(', ')}${uniq.length > 4 ? ` …+${uniq.length - 4}` : ''}`)
}

ws.close()
killProcessTree(proc)
