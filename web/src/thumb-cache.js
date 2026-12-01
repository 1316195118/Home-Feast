import { reactive, ref } from 'vue'

// 缩略图 bundle 独立于壳缓存：壳每次升级（fm-shell-vN）都会清掉旧版本，
// 若缩略图混在里面，225 张图（约 9MB）会被迫全部重下。这里用固定名字，
// 只有主动失效（改图/恢复备份）时才清理。
export const THUMB_CACHE = 'fm-thumbs-v1'

// 缩略图预取后保存为会话内 Blob URL。HTTP 缓存是否复用由浏览器策略决定，
// 而 Blob URL 能被当前页面直接解码，保证连续滚动时不会再次排队等网络。
const blobs = reactive(new Map())
export const thumbCacheEpoch = ref(0)

export function cachedThumb(url) {
  return blobs.get(url) || ''
}

export function cacheThumb(url, blob) {
  if (!url || !blob || blobs.has(url)) return
  blobs.set(url, URL.createObjectURL(blob))
}

export function clearThumbCache() {
  for (const url of blobs.values()) URL.revokeObjectURL(url)
  blobs.clear()
  thumbCacheEpoch.value++
}

export async function invalidateThumbCache() {
  clearThumbCache()
  try {
    if (!('caches' in window)) return
    const cache = await caches.open(THUMB_CACHE)
    const keys = await cache.keys()
    await Promise.all(keys
      .filter((request) => new URL(request.url).pathname.startsWith('/__thumb-bundle/'))
      .map((request) => cache.delete(request)))
  } catch {
    // 浏览器禁用 Cache Storage 时只需清掉当前会话的 Blob。
  }
}
