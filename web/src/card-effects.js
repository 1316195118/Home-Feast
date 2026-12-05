// 桌面端菜品卡：聚光灯跟随光标 + 不超过 6° 的微倾斜（像拿在手里翻看）。
// 触屏没有真 hover、系统开了「减少动效」时直接不接管，交回纯 CSS 的静态样式。

const FINE_POINTER = '(hover: hover) and (pointer: fine)'
const REDUCED = '(prefers-reduced-motion: reduce)'

let activeCard = null
let pending = null
let frame = 0
let lastKey = ''

function reset(card) {
  if (!card) return
  card.style.removeProperty('--mx')
  card.style.removeProperty('--my')
  card.style.removeProperty('transform')
}

function paint() {
  frame = 0
  if (!pending) return
  const { card, px, py } = pending
  if (activeCard && activeCard !== card) reset(activeCard)
  activeCard = card

  // 光标位置交给 CSS 的 radial-gradient，聚光灯跟着走
  card.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`)
  card.style.setProperty('--my', `${(py * 100).toFixed(1)}%`)

  // 倾斜角度按光标相对中心的位置算，上限 3°，横竖合计不超过 6° 的观感
  const rx = (0.5 - py) * 6
  const ry = (px - 0.5) * 6
  card.style.transform =
    `perspective(900px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) translateY(-3px)`
}

export function initCardEffects() {
  if (!window.matchMedia(FINE_POINTER).matches) return
  if (window.matchMedia(REDUCED).matches) return

  document.addEventListener('pointermove', (e) => {
    const card = e.target instanceof Element ? e.target.closest('.dish-card') : null
    if (!card) {
      if (activeCard) { reset(activeCard); activeCard = null }
      pending = null
      lastKey = ''
      return
    }
    const rect = card.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const px = (e.clientX - rect.left) / rect.width
    const py = (e.clientY - rect.top) / rect.height
    // 滚动时同一位置会重复上报，位置没变就不重写样式
    const key = `${px.toFixed(3)}:${py.toFixed(3)}`
    if (key === lastKey && activeCard === card) return
    lastKey = key
    pending = { card, px, py }
    // 指针事件比屏幕刷新密，合并到下一帧只写一次样式
    if (!frame) frame = requestAnimationFrame(paint)
  }, { passive: true })

  // 切走窗口 / 指针离开文档时把倾斜复位，避免回来时卡片还是歪的
  const clearAll = () => {
    if (activeCard) reset(activeCard)
    activeCard = null
    pending = null
    lastKey = ''
  }
  window.addEventListener('blur', clearAll)
  document.documentElement.addEventListener('pointerleave', clearAll)
}
