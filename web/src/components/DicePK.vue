<script setup>
import { ref, computed, onUnmounted, inject, watch } from 'vue'
import { useModalBehavior } from '../modal'
import { isMuted, toggleMuted, playRoll, playWin, playLose, playSafe } from '../audio'
import { vibrate } from '../feedback'
import AppIcon from './AppIcon.vue'

const props = defineProps({ members: { type: Array, required: true } })
const emit = defineEmits(['close', 'apply'])
const root = ref(null)
useModalBehavior(() => emit('close'), root)

const { state, actions } = inject('app')
const selfId = computed(() => state.currentUserId)
const selfName = computed(() => props.members.find((m) => m.id === selfId.value)?.name || '你')
const selfMember = computed(() => props.members.find((m) => m.id === selfId.value) || null)
const todayPlan = computed(() => (state.plan?.date === (state.selectedDate || state.today) ? state.plan : null))

// 音效开关只影响本机浏览器，存 localStorage；声音全部实时合成，无音频文件
const soundMuted = ref(isMuted())
function switchSound() { soundMuted.value = toggleMuted() }

// 3x3 骰面点位：1~9 对应左上到右下
const PIPS = {
  1: [5],
  2: [1, 9],
  3: [1, 5, 9],
  4: [1, 3, 7, 9],
  5: [1, 3, 5, 7, 9],
  6: [1, 3, 4, 6, 7, 9],
}

// phase: rolling（等人摇）→ tied（打平，自动加摇）→ done（出结果）
const phase = ref('rolling')
const values = ref({})       // id -> 点数，null/缺失表示还没摇
const rollingId = ref(null)  // 当前正在摇的那一位
const tiedIds = ref([])      // 打平需要加摇的人
const shownIds = ref([])     // 后端 pkShown：已看过结果动画的人
const showResultFx = ref(false) // 本次是否播放 PK 动画
const fxOwner = ref('')      // 结果动画归属的用户，只在「换人看」时重置
let tickTimer = null
let stopTimer = null
let applyTimer = null
let tiedTimer = null
let disposed = false

const ranked = computed(() => props.members.map((m) => ({ ...m, value: values.value[m.id] ?? null })))
const hi = computed(() => Math.max(...ranked.value.map((r) => r.value ?? 0)))
const lo = computed(() => Math.min(...ranked.value.map((r) => r.value ?? 6)))
const chef = computed(() => ranked.value.find((r) => r.value === hi.value))
const washer = computed(() => ranked.value.find((r) => r.value === lo.value))
const decided = computed(() =>
  phase.value === 'done' && chef.value && washer.value && chef.value.id !== washer.value.id
)
// 还需要摇的人：普通阶段是没摇过的；打平阶段只有打平的人
const needRoll = computed(() => {
  if (phase.value === 'done') return []
  if (phase.value === 'tied') return tiedIds.value
  return ranked.value.filter((r) => r.value == null).map((r) => r.id)
})
// 本人要摇的 / 别人要摇的（用于提示）
const needSelf = computed(() => needRoll.value.filter((id) => id === selfId.value))
const needOthers = computed(() => needRoll.value.filter((id) => id !== selfId.value))
const needOtherNames = computed(() => needOthers.value
  .map((id) => props.members.find((m) => m.id === id)?.name)
  .filter(Boolean).join('、'))
// 分工已落库且与本次结果一致：只展示结果，不重复提交、不自动关闭
// 结果出来后的恭喜语：按两位的名字稳定选一条，同一结果每次打开文案一致
const CONGRATS = [
  (c, w) => `${c.name} 掌勺、${w.name} 洗碗，安排！`,
  (c, w) => `锅铲给 ${c.name}，水槽归 ${w.name}，都别想跑`,
  (c, w) => `今晚 ${c.name} 露一手，${w.name} 收拾战场`,
  (c, w) => `${c.name} 负责香喷喷，${w.name} 负责亮晶晶`,
]
const congrat = computed(() => {
  if (!decided.value || !chef.value || !washer.value) return ''
  const sum = (chef.value.id + washer.value.id).split('').reduce((n, ch) => n + ch.charCodeAt(0), 0)
  return CONGRATS[sum % CONGRATS.length](chef.value, washer.value)
})

