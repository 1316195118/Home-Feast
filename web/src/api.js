// 轻量接口封装：同源 fetch、统一错误处理、可选访问口令。
import { storageGet, storageSet, storageRemove } from './utils'

const STORAGE_KEY = 'fm.accessCode'
const CLIENT_KEY = 'fm.clientId'

let accessCode = storageGet(localStorage, STORAGE_KEY) || ''
let clientId = storageGet(sessionStorage, CLIENT_KEY) || ''
if (!clientId) {
  clientId = globalThis.crypto?.randomUUID?.()
    || `tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
  storageSet(sessionStorage, CLIENT_KEY, clientId)
}

export function getClientId() {
  return clientId
}

export function setAccessCode(value) {
  accessCode = (value || '').trim()
  if (accessCode) storageSet(localStorage, STORAGE_KEY, accessCode)
  else storageRemove(localStorage, STORAGE_KEY)
}

export function getAccessCode() {
  return accessCode
}

async function request(path, { method = 'GET', body, isForm = false, raw = false, timeout = 20000 } = {}) {
  const headers = {}
  if (accessCode) headers['X-Access-Code'] = accessCode
  // 每个浏览器标签一个 ID：服务端会把写入产生的 SSE 广播发给其他设备，
  // 但不回声给发起者，避免同一次操作再触发一次整页刷新。
  headers['X-Client-ID'] = clientId

  let payload
  if (body !== undefined) {
    if (isForm) {
      payload = body
    } else {
      headers['Content-Type'] = 'application/json'
      payload = JSON.stringify(body)
    }
  }

  // 没有超时的 fetch 在弱网下会挂很久：首屏骨架一直转、按钮一直 loading，
  // 用户看到的就是「卡死」。15~20 秒还没响应就直接报错，让上层出「再试一次」。
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeout)
  let res
  try {
    res = await fetch(path, { method, headers, body: payload, signal: ctrl.signal })
  } catch (err) {
    throw new Error(err && err.name === 'AbortError' ? '请求超时，检查网络后重试' : '连不上服务端')
  } finally {
    clearTimeout(timer)
  }
  if (res.status === 401) {
    window.dispatchEvent(new Event('fm:locked'))
    throw new Error('访问口令不正确')
  }
  if (raw) {
    if (!res.ok) throw new Error(`请求失败 (${res.status})`)
    return res.blob()
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `请求失败 (${res.status})`)
  return data
}

export const api = {
  ping: () => request('/api/ping'),
  config: () => request('/api/config'),
  changelog: () => request('/api/changelog'),
  // 首屏关键请求：15 秒拿不到就报错（骨架已由 boot-guard 兜底），别无限等
  bootstrap: () => request('/api/bootstrap', { timeout: 15000 }),
  plans: () => request('/api/plans'),

  addDish: (dish) => request('/api/dishes', { method: 'POST', body: dish }),
  updateDish: (id, patch) => request(`/api/dishes/${id}`, { method: 'PUT', body: patch }),
  deleteDish: (id) => request(`/api/dishes/${id}`, { method: 'DELETE' }),

  addMember: (member) => request('/api/members', { method: 'POST', body: member }),
  updateMember: (id, patch) => request(`/api/members/${id}`, { method: 'PUT', body: patch }),
  deleteMember: (id) => request(`/api/members/${id}`, { method: 'DELETE' }),
  setMemberPin: (id, body) => request(`/api/members/${id}/pin`, { method: 'POST', body }),
  verifyMemberPin: (id, pin) => request(`/api/members/${id}/verify`, { method: 'POST', body: { pin } }),

  setPlan: (date, patch) => request(`/api/plans/${date}`, { method: 'PUT', body: patch }),
  addOrder: (date, body) => request(`/api/plans/${date}/orders`, { method: 'POST', body }),
  addOrders: (date, body) => request(`/api/plans/${date}/orders/batch`, { method: 'POST', body }),
  setOrdersDone: (date, body) => request(`/api/plans/${date}/orders/batch`, { method: 'PUT', body }),
  toggleOrder: (date, id) => request(`/api/plans/${date}/orders/${id}`, { method: 'PUT' }),
  setOrderMeal: (date, id, meal) => request(`/api/plans/${date}/orders/${id}/meal`, { method: 'PUT', body: { meal } }),
  removeOrder: (date, id) => request(`/api/plans/${date}/orders/${id}`, { method: 'DELETE' }),

  saveSettings: (body) => request('/api/settings', { method: 'PUT', body }),
  setShoppingMarks: (body) => request('/api/shopping/marks', { method: 'POST', body }),
  upload: (form) => request('/api/upload', { method: 'POST', body: form, isForm: true }),
  exportBackup: () => request('/api/backup', { raw: true }),
  exportExcel: () => request('/api/export/excel', { raw: true }),
  listBackups: () => request('/api/backups'),
  runBackupNow: () => request('/api/backups/run', { method: 'POST' }),
  importBackup: (form) => request('/api/backup', { method: 'POST', body: form, isForm: true }),

  // 容器内在线更新
  checkUpdate: () => request('/api/update/check'),
  updateStatus: () => request('/api/update/status'),
  applyUpdate: (body) => request('/api/update/apply', { method: 'POST', body: body || {} }),
  testProxy: (body) => request('/api/update/proxy-test', { method: 'POST', body }),
}
