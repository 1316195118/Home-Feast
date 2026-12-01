<script setup>
// 已下单抽屉：在菜谱页直接核对今天点了什么，不必回首页。
import { ref, computed, inject } from 'vue'
import { useModalBehavior } from '../modal'
import { api } from '../api'
import { friendlyDate, imageSize, normalizeMeals } from '../utils'
import DishPhoto from './DishPhoto.vue'
import AppIcon from './AppIcon.vue'

const emit = defineEmits(['close'])
const { state, actions, pending } = inject('app')

const root = ref(null)
useModalBehavior(() => emit('close'), root)

const orders = computed(() => state.plan?.orders || [])

// 已下单面板可以前后翻：明天、后天、昨天都能看，也能直接给明天点菜。
// 只改 selectedDate（点菜日期跟着一起走），不碰任何已点的菜。
const dayISO = computed(() => state.plan?.date || state.selectedDate || state.today)
const dayOffset = computed(() => {
  const target = new Date(`${dayISO.value}T12:00:00`)
  const base = new Date(`${state.today}T12:00:00`)
  return Math.round((target - base) / 86400000)
})
const dayWord = computed(() => ({ 0: '今天', 1: '明天', 2: '后天', [-1]: '昨天' })[dayOffset.value] || '')
const dayLabel = computed(() => friendlyDate(dayISO.value).replace(' · 今天', ''))
const canPrev = computed(() => dayOffset.value > -14)
const canNext = computed(() => dayOffset.value < 14)
function shiftDay(step) {
  const d = new Date(`${dayISO.value}T12:00:00`)
  d.setDate(d.getDate() + step)
  const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  pick.value = ''
  actions.selectDate(iso)
}
const meals = computed(() => normalizeMeals(state.meals))
// 设置里配置的餐次全部保留（哪怕 0 道）：切到明天时也要能看到早/中/晚，
// 否则整行餐次会消失，看起来像「第二天没有这一餐」。「其他」只在真有归不进去的菜时出现。
const groups = computed(() => {
  const g = { other: [] }
  for (const m of meals.value) g[m.key] = []
  for (const o of orders.value) {
    if (o.meal && g[o.meal]) g[o.meal].push(o)
    else g.other.push(o)
  }
  const all = meals.value.map((m) => ({ ...m, items: g[m.key] || [] }))
  if (g.other.length) all.push({ key: 'other', label: '其他', icon: '🍽️', items: g.other })
  return all
})
const pick = ref('')
// 列表只渲染有菜的组；餐次 chips 用 groups（含 0 道）保证入口始终在。
const shown = computed(() => {
  const list = pick.value ? groups.value.filter((g) => g.key === pick.value) : groups.value
  return list.filter((g) => g.items.length)
})
const doneCount = computed(() => orders.value.filter((o) => o.done).length)
const allMealKeys = computed(() => [...meals.value, { key: 'other', label: '其他', icon: '🍽️' }])
function mealLabel(key) { return allMealKeys.value.find((m) => m.key === key) || { label: '其他', icon: '🍽️' } }
function togglePick(key) { pick.value = pick.value === key ? '' : key }

// 改餐别：只改餐次，不动菜品/点菜人/用量/备注。后端原子落盘。
async function changeMeal(o, meal) {
  if (!meal || meal === o.meal || pending(`meal:${o.id}`)) return
  const prev = o.meal
  o.meal = meal // 先反馈
  try {
    await api.setOrderMeal(state.plan.date, o.id, meal)
    await actions.refresh()
  } catch (err) {
    o.meal = prev // 失败回滚
    actions.toast(err?.message || '改餐次失败', 'error')
  }
}
</script>

<template>
  <div class="modal-backdrop" @click.self="emit('close')">
    <div ref="root" class="modal order-panel" role="dialog" aria-modal="true" aria-label="已下单的菜">
      <div class="modal-head">
        <h2>已下单 <span class="tiny muted">{{ orders.length }} 道 · {{ doneCount }} 道已上桌</span></h2>
        <button class="icon-btn" aria-label="关闭" @click="emit('close')"><AppIcon name="xmark" :size="18" /></button>
      </div>
      <!-- 日期切换：点菜日期跟着走，明天、后天都能直接看和点 -->
      <div class="order-day-bar">
        <button class="day-step" type="button" :disabled="!canPrev" aria-label="前一天" @click="shiftDay(-1)">
          <AppIcon name="chevron-left" :size="18" />
        </button>
        <div class="day-now">
          <b>{{ dayLabel }}</b>
          <span v-if="dayWord" class="day-word">{{ dayWord }}</span>
        </div>
        <button class="day-step" type="button" :disabled="!canNext" aria-label="后一天" @click="shiftDay(1)">
          <AppIcon name="chevron-right" :size="18" />
        </button>
        <button v-if="dayOffset !== 0" class="day-today" type="button" @click="shiftDay(-dayOffset)">回今天</button>
      </div>
      <div class="order-meal-tabs" role="group" aria-label="按餐次查看">
        <button
          v-for="g in groups" :key="g.key" type="button"
          class="chip" :class="{ active: pick === g.key }"
          :aria-pressed="pick === g.key" @click="togglePick(g.key)"
        >{{ g.icon }} {{ g.label }} <span class="tiny">{{ g.items.length }}</span></button>
        <button v-if="pick" class="chip" type="button" @click="pick = ''">全部</button>
      </div>
      <div class="order-panel-list">
        <div v-for="g in shown" :key="g.key" class="order-panel-group">
          <div class="order-panel-head">{{ g.icon }} {{ g.label }} · {{ g.items.length }} 道</div>
          <div v-for="o in g.items" :key="o.id" class="order-panel-row" :class="{ done: o.done }">
            <DishPhoto
              :item="o" :cuisines="state.cuisines" :dishes="state.dishes"
              :size="imageSize(state.settings.imageMode)" :alt="o.dishName"
              width="480" height="360" loading="lazy" decoding="async"
            />
            <div class="opr-main">
              <div class="opr-name">{{ o.dishName }}</div>
              <div class="opr-meta tiny muted">
                {{ o.userAvatar }} {{ o.userName }}
                <span v-if="o.note"> · 「{{ o.note }}」</span>
              </div>
              <!-- 改餐次：只改早/中/晚，不影响这道菜本身 -->
              <label class="opr-meal">
                <span class="tiny muted">餐次</span>
                <select
                  class="opr-meal-select" :value="o.meal || 'other'"
                  :disabled="pending(`meal:${o.id}`)"
                  :aria-label="`改 ${o.dishName} 的餐次`"
                  @change="changeMeal(o, $event.target.value)"
                >
                  <option v-for="m in meals" :key="m.key" :value="m.key">{{ m.icon }} {{ m.label }}</option>
                </select>
              </label>
            </div>
            <button
              class="icon-btn" :title="o.done ? '标记为没做' : '标记已上桌'"
              :aria-label="o.done ? '标记为没做' : '标记已上桌'"
              :disabled="pending(`toggle:${o.id}`)" @click="actions.toggleOrder(o.id)"
            ><AppIcon :name="o.done ? 'check-circle' : 'circle'" :size="19" /></button>
            <button
              class="icon-btn icon-btn-danger" title="撤掉这道" aria-label="撤掉这道"
              :disabled="pending(`remove:${o.id}`)" @click="actions.removeOrder(o.id)"
            ><AppIcon name="xmark" :size="18" /></button>
          </div>
        </div>
        <div v-if="!orders.length" class="empty pad-18">
          <span class="empty-icon">🧾</span>还没点菜，去挑几道吧
        </div>
      </div>
    </div>
  </div>
</template>