const alreadyDecided = computed(() => {
  const p = todayPlan.value
  const chefId = chef.value?.id
  const washId = washer.value?.id
  // 分工是数组（可能多人），只要结果里的两人都在名单里就算已落库
  return !!(decided.value && chefId && washId
    && (p?.chefIds || []).includes(chefId)
    && (p?.dishwasherIds || []).includes(washId))
})

// 只有「当前用户 + 轮到自己摇」才能点摇一摇；force 用于平局系统自动加摇
function canRoll(id) {
  return needRoll.value.includes(id) && id === selfId.value
}

// 把当前点数 + 阶段写回后端 Plan：切用户 / 刷新都不丢
async function persist() {
  const dice = {}
  for (const m of props.members) {
    const v = values.value[m.id]
    if (typeof v === 'number') dice[m.id] = v
  }
  await actions.saveDice({ dice, dicePhase: phase.value })
}

function evaluate() {
  const nums = ranked.value.map((r) => r.value)
  if (nums.some((v) => v == null)) return // 还有人没摇，继续等
  const hiCount = nums.filter((n) => n === hi.value).length
  const loCount = nums.filter((n) => n === lo.value).length
  if (hiCount === 1 && loCount === 1) {
    phase.value = 'done'
    tiedIds.value = []
    return
  }
  // 打平：只让点数并列在最大或最小的人自动加摇，其他人锁定
  const tied = ranked.value
    .filter((r) => (r.value === hi.value && hiCount > 1) || (r.value === lo.value && loCount > 1))
    .map((r) => r.id)
  const next = { ...values.value }
  for (const id of tied) next[id] = null
  values.value = next
  tiedIds.value = tied
  phase.value = 'tied'
  autoRerollTied()
}

// 平局时系统自动加摇（无需按钮），逐位顺序摇，全部摇完再判定
function autoRerollTied() {
  const ids = [...tiedIds.value]
  let i = 0
  const next = () => {
    if (disposed) return
    if (i >= ids.length) { evaluate(); return }
    const id = ids[i++]
    rollFor(id, true, next)
  }
  tiedTimer = setTimeout(next, 600)
}

function rollFor(id, force = false, onDone = null) {
  if (disposed || rollingId.value || (!force && !canRoll(id))) return
  playRoll() // 摇动过程音（合成，平局自动加摇时内部有节流）
  vibrate(12) // 手机轻震一下，配合骰子摇动手感
  clearInterval(tickTimer)
  clearTimeout(stopTimer)
  rollingId.value = id
  tickTimer = setInterval(() => {
    values.value = { ...values.value, [id]: 1 + Math.floor(Math.random() * 6) }
  }, 80)
  stopTimer = setTimeout(async () => {
    clearInterval(tickTimer)
    if (disposed) return
    values.value = { ...values.value, [id]: 1 + Math.floor(Math.random() * 6) }
    rollingId.value = null
    evaluate()
    await persist()
    if (disposed) return
    if (onDone) onDone()
  }, 1050)
}

// 结果动画 + 音效：按「用户维度」每人只播一次，名单落库到 Plan.pkShown。
// 先摇的人当时没看到结果，重新上线时若名单里没有他，仍会补播一次。
function playResultOnce() {
  const id = selfId.value
  // 同一次结果可能被 watch 与初始化各触发一次：只有「换人看」才重置动画，
  // 否则重复触发会把刚设好的播放态又清掉。
  if (fxOwner.value !== id) { showResultFx.value = false; fxOwner.value = id }
  if (!id || shownIds.value.includes(id)) return
  showResultFx.value = true
  if (id === chef.value?.id) playWin()        // 点最大 → 掌勺，欢快
  else if (id === washer.value?.id) playLose() // 点最小 → 洗碗
  else playSafe()                              // 安全过关，轻轻两声
  vibrate([12, 35, 12])                       // 结果揭晓：短-停-短
  const next = [...shownIds.value, id]
  shownIds.value = next
  actions.saveDice({ pkShown: next })
}

