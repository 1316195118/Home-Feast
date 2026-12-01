<script setup>
// iOS Safari「添加到主屏幕」引导。
// 浏览器不允许 JS 主动触发添加动作（安全限制），只能引导用户点分享菜单。
// 因此这里做智能提示：仅在 iOS Safari、尚未加主屏、且最近没关闭过时显示，
// 用箭头指向底部分享按钮，两步教用户完成。微信等内置浏览器加不了主屏，直接跳过。
import { ref, onMounted, onUnmounted, watch } from 'vue'
import { storageGet, storageSet } from '../utils'
import AppIcon from './AppIcon.vue'

// 只有在首屏就绪、且用户已完成选人/未锁定时才开始计时。
// 否则 iOS 首次打开会先弹选人，再被 A2HS 盖住，连续两个模态框打断核心任务。
const props = defineProps({
  ready: { type: Boolean, default: false },
})

const visible = ref(false)
const DISMISS_KEY = 'fm.a2hs.dismissed'
const SEVEN_DAYS = 7 * 24 * 60 * 60 * 1000
let timer = 0

function isiOSSafari() {
  const ua = navigator.userAgent
  const isIOS = /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  if (!isIOS) return false
  // 已经在主屏全屏运行，无需提示
  if (navigator.standalone === true ||
      window.matchMedia('(display-mode: standalone)').matches) return false
  // 微信/QQ/企业微信内置浏览器无法加主屏，跳过
  if (/MicroMessenger|QQ\/|WeCom|wxwork/i.test(ua)) return false
  // 只认 Safari：Chrome/Firefox 等 iOS 浏览器即使能加，分享按钮位置也不同
  const isSafari = /Safari\//.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua)
  return isSafari
}

function recentlyDismissed() {
  const raw = storageGet(localStorage, DISMISS_KEY)
  if (!raw) return false
  const ts = Number(raw)
  return !!ts && Date.now() - ts < SEVEN_DAYS
}

function dismiss() {
  visible.value = false
  storageSet(localStorage, DISMISS_KEY, String(Date.now()))
}

function schedule() {
  if (timer || !props.ready || !isiOSSafari() || recentlyDismissed()) return
  // 延迟弹出，不打断首屏加载和点菜操作
  timer = setTimeout(() => { visible.value = true }, 1500)
}
onMounted(schedule)
watch(() => props.ready, schedule)
onUnmounted(() => clearTimeout(timer))
</script>

<template>
  <Transition name="a2hs">
    <div v-if="visible" class="a2hs-mask" role="dialog" aria-modal="true" aria-label="添加到主屏幕" @click="dismiss">
      <div class="a2hs-sheet" @click.stop>
        <button class="a2hs-close" type="button" aria-label="关闭" @click="dismiss"><AppIcon name="xmark" :size="18" /></button>
        <div class="a2hs-icon"><AppIcon name="smartphone" :size="30" /></div>
        <h3>加到手机桌面，用着更顺手</h3>
        <p class="a2hs-lead">两步就好，以后点桌面图标直接全屏打开。</p>
        <ol class="a2hs-steps">
          <li>点屏幕底部中间的 <b>分享</b> 按钮 <span class="share-ico">⬆️</span></li>
          <li>在菜单里选 <b>添加到主屏幕</b></li>
        </ol>
        <button class="a2hs-ok" type="button" @click="dismiss">知道了</button>
      </div>
      <!-- 指向 Safari 底部分享按钮的箭头 -->
      <div class="a2hs-arrow" aria-hidden="true">
        <span>↓</span>
        <small>点这里分享</small>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.a2hs-mask {
  position: fixed;
  inset: 0;
  z-index: var(--z-confirm);
  background: rgba(40, 28, 20, 0.45);
  display: flex;
  align-items: flex-end;
  justify-content: center;
  padding: 20px;
}
.a2hs-sheet {
  position: relative;
  width: min(420px, 100%);
  background: var(--surface, #fffdf9);
  border-radius: 24px;
  padding: 26px 24px 22px;
  box-shadow: 0 12px 40px rgba(60, 40, 25, 0.25);
}
.a2hs-close {
  position: absolute;
  top: 12px;
  right: 14px;
  border: 0;
  background: transparent;
  color: var(--muted, #9a8b7d);
  font-size: 18px;
  width: 44px; height: 44px; padding: 0;  /* 44px 触控命中区 */
  display: grid; place-items: center;
  cursor: pointer;
}
.a2hs-icon { font-size: 40px; text-align: center; margin-bottom: 8px; }
.a2hs-sheet h3 {
  margin: 0;
  font-size: 20px;
  font-weight: 800;
  text-align: center;
  color: var(--ink, #3d2f26);
}
.a2hs-lead {
  margin: 8px 0 18px;
  font-size: 13px;
  color: var(--muted, #9a8b7d);
  text-align: center;
  line-height: 1.6;
}
.a2hs-steps {
  margin: 0 0 20px;
  padding: 0;
  list-style: none;
  counter-reset: step;
}
.a2hs-steps li {
  counter-increment: step;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 14px;
  margin-bottom: 10px;
  background: var(--brand-soft, #fbe9e1);
  border-radius: 14px;
  font-size: 14px;
  color: var(--ink, #3d2f26);
  line-height: 1.5;
}
.a2hs-steps li::before {
  content: counter(step);
  flex: none;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  background: var(--brand, #c14b32);
  color: #fff;
  font-size: 13px;
  font-weight: 800;
  display: grid;
  place-items: center;
}
.a2hs-steps b { color: var(--brand-dark, #a53f2a); }
.share-ico { font-size: 16px; }
.a2hs-ok {
  width: 100%;
  min-height: 44px;
  border: 0;
  border-radius: 14px;
  background: var(--brand, #c14b32);
  color: #fff;
  font-size: 15px;
  font-weight: 700;
  cursor: pointer;
}
.a2hs-arrow {
  position: absolute;
  bottom: calc(env(safe-area-inset-bottom, 0px) + 12px);
  left: 50%;
  transform: translateX(-50%);
  color: #fff;
  text-align: center;
  pointer-events: none;
  animation: a2hs-bob 1.2s var(--ease, ease) infinite;
}
.a2hs-arrow span { display: block; font-size: 30px; line-height: 1; }
.a2hs-arrow small { font-size: 12px; }
@keyframes a2hs-bob {
  0%, 100% { transform: translate(-50%, 0); }
  50% { transform: translate(-50%, -8px); }
}
.a2hs-enter-active, .a2hs-leave-active { transition: opacity var(--dur-base) var(--ease); }
.a2hs-enter-from, .a2hs-leave-to { opacity: 0; }
@media (prefers-reduced-motion: reduce) {
  .a2hs-arrow { animation: none; }
}
</style>
