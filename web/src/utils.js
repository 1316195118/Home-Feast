// 界面共用的小工具，纯函数，方便单独测试。
import DISH_PHOTOS from './dish-photo-map.json'

// 浏览器存储可能被禁用（Safari 隐私模式、企业策略、配额满），裸调用会抛
// SecurityError / QuotaExceededError，在模块顶层或初始化阶段足以让整页白屏。
// 统一走这三个包装：读失败返回空、写失败静默忽略，内存态仍是唯一真相。
export function storageGet(store, key) {
  try { return store.getItem(key) } catch { return null }
}
export function storageSet(store, key, value) {
  try { store.setItem(key, value) } catch { /* 隐私模式 / 配额满时忽略 */ }
}
export function storageRemove(store, key) {
  try { store.removeItem(key) } catch { /* 同上 */ }
}
import { ingredientBaseName, isNonPurchasableIngredient, splitIngredientItems } from './ingredient-utils'

// item 可能是菜品 Dish（字段 image/cuisine），也可能是点菜记录 Order（字段 dishImage/dishCuisine）。
// 传 dishes 时，订单行优先取菜谱里这道菜「当前」的图片，这样改图后今日菜单会同步；
// 菜品被删了就退回点菜时存下的快照，最后才用菜系插画。
// 图片清晰度策略：auto=列表缩略图、详情原图，full=总是原图，thumb=总是缩略图。
// 列表实际显示宽度通常不到 400px，即使局域网也不应一次传输 48 张 1200px 原图。
// 逐道验收过的专属照片随二进制发布，覆盖 /data 里的旧错图或缺图。
// 它们统一是 4:3，并由 install_dish_photos.py 同时生成缩略图。
const CURATED_DISH_PHOTOS = Object.freeze(DISH_PHOTOS)

function dishRecord(item, dishes) {
  if (!item?.dishId || !Array.isArray(dishes)) return null
  return dishes.find((d) => d.id === item.dishId) || null
}

function dishIdentity(item, dishes) {
  const live = dishRecord(item, dishes)
  return live?.name || item?.dishName || item?.name || ''
}

export function isLanHost(host) {
  if (typeof window === 'undefined') return true
  const h = String(host || window.location.hostname || '').toLowerCase()
  if (h === 'localhost' || h === '127.0.0.1' || h === '::1') return true
  const p = h.split('.').map(Number)
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false
  if (p[0] === 10) return true
  if (p[0] === 192 && p[1] === 168) return true
  if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return true
  return false
}

// 返回 ''（原图）或 'thumb'（缩略图），直接给 dishImage 的 size 参数。
// 传入 mode 保证 computed 能追踪设置变化，切换后立即重渲染。
export function imageSize(mode) {
  const m = String(mode || 'auto')
  if (m === 'full') return ''
  return 'thumb'
}

// withThumb 把原图换成缩略图地址；菜系封面本身就是小图，不动。
// 缩略图统一是 JPEG（后端用标准库编码），与原图的扩展名无关。
//
// THUMB_REV 是缩略图规格版本：尺寸或压法一变就 +1。
// 静态缩略图在 /dish-photo 下带一年 immutable 缓存，URL 不变的话
// 浏览器和 Service Worker 会一直用旧图，界面看着「换了但没换」。
const THUMB_REV = '3'
export function withThumb(url) {
  if (url.startsWith('/uploads/')) {
    const rest = url.slice('/uploads/'.length)
    const dot = rest.lastIndexOf('.')
    return `/uploads/thumb/${dot > 0 ? rest.slice(0, dot) : rest}.jpg?v=${THUMB_REV}`
  }
  if (url.startsWith('/dish-photo/') && !url.startsWith('/dish-photo/thumb/')) {
    return `/dish-photo/thumb/${url.slice('/dish-photo/'.length)}?v=${THUMB_REV}`
  }
  return url
}

// size: 'thumb' 用于列表/网格（200~400px 显示），不传则给详情大图
export function dishImage(item, cuisines, dishes, size) {
  let url
  const live = dishRecord(item, dishes)
  const name = live?.name || item?.dishName || item?.name || ''
  const curated = CURATED_DISH_PHOTOS[name]
  if (curated) url = `/dish-photo/${curated}.webp`
  if (!url && live?.image) url = live.image
  if (!url) {
    const snapshot = item?.image || item?.dishImage
    if (snapshot) url = snapshot
  }
  if (!url) {
    const key = item?.cuisine || item?.dishCuisine
    const found = (cuisines || []).find((c) => c.key === key)
    url = found ? found.image : '/dishes/homestyle.webp'
  }
  return size === 'thumb' ? withThumb(url) : url
}

export function hasDishImage(item, dishes) {
  const live = dishRecord(item, dishes)
  const name = live?.name || item?.dishName || item?.name || ''
  return !!(
    CURATED_DISH_PHOTOS[name] ||
    live?.image ||
    item?.image ||
    item?.dishImage
  )
}

export function cuisineName(key, cuisines) {
  const found = cuisines.find((c) => c.key === key)
  return found ? found.name : '家常菜'
}

export function cuisineIcon(key, cuisines) {
  const found = cuisines.find((c) => c.key === key)
  return found ? found.icon : '🍳'
}

// 某个菜系是否被用户隐藏（在「设置 → 菜系显示」里关掉）。
export function isCuisineHidden(key, hidden) {
  return Array.isArray(hidden) && hidden.includes(key)
}

// 同一个菜系共用一张插画时，用稳定的哈希给每道菜一点不同的取景与色调，
// 避免一屏看起来像复制粘贴。取值刻意做小，不改变插画本身的观感。
// 但菜品若有自己的专属配图（逐道写实图），则不做任何扰动——否则每张图的
// 木纹背景会被 hue-rotate/saturate 染成不同色调，整套看起来反而不统一。
export function artStyle(item, dishes) {
  const live = dishRecord(item, dishes)
  const name = live?.name || item?.dishName || item?.name || ''
  const hasOwnImage = !!(
    CURATED_DISH_PHOTOS[name] ||
    item?.image ||
    item?.dishImage ||
    live?.image
  )
  if (hasOwnImage) return {}
  // 订单行优先用菜品 id，保证同一道菜在菜谱和今日菜单里的取景/色调完全一致
  const key = String(item?.dishId || item?.id || item?.dishName || item?.name || '')
  let hash = 0
  for (let i = 0; i < key.length; i++) hash = (hash * 31 + key.charCodeAt(i)) >>> 0
  const positions = ['center 42%', 'center 30%', 'center 56%', 'center 36%', 'center 50%']
  const hue = (hash % 9) - 4
  const saturation = (0.94 + (hash % 5) * 0.03).toFixed(2)
  return {
    objectPosition: positions[hash % positions.length],
    filter: `hue-rotate(${hue}deg) saturate(${saturation})`,
  }
}

export function spicyText(level) {
  return ['不辣', '微辣', '中辣', '特辣'][Math.max(0, Math.min(3, level || 0))]
}

export function pepperText(level) {
  return '🌶️'.repeat(Math.max(0, Math.min(3, level || 0))) || '—'
}