function handleDecided() {
  if (!decided.value) return
  playResultOnce()
  if (alreadyDecided.value) return // 分工已定，只展示，不再提交也不自动关闭
  clearTimeout(applyTimer)
  applyTimer = setTimeout(() => {
    if (!disposed) emit('apply', { chefId: chef.value.id, dishwasherId: washer.value.id })
  }, 1400)
}
watch(decided, (v) => { if (v) handleDecided() })
// 切换身份：先摇过的人重新上线、且还没看过动画，补播一次
watch(selfId, () => { if (decided.value) playResultOnce() })

async function restart() {
  clearInterval(tickTimer)
  clearTimeout(stopTimer)
  clearTimeout(applyTimer)
  clearTimeout(tiedTimer)
  rollingId.value = null
  values.value = {}
  phase.value = 'rolling'
  tiedIds.value = []
  shownIds.value = []
  showResultFx.value = false
  fxOwner.value = ''
  await actions.saveDice({ dice: {}, dicePhase: 'rolling', pkShown: [] })
}

// 打开弹窗时从后端恢复点数 / 阶段 / 已看名单：跨用户、刷新都不丢
function hydrate() {
  const p = todayPlan.value
  const dice = p?.dice || {}
  const next = {}
  for (const m of props.members) {
    const v = dice[m.id]
    if (typeof v === 'number' && v >= 1 && v <= 6) next[m.id] = v
  }
  values.value = next
  // 只有「标记为 done 且点数齐全」才恢复成结果态，否则退回等待摇，避免卡死
  phase.value = p?.dicePhase === 'done' && Object.keys(next).length === props.members.length
    ? 'done' : 'rolling'
  shownIds.value = Array.isArray(p?.pkShown) ? [...p.pkShown] : []
  if (phase.value !== 'done') evaluate()
}
hydrate()
if (decided.value) handleDecided() // 打开时结果已出（另一人摇完 / 刷新回来）

onUnmounted(() => {
  disposed = true
  clearInterval(tickTimer)
  clearTimeout(stopTimer)
  clearTimeout(applyTimer)
  clearTimeout(tiedTimer)
})
</script>

