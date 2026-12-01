<script setup>
import { ref } from 'vue'
import { useModalBehavior } from '../modal'
import AppIcon from './AppIcon.vue'

const props = defineProps({
  title: { type: String, default: '请确认' },
  message: { type: String, default: '' },
  confirmText: { type: String, default: '确定' },
  cancelText: { type: String, default: '取消' },
  // 可选第三个按钮：为空则不渲染。用于「同时认领 / 只换 / 取消」这种三选一
  extraText: { type: String, default: '' },
  danger: { type: Boolean, default: false },
  busy: { type: Boolean, default: false },
})
const emit = defineEmits(['confirm', 'cancel', 'extra'])
const root = ref(null)
const setRoot = (el) => { root.value = el }

// Esc 取消 + 打开时锁背景滚动 + 焦点归还（栈式，嵌套弹窗只响应最上层）
useModalBehavior(() => { if (!props.busy) emit('cancel') }, root)
</script>

<template>
  <div :ref="setRoot" :class="['modal-backdrop', 'confirm-backdrop']" @click.self="emit('cancel')">
    <div class="modal confirm-modal" role="dialog" aria-modal="true" :aria-label="title">
      <div class="modal-head">
        <h2>{{ title }}</h2>
        <button class="icon-btn" @click="emit('cancel')" aria-label="关闭"><AppIcon name="xmark" :size="18" /></button>
      </div>
      <p class="confirm-msg">{{ message }}</p>
      <div class="modal-foot">
        <button class="btn" :disabled="busy" @click="emit('cancel')">{{ cancelText }}</button>
        <button v-if="extraText" class="btn btn-soft" :disabled="busy" @click="emit('extra')">{{ extraText }}</button>
        <button
          class="btn" :class="danger ? 'btn-danger' : 'btn-primary'"
          :disabled="busy" @click="emit('confirm')"
        >
          <span v-if="busy" class="btn-spinner" aria-hidden="true" />
          {{ confirmText }}
        </button>
      </div>
    </div>
  </div>
</template>
