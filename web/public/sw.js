// 家里吃点啥 · 离线缓存
// /api/ 一律走网络；页面导航走 network-first；带 hash 的构建资源走 cache-first；
// 菜品图片走 stale-while-revalidate：先秒开缓存，再在后台校验并更新。
const CACHE = 'fm-shell-v7'
const SHELL = [
  '/', '/index.html', '/site.webmanifest',
  '/favicon.ico', '/apple-touch-icon.png', '/logo-192.png', '/logo-512.png',
  '/boot-guard.js',
  '/dishes/homestyle.webp',
]
const REVALIDATE_WORKERS = 2
let revalidateActive = 0
const revalidateQueue = []
const revalidatePending = new Map()

function isHashedAsset(pathname) {
  return pathname.startsWith('/assets/') && /\.[a-z0-9_-]{8,}\.(?:js|css|woff2?)$/i.test(pathname)
}

function isDishImage(pathname) {
  return pathname.startsWith('/uploads/') ||
    pathname.startsWith('/dish-photo/') ||
    pathname.startsWith('/pantry/') ||
    pathname.startsWith('/dishes/')
}

async function putIfFresh(cache, request, response) {
  if (response && response.ok && response.status === 200 && response.type === 'basic') {
    await cache.put(request, response.clone())
  }
  return response
}

async function networkFirst(request, fallbackKey = request) {
  try {
    const response = await fetch(request)
    if (response.ok) {
      const cache = await caches.open(CACHE)
      // 导航请求统一落到 /index.html 一个 key：页面地址带 ?v=...、?from=pwa 时
      // 每次都是新 URL，按原样 put 会让缓存里堆几十份同样的 HTML，白占配额。
      await putIfFresh(cache, request.mode === 'navigate' ? '/index.html' : request, response)
    }
    return response
  } catch {
    return (await caches.match(fallbackKey)) || (await caches.match('/index.html')) || Response.error()
  }
}

async function cacheFirst(request) {
  const hit = await caches.match(request)
  if (hit) return hit
  const response = await fetch(request)
  const cache = await caches.open(CACHE)
  return putIfFresh(cache, request, response)
}

async function fetchAndStore(request) {
  const response = await fetch(request)
  const cache = await caches.open(CACHE)
  return putIfFresh(cache, request, response)
}

function pumpRevalidateQueue() {
  while (revalidateActive < REVALIDATE_WORKERS && revalidateQueue.length) {
    revalidateActive++
    const task = revalidateQueue.shift()
    fetchAndStore(task.request)
      .catch(() => null)
      .finally(() => {
        revalidateActive--
        revalidatePending.delete(task.key)
        task.resolve()
        pumpRevalidateQueue()
      })
  }
}

// 缓存命中时立即返回旧图，但后台校验严格限 2 并发。
// 否则一次打开 237 道菜会排队 237 个校验请求，后面的未缓存图片反而迟迟拿不到连接。
function queueRevalidate(request) {
  const key = request.url
  const pending = revalidatePending.get(key)
  if (pending) return pending
  const promise = new Promise((resolve) => {
    revalidateQueue.push({ request, key, resolve })
    pumpRevalidateQueue()
  })
  revalidatePending.set(key, promise)
  return promise
}

async function staleWhileRevalidate(request, event) {
  const cached = await caches.match(request)
  if (cached) {
    event.waitUntil(queueRevalidate(request))
    return cached
  }
  return (await fetchAndStore(request).catch(() => null)) || Response.error()
}

// 安装时除了固定壳，还要把当前 index.html 引用的主 JS/CSS 一起预缓存。
// 否则会出现这种白屏：导航网络失败 → 回退缓存的 index.html（引用 index-abc.js）
// → 但 index-abc.js 从没被访问过、不在缓存 → 脚本 404 → 页面空白。
async function precacheShell(cache) {
  await cache.addAll(SHELL)
  try {
    const res = await fetch('/index.html', { cache: 'reload' })
    if (!res.ok) return
    const html = await res.clone().text()
    const assets = Array.from(html.matchAll(/(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"/g), (m) => m[1])
    await Promise.all(assets.map((url) => cache.add(url).catch(() => {})))
  } catch { /* 网络异常时保持基础壳，下次 activate 后由 cacheFirst 补齐 */ }
}

self.addEventListener('install', (event) => {
  // 注意：这里不再 skipWaiting()。新版本下载完后进入 waiting，
  // 等页面上的「更新」按钮发来 SKIP_WAITING 才接管，避免无声切换打断正在点菜的人。
  event.waitUntil(caches.open(CACHE).then(precacheShell))
})

// 收到页面「立即接管」指令后，让等待中的新版本生效
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      // 只清自己的旧壳缓存（fm-shell-vN）。缩略图 bundle 用独立缓存 fm-thumbs-vN，
      // 若在这里一并删掉，每次升级都会让 225 张图（约 9MB）全部重下。
      .then((keys) => Promise.all(
        keys.filter((k) => k.startsWith('fm-shell-') && k !== CACHE).map((k) => caches.delete(k)),
      ))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/api/')) return // 数据是实时的，不缓存

  if (req.mode === 'navigate') {
    event.respondWith(networkFirst(req, '/index.html'))
    return
  }

  if (isDishImage(url.pathname)) {
    event.respondWith(staleWhileRevalidate(req, event))
    return
  }

  if (isHashedAsset(url.pathname)) {
    event.respondWith(cacheFirst(req))
    return
  }

  // manifest、图标等固定名称资源需要短周期校验，避免发版后长期命中旧文件。
  // 静态资源失败时只回退自身缓存，绝不能把 index.html 冒充图片或脚本。
  event.respondWith(networkFirst(req))
})