<template>
  <div ref="root" class="modal-backdrop" @click.self="emit('close')">
    <div class="modal pk-modal" role="dialog" aria-modal="true" aria-label="骰子 PK">
      <div class="modal-head">
        <h2><AppIcon name="dice" :size="18" /> 骰子 PK</h2>
        <div class="pk-head-actions">
          <button
            class="icon-btn" :aria-label="soundMuted ? '开启音效' : '关闭音效'"
            :title="soundMuted ? '音效已关闭，点此开启' : '音效已开启，点此关闭'"
            @click="switchSound"
          ><AppIcon :name="soundMuted ? 'sound-off' : 'sound-on'" :size="18" /></button>
          <button class="icon-btn" @click="emit('close')" aria-label="关闭"><AppIcon name="xmark" :size="18" /></button>
        </div>
      </div>
      <p class="setting-desc">
        每人摇一次，<strong>点大的掌勺、点小的洗碗</strong>；结果会自动保存，并替换今天的分工名单。
      </p>

      <div class="pk-list">
        <div
          v-for="r in ranked" :key="r.id" class="pk-row"
          :class="{
            'is-rolling': rollingId === r.id,
            'is-self': r.id === selfId,
            'is-chef': decided && r.id === chef.id,
            'is-washer': decided && r.id === washer.id,
          }"
        >
          <span class="avatar avatar-sm" :style="{ background: r.color }">{{ r.avatar }}</span>
          <span class="pk-name">{{ r.name }}<span v-if="r.id === selfId" class="pk-you">你</span></span>
          <div
            class="dice"
            :class="{ rolling: rollingId === r.id, empty: r.value == null }"
            :aria-label="r.value == null ? '还没摇' : `${r.value} 点`"
          >
            <span v-if="r.value == null" class="dice-q">?</span>
            <template v-else>
              <span v-for="i in 9" :key="i" class="pip" :class="{ on: PIPS[r.value].includes(i) }"></span>
            </template>
          </div>
          <button
            v-if="canRoll(r.id)"
            class="btn btn-sm pk-roll-btn"
            :class="rollingId === r.id ? 'btn-soft' : 'btn-primary'"
            :disabled="!!rollingId"
            @click="rollFor(r.id)"
          >
            <AppIcon name="dice" :size="15" /> {{ rollingId === r.id ? '摇动中…' : phase === 'tied' ? '再摇一次' : '摇一摇' }}
          </button>
          <span v-else-if="decided && r.id === chef.id" class="pk-tag chef-tag"><AppIcon name="chef" :size="12" /> 掌勺</span>
          <span v-else-if="decided && r.id === washer.id" class="pk-tag wash-tag"><AppIcon name="wash" :size="12" /> 洗碗</span>
          <span v-else-if="decided" class="pk-tag safe-tag">安全过关</span>
          <span v-else-if="r.value != null" class="pk-tag safe-tag"><AppIcon name="check" :size="12" /> 已摇 {{ r.value }} 点</span>
          <span v-else class="pk-tag safe-tag">待摇</span>
        </div>
      </div>

      <!-- 结果面板只从无到有，没有并存的旧节点：用轻量 pop 淡入，
           不用 page 的 26px 位移 + out-in 串行（160+260=420ms 才出结果）。 -->
      <Transition name="pop">
        <div
          v-if="decided" key="done" class="pk-result"
          :class="{ 'is-fx': showResultFx, 'is-win': selfId === chef.id, 'is-lose': selfId === washer.id }"
        >
          <div v-if="showResultFx" class="pk-clash" aria-hidden="true">
            <span class="pk-clash-a"><AppIcon name="dice" :size="26" /></span><span class="pk-clash-b"><AppIcon name="dice" :size="26" /></span>
          </div>
          <div class="pk-result-title"><AppIcon name="dice" :size="16" /> 结果出来了</div>
          <p class="pk-congrat">{{ congrat }}</p>
          <div class="pk-result-line">
            <span class="pk-role chef-role"><AppIcon name="chef" :size="13" /> 掌勺</span>
            <strong>{{ chef.avatar }} {{ chef.name }}</strong>
            <span class="pk-points">{{ chef.value }} 点</span>
          </div>
          <div class="pk-result-line">
            <span class="pk-role wash-role"><AppIcon name="wash" :size="13" /> 洗碗</span>
            <strong>{{ washer.avatar }} {{ washer.name }}</strong>
            <span class="pk-points">{{ washer.value }} 点</span>
          </div>
          <div class="pk-auto-note">{{ alreadyDecided ? '↪ 分工已定好' : '↪ 正在自动定好分工…' }}</div>
          <button class="btn btn-soft btn-sm pk-restart-btn" @click="restart"><AppIcon name="dice" :size="15" /> 再来一局</button>
        </div>
        <div v-else-if="phase === 'tied'" key="tied" class="pk-wait is-tied">
          <AppIcon name="dice" :size="14" /> 点数打平，自动加摇…
        </div>
        <div v-else-if="needSelf.length" key="self" class="pk-wait is-self">
          轮到 <strong>{{ selfName }}</strong>，点「摇一摇」
        </div>
        <div v-else-if="needOthers.length" key="other" class="pk-wait is-other">
          还有 {{ needOthers.length }} 位没摇 · 右上角「我是」切换身份再摇
        </div>
        <div v-else key="wait" class="pk-wait">
          摇完自动出结果…
        </div>
      </Transition>
    </div>
  </div>
</template>
