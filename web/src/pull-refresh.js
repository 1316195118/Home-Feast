// 移动端下拉刷新：只在页面滚到顶部、无弹窗打开时响应。
// 与 modal.js 的下滑关闭共存：模态打开时 body 带 has-modal 类，这里直接跳过。
import { ref } from 'vue'

const THRESHOLD = 72      // 松手触发刷新的最小下拉距离（px）
const DAMPING = 0.5       // 跟手阻尼，避免画面被拖得太远
const MAX_PULL = 120      // 最大下拉位移

export function usePullRefresh(onRefresh) {
  const pull = ref(0)          // 当前下拉位移（用于视觉指示）
  const refreshing = ref(false)
  const phase = ref('idle')    // idle / pulling / ready / refreshing / done

  let startY = 0
  let tracking = false
  let locked = false
  let doneTimer = 0

  function enabled() {
    // 只给触屏设备；桌面鼠标拖动不触发
    return window.matchMedia('(hover: none)').matches &&
      !document.body.classList.contains('has-modal') &&
      window.scrollY <= 0
  }

  function onStart(e) {
    if (refreshing.value || !enabled()) return
    if (e.touches.length !== 1) return
    startY = e.touches[0].clientY
    tracking = true
    locked = false
  }

  function onMove(e) {
    if (!tracking || refreshing.value) return
    const dy = e.touches[0].clientY - startY
    if (dy <= 0) {
      // 向上划或没过阈值：清掉位移，交还正常滚动
      pull.value = 0
      phase.value = 'idle'
      locked = false
      return
    }
    // 首次确认是下拉且在顶部：接管本次手势，阻止原生 overscroll
    if (!locked) {
      if (window.scrollY > 0 || document.body.classList.contains('has-modal')) {
        tracking = false
        return
      }
      locked = true
    }
    e.preventDefault()
    pull.value = Math.min(MAX_PULL, dy * DAMPING)
    phase.value = pull.value >= THRESHOLD ? 'ready' : 'pulling'
  }

  async function onEnd() {
    if (!tracking) return
    tracking = false
    if (!locked) return
    locked = false
    const shouldRefresh = pull.value >= THRESHOLD
    if (!shouldRefresh) {
      pull.value = 0
      phase.value = 'idle'
      return
    }
    // 保持在阈值位置，显示刷新中
    pull.value = THRESHOLD
    refreshing.value = true
    phase.value = 'refreshing'
    try {
      await onRefresh()
      phase.value = 'done'
    } catch {
      phase.value = 'idle'
    } finally {
      refreshing.value = false
      clearTimeout(doneTimer)
      doneTimer = setTimeout(() => {
        pull.value = 0
        phase.value = 'idle'
      }, 500)
    }
  }

  function install() {
    // passive:false 才能在 touchmove 里 preventDefault
    window.addEventListener('touchstart', onStart, { passive: true })
    window.addEventListener('touchmove', onMove, { passive: false })
    window.addEventListener('touchend', onEnd, { passive: true })
    window.addEventListener('touchcancel', onEnd, { passive: true })
  }
  function uninstall() {
    window.removeEventListener('touchstart', onStart)
    window.removeEventListener('touchmove', onMove)
    window.removeEventListener('touchend', onEnd)
    window.removeEventListener('touchcancel', onEnd)
    clearTimeout(doneTimer)
  }

  return { pull, refreshing, phase, install, uninstall }
}
