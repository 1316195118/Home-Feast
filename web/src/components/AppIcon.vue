<script setup>
// 单色矢量图标集：统一 24×24 网格、1.7 描边、圆角端点。
// 全部用 currentColor 上色，选中态由父级 color 决定（对应 HIG「选中项用主题色着色」），
// 不再像 emoji 那样自带彩色、无法着色、不同图标粗细风格也不一致。
defineProps({
  name: { type: String, required: true },
  size: { type: [Number, String], default: 24 },
  strokeWidth: { type: [Number, String], default: 1.7 },
})
</script>

<template>
  <svg
    class="app-icon" :width="size" :height="size" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" :stroke-width="strokeWidth"
    stroke-linecap="round" stroke-linejoin="round"
    aria-hidden="true" focusable="false"
  >
    <!-- 今天：一碗饭 + 热气 -->
    <g v-if="name === 'today'">
      <path d="M3.8 11.2h16.4a8.2 8.2 0 0 1-16.4 0Z" />
      <path d="M9.3 4.6c0 1.4-1.1 1.8-1.1 3.1" />
      <path d="M13.6 3.7c0 1.7-1.3 2.1-1.3 3.8" />
    </g>
    <!-- 菜谱：摊开的书 -->
    <g v-else-if="name === 'menu'">
      <path d="M12 6.6C10.4 5 8.4 4.4 4 4.4v12.7c4.4 0 6.4.6 8 2.2 1.6-1.6 3.6-2.2 8-2.2V4.4c-4.4 0-6.4.6-8 2.2Z" />
      <path d="M12 6.6V19.3" />
    </g>
    <!-- 家人：两个人 -->
    <g v-else-if="name === 'family'">
      <path d="M16.6 20.4v-1.8a3.9 3.9 0 0 0-3.9-3.9H7.3a3.9 3.9 0 0 0-3.9 3.9v1.8" />
      <circle cx="10" cy="7.6" r="3.6" />
      <path d="M20.6 20.4v-1.8a3.9 3.9 0 0 0-2.9-3.8" />
      <path d="M15.6 4.2a3.9 3.9 0 0 1 0 7.1" />
    </g>
    <!-- 记录：日历 -->
    <g v-else-if="name === 'history'">
      <rect x="3.2" y="5" width="17.6" height="16" rx="3.2" />
      <path d="M8 2.8v4.1M16 2.8v4.1M3.2 10.2h17.6" />
    </g>
    <!-- 设置：齿轮 -->
    <g v-else-if="name === 'settings'">
      <circle cx="12" cy="12" r="3.1" />
      <path d="M19.2 14.6a1.6 1.6 0 0 0 .3 1.8l.1.1a1.9 1.9 0 1 1-2.7 2.7l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5v.2a1.9 1.9 0 1 1-3.8 0v-.1a1.6 1.6 0 0 0-1.1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a1.9 1.9 0 1 1-2.7-2.7l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H2a1.9 1.9 0 1 1 0-3.8h.2a1.6 1.6 0 0 0 1.5-1.1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a1.9 1.9 0 1 1 2.7-2.7l.1.1a1.6 1.6 0 0 0 1.8.3H8a1.6 1.6 0 0 0 1-1.5V2a1.9 1.9 0 1 1 3.8 0v.2a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a1.9 1.9 0 1 1 2.7 2.7l-.1.1a1.6 1.6 0 0 0-.3 1.8V8a1.6 1.6 0 0 0 1.5 1h.2a1.9 1.9 0 1 1 0 3.8h-.2a1.6 1.6 0 0 0-1.3 1Z" />
    </g>
    <!-- 分享：iOS 分享符号 -->
    <g v-else-if="name === 'share'">
      <path d="M12 3.2v11.6" />
      <path d="M8.2 6.9 12 3.1l3.8 3.8" />
      <path d="M5.2 12.4v6.4a2.2 2.2 0 0 0 2.2 2.2h9.2a2.2 2.2 0 0 0 2.2-2.2v-6.4" />
    </g>
  </svg>
</template>