export function friendlyDate(value) {
  const d = new Date(`${value}T00:00:00`)
  if (Number.isNaN(d.getTime())) return value
  const week = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][d.getDay()]
  const month = d.getMonth() + 1
  const date = d.getDate()
  const today = new Date()
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`
  return `${month}月${date}日 ${week}${value === todayStr ? ' · 今天' : ''}`
}

// 分工支持多人：把 id 数组转成「张三、李四」这样的可读文本（超过 2 人只显示首人 + 人数）
export function dutyNames(ids, members, max = 2) {
  const list = (ids || []).map((id) => (members || []).find((m) => m.id === id)).filter(Boolean)
  if (!list.length) return ''
  if (list.length <= max) return list.map((m) => m.name).join('、')
  return `${list[0].name} 等 ${list.length} 人`
}

// 一天里各餐出现过的成员（去重）：历史页与家庭统计按天看人，不细分到餐
// 搜索关键字高亮：把文本按命中段切分，模板里用 <mark> 渲染命中的部分。
// 不用 v-html，保持「前端零危险 HTML 注入」的约定。
export function splitHighlight(text, query) {
  const q = String(query || '').trim().toLowerCase()
  const raw = String(text || '')
  if (!q) return [{ text: raw, hit: false }]
  const out = []
  const lower = raw.toLowerCase()
  let i = 0
  while (i < raw.length) {
    const idx = lower.indexOf(q, i)
    if (idx < 0) { out.push({ text: raw.slice(i), hit: false }); break }
    if (idx > i) out.push({ text: raw.slice(i, idx), hit: false })
    out.push({ text: raw.slice(idx, idx + q.length), hit: true })
    i = idx + q.length
  }
  return out
}

export function dayDutyIds(plan, key) {
  const out = new Set()
  for (const md of Object.values(plan?.mealDuties || {})) {
    for (const id of (md?.[key] || [])) out.add(id)
  }
  for (const id of (plan?.[key] || [])) out.add(id)
  return [...out]
}

export function memberOf(id, members) {
  return members.find((m) => m.id === id) || null
}

export function pickRandom(list, count) {
  const pool = [...list]
  const out = []
  while (pool.length && out.length < count) {
    out.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0])
  }
  return out
}

// 头像按分组展示（人物 / 动物 / 食物 / 兴趣），扁平数组留给随机选头像等旧逻辑复用。
export const avatarGroups = [
  { label: '人物', items: ['👨', '👩', '🧑', '👧', '👦', '👶', '👵', '👴', '🧒', '🧔', '🙂', '😎', '🥸', '🤓', '👩‍🦰', '👨‍🦱'] },
  { label: '动物', items: ['🐱', '🐶', '🦊', '🐻', '🐼', '🐰', '🐷', '🐸', '🐵', '🦁', '🐯', '🐮', '🐔', '🐧', '🦄', '🐙'] },
  { label: '食物', items: ['🍚', '🍜', '🍲', '🍳', '🥟', '🍎', '🍉', '🍰', '🍪', '☕', '🧋', '🍡'] },
  { label: '兴趣', items: ['⚽', '🎮', '🎨', '🎵', '📚', '🚴', '🌻', '✈️', '🧩', '🎯', '🏀', '🎸'] },
]
export const avatarChoices = avatarGroups.flatMap((g) => g.items)
export const colorChoices = ['#c2705a', '#cf9a6b', '#7fa08c', '#8b9bbf', '#b98aa8', '#a89a86']

// 家庭口味避雷：预设一批常见忌口，成员可多选也可自定义
export const avoidChoices = [
  '香菜', '葱', '姜', '蒜', '辣', '花生',
  '海鲜', '牛奶', '鸡蛋', '牛肉', '猪肉', '羊肉',
  '菌菇', '内脏', '芹菜', '胡萝卜',
]

// 一道菜命中了某位成员的哪些避雷项：菜名 / 描述 / 标签 / 配料里出现即算，
// 「辣」额外看辣度字段。返回命中项数组，空数组表示安全。
export function avoidConflicts(dish, member) {
  const avoid = Array.isArray(member?.avoid) ? member.avoid : []
  if (!avoid.length || !dish) return []
  const hay = [dish.name, dish.desc, ...(dish.tags || []), ...(dish.ingredients || [])]
    .filter(Boolean).join(' ')
  return avoid.filter((a) => (a === '辣' ? (dish.spicy || 0) > 0 : hay.includes(a)))
}

// 过敏原是硬条件：返回具体家人和过敏原，供点菜确认、卡片警示和自动菜单排除共用。
export function allergyConflicts(dish, members) {
  if (!dish) return []
  const list = Array.isArray(members) ? members : (members ? [members] : [])
  const hay = [dish.name, dish.desc, ...(dish.tags || []), ...(dish.ingredients || [])]
    .filter(Boolean).join(' ')
  const out = []
  const seen = new Set()
  for (const member of list) {
    for (const allergen of (member?.allergies || [])) {
      const hit = allergen === '辣' ? (dish.spicy || 0) > 0 : hay.includes(allergen)
      const key = `${member?.id || member?.name || ''}:${allergen}`
      if (!hit || seen.has(key)) continue
      seen.add(key)
      out.push({ memberId: member?.id || '', memberName: member?.name || '家人', allergen })
    }
  }
  return out
}

// 购物清单分类：佐料（调味料 / 炝锅辅料）与食材（主料）分开列。
// 用具体词而不是单字「油」「粉」，避免把「油炸花生米」「中筋面粉」误判成佐料。
const SEASONING_WORDS = [
  '盐', '糖', '冰糖', '白糖', '蜂蜜', '醋', '香醋', '生抽', '老抽', '酱油', '豉油', '蚝油',
  '料酒', '黄酒', '食用油', '香油', '辣椒油', '花椒油', '黄油', '番茄酱',
  '蒜', '姜', '葱', '花椒', '胡椒', '五香粉', '椒盐', '干辣椒', '泡椒',
  '豆瓣酱', '豆豉', '火锅底料', '淀粉', '红薯淀粉', '地瓜粉', '味精', '鸡精',
  '芝麻', '熟芝麻', '清水', '温水', '高汤', '开水',
  // HowToCook 精确用量里出现的调味料，确保购物清单分组与「佐料不参与推荐」一致
  '藤椒油', '菜籽油', '植物油', '葱油酱汁', '郫县豆瓣酱', '红油豆瓣酱',
  '白胡椒粉', '花椒粉', '辣椒粉', '鱼露', '芥末', '白醋',
]
// 这些词里虽然带「蒜 / 葱」，但本身是蔬菜主料，优先判为食材
const INGREDIENT_EXCEPTIONS = ['蒜苗', '蒜苔', '蒜薹', '青蒜', '洋葱', '姜母', '姜撞奶']

// 超市区域：按逛超市的动线分组，比「食材/佐料」好用得多。
// 顺序有讲究——调味料优先（葱姜蒜不能算蔬菜），例外词先判（蒜苔、洋葱是菜不是调料）。
const ZONE_STAPLE = ['米', '面', '粉', '馒头', '面包', '年糕', '粉丝', '米线', '河粉', '馄饨皮', '饺子皮', '燕麦', '糯米', '小米', '意面']
const ZONE_SOY = ['豆腐', '豆干', '腐竹', '千张', '豆皮', '油豆腐', '豆泡', '素鸡', '豆花', '内酯豆腐']
const ZONE_MEAT = ['肉', '鸡', '鸭', '鱼', '虾', '蟹', '牛', '羊', '猪', '排骨', '五花', '培根', '香肠',
  '腊肉', '火腿', '蛋', '蛤', '贝', '鱿鱼', '墨鱼', '海参', '黄鳝', '泥鳅', '田螺', '蛏']

export function shoppingZone(name) {
  const n = String(name || '')
  if (INGREDIENT_EXCEPTIONS.some((k) => n.includes(k))) return '蔬果'
  if (SEASONING_WORDS.some((k) => n.includes(k))) return '调味料'
  if (ZONE_SOY.some((k) => n.includes(k))) return '豆制品'
  if (ZONE_STAPLE.some((k) => n.includes(k))) return '主食'
  if (ZONE_MEAT.some((k) => n.includes(k))) return '肉蛋水产'
  return '蔬果'
}

export function shoppingKind(name) {
  const n = String(name || '')
  if (INGREDIENT_EXCEPTIONS.some((k) => n.includes(k))) return '食材'
  return SEASONING_WORDS.some((k) => n.includes(k)) ? '佐料' : '食材'
}

// 购物清单：把今天已点菜品的配料按「第一段食材名」聚合，同名合并并记下来源菜。
// 纯前端计算，不新增后端字段；「盐 少许」「盐 适量」会归成一条「盐」。
// 用量文本形如「鸡腿肉 200g」「番茄 2 个」「盐 少许」，拆成食材名 + 用量。
// 同名食材合并时：能解析成同一单位的数值就累加出总重量/总个数，否则把原文并列。
// 用量单位归一到规范写法，便于同单位累加（不跨数量级换算，保持简单可靠）
const UNIT_NORM = {
  g: 'g', 克: 'g', G: 'g',
  kg: 'kg', 千克: 'kg', 公斤: 'kg',
  ml: 'ml', 毫升: 'ml', ML: 'ml', mL: 'ml',
  l: 'l', 升: 'l', L: 'l',
  个: '个', 只: '个', 枚: '个', 颗: '个', 粒: '个',
  根: '根', 条: '根',
  片: '片', 块: '块', 瓣: '瓣', 段: '段', 把: '把',
  朵: '朵', 株: '株', 张: '张', 盒: '盒', 袋: '袋',
  碗: '碗', 碟: '碟', 瓶: '瓶', 包: '包',
  勺: '勺', 汤匙: '勺', 茶匙: '勺', 小勺: '勺', 大勺: '勺',
  罐: '罐', 支: '支', 杯: '杯', 斤: '斤', 两: '两',
}
export function normalizeIngredient(name) {
  return ingredientBaseName(name)
}

export function dishServings(dish) {
  const n = Number(dish?.servings)
  return Number.isFinite(n) && n >= 1 && n <= 20 ? n : 2
}

function scaleNumeric(raw, factor) {
  const s = String(raw || '')
  return s.replace(/(\d+(?:\.\d+)?)(?:\s*[~～—–]\s*(\d+(?:\.\d+)?))?/g, (_, a, b) => {
    const scale = (v) => {
      const n = Number(v) * factor
      return String(Number.isInteger(n) ? n : Number(n.toFixed(2)))
    }
    return b ? `${scale(a)}~${scale(b)}` : scale(a)
  })
}

// 菜谱配料按「当前份数 / 菜谱基准份数」缩放，保持 g、ml、个等单位不变。
export function scaleIngredient(raw, factor = 1) {
  const text = String(raw || '').trim()
  if (!text || !Number.isFinite(factor) || Math.abs(factor - 1) < 0.001) return text
  const bits = text.split(/\s+/)
  if (bits.length < 2) return text
  return `${bits[0]} ${scaleNumeric(bits.slice(1).join(' '), factor)}`
}

export function scaleIngredients(items, factor = 1) {
  return (items || []).map((item) => scaleIngredient(item, factor))
}
// 解析用量：「300g」「2 个」「2~3个」都能识别；范围量取上限；
// 不能识别为「数字 + 已知单位」（如「少许」「适量」）返回 null，由调用方当原文处理。
function parseAmount(raw) {
  const s = String(raw || '')
    .replace(/\s+/g, '')
    .replace(/(\d)[—–-](\d)/g, '$1~$2')
    .replace(/[～]/g, '~')
  if (!s) return null
  let numStr, rest
  const range = s.match(/^([0-9.]+)~([0-9.]+)(.+)$/)
  if (range) { numStr = range[2]; rest = range[3] }       // 2~3个 → 取上限 3个
  else {
    const m = s.match(/^([0-9.]+)(.+)$/)
    if (!m) return null
    numStr = m[1]; rest = m[2]
  }
  if (!(rest in UNIT_NORM)) return null
  return { n: Number(numStr), unit: UNIT_NORM[rest] }
}
// 同食材多来源用量：可识别的同单位数值相加（如 300g + 200g = 500g），
// 不同单位或「少许」之类的文字各自并列，绝不臆造换算。
function formatAmounts(list) {
  const uniq = [...new Set((list || []).map((x) => String(x).trim()).filter(Boolean))]
  if (!uniq.length) return ''
  if (uniq.length === 1) return uniq[0]                  // 单一来源照抄原用量
  const parsed = uniq.map(parseAmount)
  const byUnit = {}
  parsed.forEach((p) => { if (p) (byUnit[p.unit] ||= []).push(p.n) })
  const parts = []
  for (const [u, ns] of Object.entries(byUnit)) {
    const sum = ns.reduce((a, b) => a + b, 0)
    parts.push(`${Number.isInteger(sum) ? sum : Number(sum.toFixed(1))}${u}`)
  }
  for (let i = 0; i < uniq.length; i++) {
    if (!parsed[i] && !parts.includes(uniq[i])) parts.push(uniq[i])  // 少许 / 适量
  }
  return parts.join(' + ')
}

const UNIT_FACTOR = {
  g: { kind: 'mass', factor: 1 },
  kg: { kind: 'mass', factor: 1000 },
  ml: { kind: 'volume', factor: 1 },
  l: { kind: 'volume', factor: 1000 },
}

function stockInUnit(quantity, fromUnit, toUnit) {
  if (fromUnit === toUnit) return quantity
  const from = UNIT_FACTOR[fromUnit]
  const to = UNIT_FACTOR[toUnit]
  if (!from || !to || from.kind !== to.kind) return null
  return (quantity * from.factor) / to.factor
}

// 用量精确且单位一致时，从采购需求里扣除冰箱库存；无法可靠换算的量保持原样，绝不猜。
export function applyPantryStock(list, stockMap = {}) {
  return (list || []).map((item) => {
    const stock = stockMap?.[item.text] || null
    const qty = Number(stock?.quantity) || 0
    if (!stock || qty <= 0 || !stock.unit || !Array.isArray(item.amounts)) {
      return { ...item, pantryStock: stock || null, pantryCovered: false }
    }
    const totals = new Map()
    const raw = []
    for (const amount of item.amounts) {
      const parsed = parseAmount(amount)
      if (!parsed) { raw.push(amount); continue }
      totals.set(parsed.unit, (totals.get(parsed.unit) || 0) + parsed.n)
    }
    let remainingStock = qty
    let deducted = false
    for (const [unit, amount] of totals) {
      const stockAmount = stockInUnit(remainingStock, stock.unit, unit)
      if (stockAmount == null || stockAmount <= 0) continue
      const used = Math.min(amount, stockAmount)
      const left = Number((amount - used).toFixed(2))
      if (used > 0) deducted = true
      if (left > 0) totals.set(unit, left)
      else totals.delete(unit)
      remainingStock = Math.max(0, remainingStock - stockInUnit(used, unit, stock.unit))
    }
    const parts = [...totals].map(([unit, amount]) => `${Number.isInteger(amount) ? amount : Number(amount.toFixed(2))}${unit}`)
    const amount = [...parts, ...raw].join(' + ')
    return {
      ...item,
      amount,
      pantryStock: stock,
      pantryCovered: deducted && !amount,
      pantryDeducted: deducted,
    }
  })
}

export function pantryExpiry(stock, today = new Date()) {
  const expires = String(stock?.expires || '')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(expires)) return null
  const day = String(today).slice(0, 10)
  const base = /^\d{4}-\d{2}-\d{2}$/.test(day)
    ? new Date(`${day}T12:00:00`)
    : new Date(today)
  const end = new Date(`${expires}T12:00:00`)
  const days = Math.ceil((end - base) / 86400000)
  return { days, status: days < 0 ? 'expired' : days <= 2 ? 'urgent' : days <= 5 ? 'soon' : 'fresh' }
}

export function shoppingList(orders, dishes) {
  const map = new Map()
  const byId = new Map((dishes || []).map((d) => [d.id, d]))
  for (const o of orders || []) {
    const d = byId.get(o.dishId)
    if (!d) continue
    for (const raw of splitIngredientItems(d.ingredients || [])) {
      const text = String(raw).trim()
      if (!text) continue
      const bits = text.split(/\s+/)
      const key = normalizeIngredient(bits[0]) || text
      // 清水、冰水、葱姜水等是烹饪介质，不是要去超市购买的东西。
      if (isNonPurchasableIngredient(key)) continue
      if (!map.has(key)) map.set(key, { text: key, kind: shoppingKind(key), zone: shoppingZone(key), count: 0, from: [], amounts: [] })
      const item = map.get(key)
      item.count++
      const amount = bits.slice(1).join(' ').trim()
      if (amount && !item.amounts.includes(amount)) item.amounts.push(amount)
      if (!item.from.includes(d.name)) item.from.push(d.name)
    }
  }
  return [...map.values()].map((x) => ({ ...x, amount: formatAmounts(x.amounts) })).sort((a, b) =>
    a.kind === b.kind ? a.text.localeCompare(b.text, 'zh') : (a.kind === '食材' ? -1 : 1))
}

// 按「食材 / 佐料」两组输出，供清单面板分节显示
export function shoppingGroups(list) {
  const zones = [
    { key: '蔬果', icon: '🥬' },
    { key: '肉蛋水产', icon: '🥩' },
    { key: '豆制品', icon: '🫘' },
    { key: '主食', icon: '🍚' },
    { key: '调味料', icon: '🧂' },
  ]
  return zones
    .map((z) => ({ ...z, items: (list || []).filter((x) => x.zone === z.key) }))
    .filter((g) => g.items.length)
}

// ---------- 配餐分类：荤 / 素 / 汤 / 主食 / 甜品 ----------
// 判定顺序刻意如此：先主食（汤面也归主食，避免一餐两道主食），再汤，再素/荤。
// 标签（dish.tags）是人工维护的，优先采信；没有标签信息时再看配料里的肉类关键词。
const STAPLE_WORDS = ['饭', '面', '粉', '粥', '饺', '包', '饼', '馍', '馒头', '意面', '米线', '河粉', '馄饨', '烧麦', '汤圆', '年糕', '披萨', '匹萨']
const SOUP_WORDS = ['汤', '羹', '煲']
// 明确的荤料词：可出现在菜名或配料里。特意不含单字「鸡/鸭/鱼/牛」，
// 否则「鸡蛋」「鱼香茄子」「牛奶」会被误判成荤。
const MEAT_STRONG = [
  '肉', '排骨', '五花', '里脊', '培根', '香肠', '腊肠', '火腿', '腊肉', '毛肚', '牛腩', '肥肠',
  '猪蹄', '鸡腿', '鸡翅', '鸡胸', '鸡丁', '鸡块', '鸡肉', '烤鸭', '鸭腿', '鸭肉', '盐水鸭',
  '鱼片', '鱼块', '鲈鱼', '草鱼', '黄鱼', '带鱼', '鲫鱼', '鲳鱼', '虾仁', '虾', '蟹', '蛤', '蚝',
  '鱿鱼', '海参', '鲍鱼', '鳝', '牛腱', '牛肚', '猪肝', '腰花', '肉丸', '午餐肉', '鸭血',
  '干贝', '扇贝', '蛏', '螺', // 海鲜类，避免像「扳指干贝」被「素菜」标签误判
]
// 菜名本身就是荤菜（单字「鸡/鸭」只在完整菜名里采信）
const MEAT_NAME = ['扒鸡', '烧鸡', '白切鸡', '口水鸡', '辣子鸡', '三杯鸡', '大盘鸡', '盐焗鸡', '香菇滑鸡', '啤酒鸭', '姜母鸭', '烤鱼', '水煮鱼', '酸菜鱼', '松鼠鱼', '剁椒鱼头', '清蒸鱼']
// 甜品 / 饮品 / 早餐杯：不参与正餐配菜，直接排除
const DESSERT_NAME = ['酸奶', '奶昔', '燕麦杯', '水果杯', '豆浆', '果汁', '咖啡', '奶茶', '布丁', '双皮奶', '蛋糕', '糖水', '冰淇淋', '西米露', '银耳羹']
// 调味词先剔除再判荤素：否则「蚝油」→蚝、「虾皮」→虾、「蟹味菇」→蟹 会把素菜误判成荤
const NON_MEAT = ['蚝油', '虾皮', '蟹味菇', '鱼露', '鸡精', '鸡粉', '鲍汁', '牛油', '猪油', '鸡油', '瑶柱', '虾酱', '鱼香']
const stripNonMeat = (s) => NON_MEAT.reduce((acc, w) => acc.split(w).join(''), s)

export function classifyDish(dish, ingredients = null) {
  const tags = (dish?.tags || []).map(String)
  const name = String(dish?.name || '')
  const hasTag = (keys) => keys.some((k) => tags.some((x) => x.includes(k)))
  if (hasTag(['甜品']) || DESSERT_NAME.some((w) => name.includes(w))) return 'dessert'
  // 主食优先：汤面（沙茶面/番茄鸡蛋面）也归主食，避免一餐两道主食
  if (hasTag(['主食', '面食', '汤面', '炒饭', '意面', '点心']) || STAPLE_WORDS.some((w) => name.includes(w))) return 'staple'
  // 汤在荤之前：让「冬瓜排骨汤」归汤而不是荤菜
  if (hasTag(['汤菜']) || SOUP_WORDS.some((w) => name.includes(w))) return 'soup'
  // 明确的荤料/荤菜名优先于「素菜」标签（修「扳指干贝」这类误标）
  const ings = Array.isArray(ingredients) ? ingredients : (dish?.ingredients || [])
  const text = stripNonMeat(`${name} ${ings.join(' ')}`)
  if (MEAT_STRONG.some((w) => text.includes(w)) || MEAT_NAME.some((w) => name.includes(w)) || hasTag(['荤菜', '硬菜', '海鲜', '腊味'])) return 'meat'
  if (hasTag(['素菜'])) return 'veg'
  return 'veg'
}

// ---------- 一周菜单：按人数配出「荤 + 素 + 汤（+ 主食）」，整周不重样 ----------
// 人数 → 结构：2人 1荤1素；3人 +1汤；4人 2荤1素1汤；5人 2荤2素1汤；6人再加1主食。
// 排序/取舍复用 smartSuggest 的季节、冰箱、口味避雷、近 7 天降权打分。
export function planWeekMenu(dishes, opts = {}) {
  const {
    people = 3, days = 7, today = '', salt = 0,
    ingredientsOf = null, ...suggestOpts
  } = opts
  const ingsOf = (d) => (typeof ingredientsOf === 'function' ? ingredientsOf(d) : (d?.ingredients || []))
  const buckets = { meat: [], veg: [], soup: [], staple: [] }
  for (const d of dishes || []) {
    const kind = classifyDish(d, ingsOf(d))
    if (buckets[kind]) buckets[kind].push(d)
  }
  const soupN = people >= 3 ? 1 : 0
  const stapleN = people >= 6 ? 1 : 0
  const rest = Math.max(1, people - soupN - stapleN)
  const meatN = Math.max(1, Math.ceil(rest / 2))
  const vegN = Math.max(0, rest - meatN)
  const base = today ? new Date(`${today}T12:00:00`) : new Date()
  const used = new Set()
  const out = []
  const p2 = (n) => String(n).padStart(2, '0')
  for (let i = 0; i < days; i++) {
    const dt = new Date(base)
    dt.setDate(base.getDate() + i)
    const date = `${dt.getFullYear()}-${p2(dt.getMonth() + 1)}-${p2(dt.getDate())}`
    const pick = (kind, n) => {
      if (!n) return []
      let pool = buckets[kind].filter((d) => !used.has(d.id))
      if (pool.length < n) pool = buckets[kind].slice() // 该类菜不够时兜底，允许跨周重复
      if (!pool.length) return []
      const chosen = smartSuggest(pool, {
        today: date, limit: n, salt: salt + i * 17 + kind.length * 3, ingredientsOf, ...suggestOpts,
      }).map((x) => x.dish)
      for (const d of chosen) used.add(d.id)
      return chosen
    }
    out.push({
      date,
      label: `${dt.getMonth() + 1}/${dt.getDate()}`,
      weekday: ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][dt.getDay()],
      dishes: [
        ...pick('meat', meatN),
        ...pick('veg', vegN),
        ...pick('soup', soupN),
        ...pick('staple', stapleN),
      ],
    })
  }
  return out
}

// 用餐时段预设图标：点一下就选，仍可在面板底部的输入框里自定义
export const mealIconChoices = [
  '🌅', '☀️', '🌙', '🍽️', '🥐', '🍚',
  '🍜', '🍲', '🥣', '🍰', '☕', '🍵',
  '🌆', '🌃', '⏰', '🕐', '🥗', '🍱',
  '🍳', '🥪', '🍡', '🧋', '🌄', '🍎',
]

// 默认三餐，与后端 store.DefaultMeals() 一致，仅作兜底。
// 运行时一律以 bootstrap 下发的 state.meals 为准（用户可在设置里自定义名字和时间）。
export const DEFAULT_MEALS = [
  { key: 'breakfast', label: '早餐', icon: '🌅', end: '10:00' },
  { key: 'lunch', label: '午餐', icon: '☀️', end: '15:00' },
  { key: 'dinner', label: '晚餐', icon: '🌙', end: '23:00' },
]

// "HH:MM" -> 从 0 点起的分钟数（0..1440），非法返回 -1
export function mealEndMinutes(end) {
  const p = String(end || '').split(':')
  if (p.length !== 2 || p[0] === '' || p[1] === '') return -1
  const h = Number(p[0]); const m = Number(p[1])
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 24 || m < 0 || m > 59) return -1
  if (h === 24 && m !== 0) return -1
  return h * 60 + m
}

// 统一拿一份可用配置：空/非法回退默认，并按结束时刻升序排列
export function normalizeMeals(meals) {
  const list = (Array.isArray(meals) ? meals : []).filter(
    (m) => m && m.key && mealEndMinutes(m.end) >= 0,
  )
  if (!list.length) return DEFAULT_MEALS
  return list.slice().sort((a, b) => mealEndMinutes(a.end) - mealEndMinutes(b.end))
}

// now 可传 Date、时间戳或省略；传 state.now 让模板随时间 tick 重算
function toDate(now) {
  if (now instanceof Date) return now
  if (typeof now === 'number') return new Date(now)
  return new Date()
}

export function currentMeal(now = new Date(), meals) {
  const list = normalizeMeals(meals)
  const d = toDate(now)
  const cur = d.getHours() * 60 + d.getMinutes()
  for (const m of list) {
    if (cur < mealEndMinutes(m.end)) return m.key
  }
  return list[list.length - 1]?.key || ''
}

export function mealOf(key, meals) {
  return normalizeMeals(meals).find((x) => x.key === key) || null
}

// 该餐是否已过饭点（到了自定义结束时刻就视为可自动收起）
export function isMealExpired(meal, now = new Date(), meals) {
  const m = mealOf(meal, meals)
  if (!m) return false
  const d = toDate(now)
  return d.getHours() * 60 + d.getMinutes() >= mealEndMinutes(m.end)
}

// ---------- 第二批：每周排班 / 智能推荐 ----------
export const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
// 冰箱食材预设：预设项使用随二进制分发的真实食材照片；自定义食材由
// PantryImage 自动回退到原来的 emoji / CSS 造型，不影响离线使用。
export const pantryGroups = [
  {
    key: 'meat', label: '🥩 肉禽', tint: '#f6ded8',
    items: ['猪肉', '五花肉', '排骨', '牛肉', '牛腩', '鸡胸肉', '鸡腿肉', '鸡腿', '鸡翅', '鸡蛋', '培根', '香肠', '午餐肉', '火腿', '羊肉', '鸭肉'],
  },
  {
    key: 'seafood', label: '🦐 水产', tint: '#dcebf0',
    items: ['虾', '虾仁', '鲈鱼', '鲤鱼', '鲫鱼', '草鱼', '鱼头', '带鱼', '三文鱼', '鳕鱼', '黄鱼', '鱿鱼', '花甲', '扇贝', '生蚝', '海带'],
  },
  {
    key: 'veg', label: '🥬 蔬菜', tint: '#dcecd3',
    items: ['番茄', '土豆', '青椒', '黄瓜', '白菜', '菠菜', '茄子', '西兰花', '胡萝卜', '洋葱', '芹菜', '生菜', '上海青', '豆角', '四季豆', '莴笋', '冬瓜', '南瓜', '玉米', '西葫芦', '苦瓜', '山药', '莲藕', '韭菜', '豆芽', '娃娃菜', '青豆', '芦笋', '香菜', '青蒜', '葱', '蒜', '姜'],
  },
  {
    key: 'mushroom', label: '🍄 菌菇豆制品', tint: '#e8e1d1',
    items: ['香菇', '金针菇', '平菇', '杏鲍菇', '茶树菇', '木耳', '豆腐', '豆干', '腐竹', '百叶', '豆皮', '黄豆', '毛豆'],
  },
  {
    key: 'staple', label: '🍚 主食', tint: '#f3e7cc',
    items: ['米饭', '面条', '挂面', '馒头', '饺子皮', '面粉', '糯米', '年糕', '粉丝', '面包', '油面筋', '春卷皮'],
  },
  {
    key: 'fruit', label: '🍎 水果', tint: '#f7dfd8',
    items: ['苹果', '香蕉', '柠檬', '菠萝', '梨', '橙子', '桃子', '葡萄', '草莓', '西瓜'],
  },
  {
    key: 'dairy', label: '🥛 蛋奶', tint: '#f5ecd9',
    items: ['牛奶', '酸奶', '黄油', '奶酪', '咸鸭蛋', '豆浆'],
  },
]

// 展开成扁平预设（每项带 group），兼容 pantryVisual / pantryPresets 的既有调用。
const ICONS = {
  猪肉: '🥩', 五花肉: '🥓', 排骨: '🍖', 牛肉: '🥩', 牛腩: '🥩', 鸡胸肉: '🍗', 鸡腿肉: '🍗',
  鸡翅: '🍗', 鸡腿: '🍗', 鸡蛋: '🥚', 培根: '🥓', 香肠: '🌭', 羊肉: '🍖', 鸭肉: '🦆',
  午餐肉: '🥫', 火腿: '🍖',
  虾: '🦐', 虾仁: '🦐', 鲈鱼: '🐟', 鲤鱼: '🐟', 鲫鱼: '🐟', 草鱼: '🐟', 鱼头: '🐟',
  带鱼: '🐟', 三文鱼: '🐟', 鳕鱼: '🐟', 黄鱼: '🐟', 鱿鱼: '🦑',
  花甲: '🐚', 扇贝: '🐚', 生蚝: '🦪', 海带: '🌿',
  番茄: '🍅', 土豆: '🥔', 青椒: '🫑', 黄瓜: '🥒', 白菜: '🥬', 菠菜: '🥬', 茄子: '🍆',
  西兰花: '🥦', 胡萝卜: '🥕', 洋葱: '🧅', 芹菜: '🥬', 生菜: '🥬', 上海青: '🥬',
  豆角: '🫛', 四季豆: '🫛', 莴笋: '🥬', 冬瓜: '🥒', 南瓜: '🎃', 玉米: '🌽',
  西葫芦: '🥒', 苦瓜: '🥒', 山药: '🥔', 莲藕: '🪷', 韭菜: '🌿', 豆芽: '🌱',
  娃娃菜: '🥬', 青豆: '🫛', 芦笋: '🌱', 香菜: '🌿', 青蒜: '🌿',
  香菇: '🍄', 金针菇: '🍄', 平菇: '🍄', 木耳: '🍄', 豆腐: '🧈', 豆干: '🧈', 腐竹: '🧈',
  杏鲍菇: '🍄', 茶树菇: '🍄', 百叶: '🧈', 豆皮: '🧈',
  黄豆: '🫘', 毛豆: '🫛', 葱: '🌿', 蒜: '🧄', 姜: '🫚',
  米饭: '🍚', 面条: '🍜', 挂面: '🍜', 馒头: '🥟', 饺子皮: '🥟', 面粉: '🌾', 糯米: '🌾',
  年糕: '🍡', 粉丝: '🍜', 面包: '🍞', 油面筋: '🟡', 春卷皮: '🥟',
  苹果: '🍎', 香蕉: '🍌', 柠檬: '🍋', 菠萝: '🍍', 梨: '🍐', 橙子: '🍊',
  桃子: '🍑', 葡萄: '🍇', 草莓: '🍓', 西瓜: '🍉',
  牛奶: '🥛', 酸奶: '🥛', 黄油: '🧈', 奶酪: '🧀', 咸鸭蛋: '🥚', 豆浆: '🥛',
}
export const pantryPresets = pantryGroups.flatMap((g) =>
  [...new Set(g.items)].map((name) => ({ name, icon: ICONS[name] || '🥗', tint: g.tint, group: g.key })),
)
const PANTRY_TINTS = ['#f3e2c9', '#dfe9d2', '#f5d9d0', '#e5e0ef', '#f7e8c6', '#d9e7e6']
// 食材立体造型表（冰箱与搜索卡片共用，保证两处视觉一致）
const FOOD_SHAPES = {
  番茄: ['sphere', '#e04434'], 苹果: ['sphere', '#d23b32'], 橙子: ['sphere', '#ed9121'],
  土豆: ['sphere', '#c8a165'], 柠檬: ['sphere', '#e8cf3b'], 梨: ['sphere', '#c8cf5e'],
  胡萝卜: ['cone', '#e2761f'], 白萝卜: ['cone', '#e8e6d8'],
  黄瓜: ['long', '#4e9b47'], 茄子: ['long', '#6b3f86'], 玉米: ['long', '#e5bb34'], 莴笋: ['long', '#7fae52'], 冬瓜: ['long', '#b7cf9a'],
  白菜: ['leafy', '#8dc45a'], 菠菜: ['leafy', '#3f8f3a'], 生菜: ['leafy', '#82ba4c'], 上海青: ['leafy', '#5a9e42'],
  芹菜: ['leafy', '#6fae52'], 青蒜: ['leafy', '#6aa347'], 葱: ['leafy', '#79ad4a'],
  鸡蛋: ['egg', '#f0e2c4'], 咸鸭蛋: ['egg', '#e6d5b4'],
  鲈鱼: ['fish', '#7fa9bd'], 鲤鱼: ['fish', '#b98a5e'], 带鱼: ['fish', '#a9bcc4'], 三文鱼: ['fish', '#e88a63'], 鱿鱼: ['fish', '#d8b4a0'],
  虾: ['shrimp', '#f08a6a'], 虾仁: ['shrimp', '#f0a088'],
  猪肉: ['meat', '#d9665c'], 五花肉: ['meat', '#e08a7c'], 排骨: ['meat', '#c25a50'], 牛肉: ['meat', '#a63c35'],
  牛腩: ['meat', '#9c3a32'], 鸡胸肉: ['meat', '#e0b49c'], 鸡腿肉: ['meat', '#d59a78'], 鸡翅: ['meat', '#dc9d63'],
  羊肉: ['meat', '#b8534a'], 培根: ['meat', '#c85b4e'], 香肠: ['meat', '#c34a3f'],
  香菇: ['mushroom', '#9c7b58'], 金针菇: ['mushroom', '#dcc98c'], 平菇: ['mushroom', '#bba98c'], 木耳: ['mushroom', '#5c4a44'],
  牛奶: ['carton', '#cfe0e6'], 酸奶: ['carton', '#e8e0d0'], 黄油: ['carton', '#f0d878'], 奶酪: ['carton', '#eec84f'],
  米饭: ['bowl', '#f2ece0'], 面条: ['bowl', '#e8d9a8'], 挂面: ['bowl', '#e2d0a0'], 馒头: ['bowl', '#f4ece0'],
  饺子皮: ['bowl', '#efe6d4'], 面粉: ['bowl', '#f0eadc'], 年糕: ['bowl', '#f2ebe0'], 粉丝: ['bowl', '#e6dfcf'], 面包: ['bowl', '#d1a15e'],
  黄豆: ['beans', '#d8bc4e'], 毛豆: ['beans', '#8fbb52'], 豆角: ['beans', '#6aa347'],
  花甲: ['shell', '#c8b89a'], 生蚝: ['shell', '#b0a898'], 海带: ['kelp', '#4a7a52'],
  青椒: ['pepper', '#5aa63c'], 西兰花: ['broccoli', '#4d8f3a'], 洋葱: ['onion', '#c8a0c0'],
  南瓜: ['pumpkin', '#e08a2c'], 姜: ['ginger', '#d8b878'],
  豆腐: ['tofu', '#f2efe4'], 豆干: ['tofu', '#d8b888'], 腐竹: ['stick', '#e8cc88'],
  香蕉: ['banana', '#e8c84a'], 菠萝: ['pineapple', '#e0b44a'],
  鸡腿: ['meat', '#d59a78'], 鸭肉: ['meat', '#b96f5a'], 午餐肉: ['cube', '#d67c70'], 火腿: ['meat', '#bb5b4e'],
  鲫鱼: ['fish', '#9eb7bb'], 草鱼: ['fish', '#8ca8a4'], 鱼头: ['fish', '#93aeb2'], 鳕鱼: ['fish', '#e7e3d6'], 黄鱼: ['fish', '#d9b759'],
  扇贝: ['shell', '#d6c6a6'], 四季豆: ['beans', '#5f9a45'], 西葫芦: ['long', '#79aa55'], 苦瓜: ['long', '#77a34d'],
  山药: ['stick', '#d8c4a0'], 莲藕: ['stick', '#e2c89d'], 韭菜: ['leafy', '#438d3d'], 豆芽: ['beans', '#ded8b4'],
  娃娃菜: ['leafy', '#a5c76b'], 青豆: ['beans', '#75a94c'], 芦笋: ['stick', '#6c9c48'], 香菜: ['leafy', '#4b963e'],
  杏鲍菇: ['mushroom', '#d7c4a8'], 茶树菇: ['mushroom', '#8e6848'], 百叶: ['tofu', '#e1d5b8'], 豆皮: ['tofu', '#e5ca82'],
  糯米: ['beans', '#e7dfcb'], 油面筋: ['sphere', '#d9a75e'], 春卷皮: ['bowl', '#f0e4c8'],
  桃子: ['sphere', '#e88d84'], 葡萄: ['beans', '#704c83'], 草莓: ['cone', '#d84343'], 西瓜: ['long', '#d84c47'],
  豆浆: ['carton', '#e8ddc6'],
}
export function foodShape(name) {
  const hit = FOOD_SHAPES[name]
  if (hit) return { kind: hit[0], color: hit[1] }
  const v = pantryVisual(name)
  return { kind: 'cube', color: v.tint || '#d8c8b0' }
}

export function pantryVisual(name) {
  const hit = pantryPresets.find((p) => p.name === name)
  if (hit) return hit
  let h = 0
  for (const ch of String(name || '')) h = (h * 31 + ch.codePointAt(0)) >>> 0
  return { name, icon: '🥗', tint: PANTRY_TINTS[h % PANTRY_TINTS.length] }
}

// 取某天的排班；date 是 "YYYY-MM-DD"，用中午构造避免本地时区把日期挪到前一天。
export function rosterForDate(roster, date) {
  if (!roster?.enabled || !date) return null
  const d = new Date(`${date}T12:00:00`)
  if (Number.isNaN(d.getTime())) return null
  const day = roster.days?.[String(d.getDay())]
  if (!day || (!day.chefId && !day.washId)) return null
  return day
}

function monthOf(dateLike) {
  if (!dateLike) return new Date().getMonth() + 1
  if (typeof dateLike === 'string') {
    const m = Number(dateLike.slice(5, 7))
    if (m >= 1 && m <= 12) return m
  }
  const d = dateLike instanceof Date ? dateLike : new Date(dateLike)
  return Number.isNaN(d.getTime()) ? new Date().getMonth() + 1 : d.getMonth() + 1
}

// 季节偏好：只影响推荐排序，不硬性屏蔽任何菜（家里想吃什么还是家里说了算）。
export function seasonOf(dateLike) {
  const m = monthOf(dateLike)
  if (m >= 3 && m <= 5) return { key: 'spring', label: '春', hint: '清爽时令', likes: ['cold', 'zhejiang', 'jiangsu', 'cantonese'], dislikes: ['sichuan', 'hunan'] }
  if (m >= 6 && m <= 8) return { key: 'summer', label: '夏', hint: '清爽开胃', likes: ['cold', 'soup', 'zhejiang', 'cantonese'], dislikes: ['anhui', 'hunan'] }
  if (m >= 9 && m <= 11) return { key: 'autumn', label: '秋', hint: '温补滋润', likes: ['soup', 'fujian', 'staple', 'homestyle'], dislikes: ['cold'] }
  return { key: 'winter', label: '冬', hint: '热乎下饭', likes: ['soup', 'sichuan', 'hunan', 'homestyle', 'staple'], dislikes: ['cold', 'dessert'] }
}

// 冰箱食材命中：只统计主料（食材），佐料（盐 / 油 / 葱蒜 / 酱油…）一律不参与，
// 否则「有盐有葱」会把几乎每道菜都算成「冰箱里有」，推荐就失去意义。
// 菜谱筛选与今日页智能推荐共用这一套规则，勾选变化后两处一起实时重排。
export function pantryMatches(dish, pantry, ingredientsOf = null) {
  const pan = (Array.isArray(pantry) ? pantry : [])
    .map((x) => String(x).trim()).filter(Boolean)
    .filter((p) => shoppingKind(p) !== '佐料')
  if (!pan.length || !dish) return { hits: [], count: 0 }
  const ings = typeof ingredientsOf === 'function' ? ingredientsOf(dish) : (dish.ingredients || [])
  const mainOnly = (Array.isArray(ings) ? ings : [])
    .filter(Boolean)
    .filter((i) => shoppingKind(String(i).split(/\s+/)[0]) !== '佐料')
    .join(' ')
  const hits = pan.filter((p) => mainOnly.includes(p))
  return { hits, count: hits.length }
}

function tinyHash(s) {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return (h >>> 0) / 4294967295
}

// 确定性随机数：同样的 seed 永远产出同样的序列。
// 用来让「换一批」(salt 变化) 结果会变、但同一 salt 下刷新页面不乱跳。
function mulberry32(seed) {
  let a = seed >>> 0
  return function () {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// 在候选里按分数做「带温度的加权随机」抽 limit 个（不重复）：
// 分数越高的菜越容易被选中，但相近分数的菜之间会真正随机轮换，
// 让「换一批」能跳出固定的 Top-N，又不把好菜完全埋没。
function pickWeighted(pool, limit, salt) {
  const n = pool.length
  if (n <= limit) return pool.slice()
  const rng = mulberry32((salt >>> 0) ^ 0x9e3779b9)
  const maxS = pool[0].score
  const T = 3 // 温度：越大越随机、越小越偏高分
  const weights = pool.map((p) => Math.exp((p.score - maxS) / T))
  const chosen = []
  const avail = pool.map((_, i) => i)
  const usedCuisines = new Set()
  while (chosen.length < limit && avail.length) {
    // 优先从没出现过的菜系里抽；某菜系被抽过就降权但不完全禁止，
    // 避免菜系太少时凑不够 limit（例如只显示一个菜系的情况）。
    const fresh = avail.filter((i) => !usedCuisines.has(pool[i].dish.cuisine))
    const candidates = fresh.length ? fresh : avail
    const ws = candidates.map((i) => weights[i] * (fresh.length ? 1 : 0.25))
    const sum = ws.reduce((a, b) => a + b, 0)
    let r = rng() * sum
    let at = 0
    for (; at < ws.length - 1; at++) {
      r -= ws[at]
      if (r <= 0) break
    }
    const pickedIdx = candidates[at]
    usedCuisines.add(pool[pickedIdx].dish.cuisine)
    chosen.push(pool[pickedIdx])
    avail.splice(avail.indexOf(pickedIdx), 1)
  }
  return chosen
}

// 本地规则推荐，不接外部 LLM：季节 + 冰箱食材 + 口味避雷 + 耗时 + 收藏。
// salt 变化可以「换一批」，但同一盐值下结果稳定，刷新页面不会乱跳。
export function smartSuggest(dishes, opts = {}) {
  const {
    today = '', pantry = [], member = null, hiddenCuisines = [],
    orders = [], excludeIds = [], recentIds = [], limit = 3, salt = 0,
    ingredientsOf = null, meal = '', balance = null, members = null,
    expiringPantry = [],
  } = opts
  const season = seasonOf(today)
  const picked = new Set([...(orders || []).map((o) => o.dishId), ...(excludeIds || [])])
  const scored = []
  const rset = recentIds instanceof Set ? recentIds : new Set(Array.isArray(recentIds) ? recentIds : [])

  for (const d of dishes || []) {
    if (!d || picked.has(d.id) || isCuisineHidden(d.cuisine, hiddenCuisines)) continue
    const ings = typeof ingredientsOf === 'function' ? ingredientsOf(d) : (d.ingredients || [])
    // 内置菜的配料由 recipes.js 动态生成，这里用展开后的配料做避雷判断才准
    const enriched = { ...d, ingredients: Array.isArray(ings) ? ings : [] }
    const hardMembers = Array.isArray(members) && members.length
      ? members
      : (member ? [member] : [])
    if (allergyConflicts(enriched, hardMembers).length) continue
    if (avoidConflicts(enriched, member).length) continue

    let score = 1.5 + tinyHash(`${d.id}:${salt}`) * 1.6
    const reasons = []
    if (season.likes.includes(d.cuisine)) score += 2.2
    if (season.dislikes.includes(d.cuisine)) score -= 1.2
    const hits = pantryMatches(d, pantry, ingredientsOf).hits
    if (hits.length) {
      score += Math.min(hits.length, 4) * 1.2
      reasons.push(`用得上冰箱里的${hits.slice(0, 2).join('、')}`)
      const urgent = hits.filter((name) => (expiringPantry || []).includes(name))
      if (urgent.length) {
        score += 1.8
        reasons.unshift(`先吃掉快过期的${urgent.slice(0, 2).join('、')}`)
      }
    } else if (season.likes.includes(d.cuisine)) {
      reasons.push(`${season.label}天吃${season.hint}`)
    }
    if (d.minutes > 0 && d.minutes <= 25) {
      score += 1.1
      if (reasons.length < 2) reasons.push(`${d.minutes} 分钟快手`)
    }
    if (d.minutes >= 60) score -= 0.8
    if (d.favorite) score += 0.9
    // 做完之后的评价：超赞/好吃加权，一般降权，让「做过且成功」的菜更容易再被推到
    if (d.rating === 3) score += 1.4
    else if (d.rating === 2) score += 0.7
    else if (d.rating === 1) score -= 0.5

    // 按餐次：早上偏主食快手、少推硬菜；正餐推荤素汤
    const cat = classifyDish(d, Array.isArray(ings) ? ings : [])
    if (meal === 'breakfast') {
      if (cat === 'staple' || (d.minutes > 0 && d.minutes <= 20)) {
        score += 1.8
        if (reasons.length < 2) reasons.push('早上做这个快')
      } else if (cat === 'meat') score -= 1.5
    } else if (meal === 'lunch' || meal === 'dinner') {
      if (cat === 'meat' || cat === 'veg' || cat === 'soup') score += 0.5
    }

    // 荤素平衡：今天肉够了就推素，还没汤就补汤
    if (balance) {
      if (balance.meat >= 2 && cat === 'veg') {
        score += 1.8
        if (reasons.length < 2) reasons.push('今天肉够了，来点素')
      }
      if (balance.veg >= 2 && cat === 'meat') {
        score += 1.2
        if (reasons.length < 2) reasons.push('今天素菜多，配个荤')
      }
      if (!balance.soup && cat === 'soup') {
        score += 1.2
        if (reasons.length < 2) reasons.push('今天还没汤')
      }
    }
    // 近 7 天点过的菜降权，推动轮换：同一道不会连着被推，避免「来来回回就那几样」
    if (rset.has(d.id)) score -= 8
    if (!reasons.length) reasons.push(`${season.label}天也合适`)
    scored.push({ dish: d, score, reasons: reasons.slice(0, 2) })
  }
  scored.sort((a, b) => b.score - a.score || String(a.dish.id).localeCompare(String(b.dish.id)))
  // 在 Top-K 候选里按分数做「带温度的加权随机」抽 limit 个：
  // 高分菜更可能被选，但相近分数的菜之间会真正随机轮换，换一批才换得动。
  const K = Math.min(24, scored.length)
  return pickWeighted(scored.slice(0, K), limit, salt)
}
