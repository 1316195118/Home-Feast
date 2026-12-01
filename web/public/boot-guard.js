// 首屏加载兜底（ES5，同步执行，必须早于主 JS）
//
// 背景：主 JS（/assets/index-*.js）一旦 404 或长时间挂起，页面就是一个空 #app ——
// 用户只看到米白背景，没有任何提示，真实表现为「偶尔白屏，得强刷才好」。
// 这里监听三类信号，把骨架（index.html 内联的 .fm-boot）换成可点重试的错误态：
//   1) <script> 加载失败（module 404 / 网络错误）
//   2) 未捕获的 Promise 拒绝且 Vue 还没挂载
//   3) 5 秒软提示 / 12 秒仍未挂载（弱网 / 请求挂起）→ 硬错误 + 重试
// 一旦 window.__fmMounted 置位（main.js 挂载成功），所有兜底立即失效。
(function () {
  var FAIL_MSG_TIMEOUT = '加载有点慢，检查一下网络再试'
  var FAIL_MSG_SCRIPT = '脚本没有加载成功，检查一下网络再试'
  var FAIL_MSG_BOOT = '页面初始化失败，点一下重新加载'
  var shown = false

  // 软提示：只换文案，保留骨架动画，不吓人
  function softTip(msg) {
    if (window.__fmMounted || shown) return
    var tip = document.querySelector('#app .fm-boot-tip')
    if (tip) tip.textContent = msg
  }

  function render(msg) {
    if (shown || window.__fmMounted) return
    var app = document.getElementById('app')
    if (!app) return
    shown = true

    var boot = app.querySelector('.fm-boot')
    if (!boot) return
    var grid = app.querySelector('.fm-boot-grid')
    if (grid && grid.parentNode) grid.parentNode.removeChild(grid)

    var tip = app.querySelector('.fm-boot-tip')
    if (!tip) {
      tip = document.createElement('p')
      boot.appendChild(tip)
    }
    tip.className = 'fm-boot-tip fm-boot-tip--error'
    tip.textContent = msg

    var btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'fm-boot-retry'
    btn.textContent = '重新加载'
    btn.addEventListener('click', function () { window.location.reload() })
    boot.appendChild(btn)
  }

  // 捕获阶段拿 <script> 的 error（资源加载失败不冒泡，必须 capture）
  window.addEventListener('error', function (e) {
    if (e && e.target && e.target.tagName === 'SCRIPT') render(FAIL_MSG_SCRIPT)
  }, true)

  window.addEventListener('unhandledrejection', function () {
    render(FAIL_MSG_BOOT)
  })

  // 5 秒：软提示（慢网还可能成功）；12 秒：硬错误 + 重试
  window.setTimeout(function () { softTip('还在加载，网络有点慢…') }, 5000)
  window.setTimeout(function () { render(FAIL_MSG_TIMEOUT) }, 12000)

  // 挂载之后的崩溃兜底（由 main.js 的 app.config.errorHandler 调用）。
  // 与上面的加载兜底不同：这时骨架早已被 Vue 清空，只能新建一层覆盖。
  // 只有 #app 真的空掉才接管 —— 单个组件的局部报错不该弹全屏。
  window.__fmCrash = function (msg) {
    if (document.querySelector('.fm-crash')) return
    var app = document.getElementById('app')
    var visible = app && (app.innerText || '').replace(/\s+/g, '').length > 0
    if (visible) return
    var boot = document.querySelector('#app .fm-boot')
    if (boot && boot.parentNode) boot.parentNode.removeChild(boot)

    var dark = document.documentElement.getAttribute('data-theme') === 'dark' ||
      (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches)
    var bg = dark ? '#171310' : '#faf6ef'
    var ink = dark ? '#f0e9e0' : '#2e2a26'
    var muted = dark ? '#e68f68' : '#963b23'
    var btnBg = dark ? '#e68f68' : '#b0472b'
    var btnInk = dark ? '#1a1512' : '#ffffff'
    var font = '-apple-system,BlinkMacSystemFont,"PingFang SC","Hiragino Sans GB","Microsoft YaHei",sans-serif'

    var box = document.createElement('div')
    box.className = 'fm-crash'
    box.setAttribute('role', 'alert')
    box.style.cssText = 'position:fixed;inset:0;z-index:9999;display:flex;flex-direction:column;' +
      'align-items:center;justify-content:center;gap:14px;padding:28px;text-align:center;' +
      'background:' + bg + ';color:' + muted + ';font-family:' + font

    var title = document.createElement('p')
    title.style.cssText = 'margin:0;font-size:16px;font-weight:600;color:' + ink
    title.textContent = '家里吃点啥'

    var tip = document.createElement('p')
    tip.style.cssText = 'margin:0;font-size:13px;line-height:1.6;max-width:260px'
    tip.textContent = msg

    var btn = document.createElement('button')
    btn.type = 'button'
    btn.textContent = '重新加载'
    btn.style.cssText = 'margin-top:2px;padding:10px 22px;border:0;border-radius:999px;' +
      'background:' + btnBg + ';color:' + btnInk + ';font-size:14px;font-weight:600;' +
      'font-family:inherit;cursor:pointer'
    btn.addEventListener('click', function () { window.location.reload() })

    box.appendChild(title)
    box.appendChild(tip)
    box.appendChild(btn)
    document.body.appendChild(box)
  }
})()
