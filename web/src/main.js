import { createApp } from 'vue'
import App from './App.vue'
import { installRipple } from './ripple'
import { installAudioUnlock } from './audio'
import { installTheme } from './theme'
import { initCardEffects } from './card-effects'

// 样式按职责分层，后面的文件只做加法：先令牌、再基础、再组件、最后版面。
import './styles/tokens.css'
import './styles/base.css'
import './styles/components.css'
import './styles/screens.css'
import './styles/legal.css'
// 卡片光效放最后，只覆盖它负责的那几条（分割线、聚光灯、描边、光晕）
import './styles/effects.css'

installRipple()
installAudioUnlock() // 首次用户手势里解锁 AudioContext，音效才能自动播
installTheme()       // 在挂载前定好主题，避免首屏闪一下白
initCardEffects()    // 桌面端菜品卡的聚光灯与微倾斜；触屏自动跳过

// iOS PWA 全屏检测：Safari 提供 navigator.standalone，Chrome 等用 display-mode。
// 挂载前打标，让 CSS 能可靠地给顶栏留刘海安全区（媒体查询在旧 iOS 上不可靠）。
try {
  const standalone = window.navigator.standalone === true ||
    window.matchMedia('(display-mode: standalone)').matches
  if (standalone) document.body.classList.add('is-standalone')
} catch { /* 老浏览器忽略 */ }

const app = createApp(App)
// 运行时渲染错误的最后一道防线：某个组件渲染/生命周期抛错时 Vue 会卸载那棵子树，
// 严重时整页只剩空 #app。这里记录可诊断的信息，并交给 boot-guard 的崩溃层：
// 只有当 #app 真的空了才接管（局部错误不打扰用户），给一个「重新加载」出口。
app.config.errorHandler = (err, _instance, info) => {
  window.__fmLastError = { info, message: String((err && err.message) || err) }
  console.error('[fm] Vue error:', info, err)
  setTimeout(() => {
    if (typeof window.__fmCrash === 'function') window.__fmCrash('页面显示出了点问题，重新加载一下试试')
  }, 0)
}
app.mount('#app')
// 首屏骨架兜底（public/boot-guard.js）靠这个标记判断「已经挂上了」：
// 挂上之后不再显示「加载慢 / 重新加载」，避免误报。
window.__fmMounted = true

// 更新/自愈重载会带一个一次性的 ?u=时间戳 强制走新导航，拿到首屏后把它抹掉，
// 免得留在地址栏和浏览历史里（分享、收藏时看着脏）。
try {
  const clean = new URL(window.location.href)
  if (clean.searchParams.has('u')) {
    clean.searchParams.delete('u')
    window.history.replaceState(null, '', `${clean.pathname}${clean.search}${clean.hash}`)
  }
} catch { /* 老浏览器忽略 */ }

// PWA：正式构建注册离线缓存；注册失败（非 HTTPS 局域网等）静默降级，不影响正常使用。
// 开发模式主动注销旧 SW，否则它会缓存未带 hash 的源码模块，导致 HMR 混用两套 Vue。
// 检测到新版本时不再静默替换，而是广播 'sw-update' 事件，由页面弹「更新」提示，
// 用户点一下才真正切换，避免「改完得强刷才看到」的困扰。
if ('serviceWorker' in navigator) {
  if (!import.meta.env.PROD) {
    navigator.serviceWorker.getRegistrations()
      .then((regs) => Promise.all(regs.map((reg) => reg.unregister())))
      .catch(() => {})
  } else {
    window.addEventListener('load', () => {
      let reloadingForUpdate = false
      navigator.serviceWorker.register('/sw.js').then((reg) => {
        if (reg.waiting) window.dispatchEvent(new CustomEvent('sw-update'))
        reg.addEventListener('updatefound', () => {
          const installing = reg.installing
          if (installing) installing.addEventListener('statechange', () => {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              window.dispatchEvent(new CustomEvent('sw-update'))
            }
          })
        })
      }).catch(() => {})

      // 用户点「更新」：让等待中的新版本立即接管，随后 controllerchange 触发刷新
      window.addEventListener('sw-reload', () => {
        reloadingForUpdate = true
        navigator.serviceWorker.getRegistration().then((reg) => {
          if (reg && reg.waiting) reg.waiting.postMessage({ type: 'SKIP_WAITING' })
        })
      })
      // 第一次安装时 SW 的 clients.claim() 也会触发 controllerchange；那不代表有
      // 新资源，刷新只会把首屏 bootstrap / SSE 重建一次。只有用户确认升级后的
      // SKIP_WAITING 接管才刷新。
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!reloadingForUpdate) return
        // iOS 主屏（standalone）下 location.reload() 有时只重绘不重新导航，
        // 会停在「外壳在、内容空」的半渲染状态。带一个一次性参数强制走新导航。
        const url = new URL(window.location.href)
        url.searchParams.set('u', Date.now().toString(36))
        window.location.replace(url.toString())
      })
    })
  }
}
