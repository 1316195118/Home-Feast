<script setup>
import { inject, computed, ref } from 'vue'
import { cuisineName, spicyText, artStyle } from '../utils'
import { getRecipe } from '../recipes'
import { useModalBehavior } from '../modal'
import CookMode from './CookMode.vue'
import DishPhoto from './DishPhoto.vue'
import AppIcon from './AppIcon.vue'

const props = defineProps({
  dish: { type: Object, required: true },
  editable: { type: Boolean, default: true },
})
const emit = defineEmits(['close', 'edit'])
const { state, actions, pending } = inject('app')
const root = ref(null)
useModalBehavior(() => emit('close'), root)

const cuisine = computed(() => cuisineName(props.dish.cuisine, state.cuisines))
const recipe = computed(() => getRecipe(props.dish))
const ordering = computed(() => pending(`order:${props.dish.id}`))

// 做完之后的评价：0 未评、1 一般、2 好吃、3 超赞
const RATINGS = [
  { v: 1, t: '一般' },
  { v: 2, t: '好吃' },
  { v: 3, t: '超赞' },
]
const cookOpen = ref(false)
async function rate(v) {
  // 再点一次同一档 = 取消评价
  const next = (props.dish.rating || 0) === v ? 0 : v
  await actions.setDishRating(props.dish.id, next)
}
function onCookDone() {
  cookOpen.value = false
  const order = (state.plan.orders || []).find((o) => o.dishId === props.dish.id)
  if (order && !order.done) actions.toggleOrder(order.id)
  else actions.toast('出锅啦 🍽️', 'success')
}

// 下厨小贴士：按这道菜的辣度、耗时与主料给出可操作的补充要点，
// 让「做法」不只是步骤清单，也解释了火候和为什么这么做。
const tips = computed(() => {
  const d = props.dish
  const out = []
  out.push((d.spicy || 0) >= 2
    ? '豆瓣酱、干辣椒下锅后转小火慢慢炒出红油，再下主料，辣味才香而不呛。'
    : '起锅前先尝咸淡再补盐，家常菜宁可淡一点，上桌还能按口味蘸酱。')
  out.push((d.minutes || 20) <= 15
    ? '这道菜讲究大火快炒：锅先烧热、食材沥干水分，分批下锅才不容易出水。'
    : '炖煮类先大火烧开再转小火，锅盖留一条缝，汤汁会更浓亮。')
  const ing = [...(d.ingredients || []), ...recipe.value.ingredients].join(' ')
  out.push(/肉|鸡|牛|排骨|鱼|虾|翅|肝/.test(ing)
    ? '肉类提前用少许盐、料酒和淀粉抓匀腌 10 分钟，下锅更嫩不柴。'
    : '蔬菜临出锅再放蒜末或葱花，香气更足、颜色也更亮。')
  return out
})

function order() {
  // 弹窗先关，点击反馈立即完成；保存结果在后台更新今日菜单，失败时由统一 toast 提示。
  emit('close')
  actions.order(props.dish.id).catch(() => {})
}
</script>

<template>
  <div ref="root" class="modal-backdrop" @click.self="emit('close')">
    <div class="modal modal-wide dish-detail" role="dialog" aria-modal="true" :aria-label="dish.name">
      <div class="modal-head">
        <h2>{{ dish.name }}</h2>
        <button class="icon-btn" @click="emit('close')" aria-label="关闭"><AppIcon name="xmark" :size="18" /></button>
      </div>

      <div class="detail-top">
        <div class="detail-photo">
          <DishPhoto
            :item="dish" :cuisines="state.cuisines" :dishes="state.dishes"
            :alt="dish.name" :style="artStyle(dish, state.dishes)"
            width="1200" height="900" loading="eager" decoding="async"
          />
        </div>
        <div class="detail-info">
          <p class="detail-desc">{{ dish.desc || '家里人都懂的一道菜' }}</p>
          <div class="detail-meta">
            <span class="tag">{{ cuisine }}</span>
            <span class="tag"><AppIcon name="timer" :size="13" /> {{ dish.minutes || 20 }} 分钟</span>
            <span class="tag" v-if="dish.spicy > 0">{{ spicyText(dish.spicy) }}</span>
          </div>
          <div class="dish-tags" v-if="(dish.tags || []).length">
            <span class="tag" v-for="t in dish.tags" :key="t">{{ t }}</span>
          </div>
          <div class="detail-actions">
            <button class="btn btn-primary btn-sm" :disabled="ordering" @click="order">
              <span v-if="ordering" class="btn-spinner btn-spinner-light" aria-hidden="true" />
              {{ ordering ? '添加中…' : '＋ 点这道' }}
            </button>
            <button v-if="editable" class="btn btn-soft btn-sm" @click="emit('edit', dish)"><AppIcon name="pencil" :size="15" />改做法</button>
            <button v-if="recipe.steps.length" class="btn btn-soft btn-sm" @click="cookOpen = true"><AppIcon name="flame" :size="15" />开始做菜</button>
          </div>
          <div class="detail-rating">
            <span class="detail-rating-label">做过之后</span>
            <button
              v-for="r in RATINGS" :key="r.v" type="button"
              class="rating-chip" :class="{ active: (dish.rating || 0) === r.v }"
              :aria-pressed="(dish.rating || 0) === r.v"
              @click="rate(r.v)"
            >{{ r.t }}</button>
          </div>
        </div>
      </div>

      <template v-if="recipe.ingredients.length || recipe.steps.length">
        <div class="detail-cols">
          <section class="recipe-col">
            <h3 class="recipe-title"><AppIcon name="basket" :size="15" /> 配料</h3>
            <ul class="recipe-ingredients" v-if="recipe.ingredients.length">
              <li v-for="(item, i) in recipe.ingredients" :key="i">{{ item }}</li>
            </ul>
            <p v-else class="tiny muted">还没填配料</p>
          </section>
          <section class="recipe-col">
            <h3 class="recipe-title"><AppIcon name="chef" :size="15" /> 做法</h3>
            <ol class="recipe-steps" v-if="recipe.steps.length">
              <li v-for="(step, i) in recipe.steps" :key="i">{{ step }}</li>
            </ol>
            <p v-else class="tiny muted">还没填步骤</p>
          </section>
        </div>
        <p class="recipe-note">
          {{ recipe.custom ? '这是你们家自己记下的做法' : '家常做法参考，可按自家口味在「改做法」里调整' }}
        </p>
        <section class="recipe-tips">
          <h3 class="recipe-title"><AppIcon name="chef" :size="15" /> 下厨小贴士</h3>
          <ul>
            <li v-for="(t, i) in tips" :key="i">{{ t }}</li>
          </ul>
        </section>
      </template>
      <div v-else class="recipe-empty">
        <span class="empty-icon">📝</span>
        这道菜还没写做法，点下面的按钮把自家的方子记下来。
        <button v-if="editable" class="btn btn-soft btn-sm" @click="emit('edit', dish)">补上做法</button>
      </div>
    </div>

    <Teleport to="body">
      <CookMode
        v-if="cookOpen" :dish="dish" :recipe="recipe"
        @close="cookOpen = false" @done="onCookDone"
      />
    </Teleport>
  </div>
</template>
