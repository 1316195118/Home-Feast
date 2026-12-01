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
    <!-- 左右箭头：翻日期 / 翻页，与 iOS 的 chevron 一致 -->
    <g v-else-if="name === 'chevron-left'">
      <path d="M14.5 5.6 8.1 12l6.4 6.4" />
    </g>
    <g v-else-if="name === 'chevron-right'">
      <path d="M9.5 5.6 15.9 12l-6.4 6.4" />
    </g>
    <!-- 日历：日期上下文 -->
    <g v-else-if="name === 'calendar'">
      <rect x="3.6" y="5.2" width="16.8" height="15.2" rx="3" />
      <path d="M3.6 9.8h16.8M8.4 3.4v3.4M15.6 3.4v3.4" />
    </g>
    <!-- 收藏：空心 / 实心两态 -->
    <g v-else-if="name === 'star'">
      <path d="M12 3.7l2.55 5.17 5.7.83-4.13 4.02.98 5.68L12 16.72l-5.1 2.68.98-5.68L3.75 9.7l5.7-.83L12 3.7Z" />
    </g>
    <g v-else-if="name === 'star-filled'" :fill="'currentColor'">
      <path d="M12 3.7l2.55 5.17 5.7.83-4.13 4.02.98 5.68L12 16.72l-5.1 2.68.98-5.68L3.75 9.7l5.7-.83L12 3.7Z" />
    </g>
    <!-- 编辑：铅笔 -->
    <g v-else-if="name === 'pencil'">
      <path d="M4.3 19.7h4l10.4-10.4a2.1 2.1 0 0 0-3-3L5.3 16.7l-1 3Z" />
      <path d="M13.6 6.6l3 3" />
    </g>
    <!-- 时长：时钟 -->
    <g v-else-if="name === 'clock'">
      <circle cx="12" cy="12" r="8.3" />
      <path d="M12 7.4V12l3.2 1.9" />
    </g>
    <!-- 辣度：火苗 -->
    <g v-else-if="name === 'flame'">
      <path d="M12 3.4c3 3.1 4.6 5.2 4.6 7.4a4.6 4.6 0 0 1-9.2 0c0-1 .3-1.9.9-2.9.6 1 1.3 1.5 2 1.5.9 0 1.4-.7 1.4-1.9 0-1.2-.2-2.5.3-4.1Z" />
      <path d="M12 20.6a5.4 5.4 0 0 0 5.4-5.4" />
    </g>
    <!-- 购物清单 -->
    <g v-else-if="name === 'cart'">
      <path d="M3.4 4.4h2.2l2 10.3h9.7l1.9-7.3H6.2" />
      <circle cx="9.2" cy="18.6" r="1.5" />
      <circle cx="16.6" cy="18.6" r="1.5" />
    </g>
    <!-- 做饭时间线 -->
    <g v-else-if="name === 'timer'">
      <circle cx="12" cy="13.4" r="7.2" />
      <path d="M12 13.4V9.6M9.4 3.2h5.2M12 3.2v2.6" />
    </g>
    <!-- 检查更新 / 搜索 -->
    <g v-else-if="name === 'search'">
      <circle cx="10.6" cy="10.6" r="6.2" />
      <path d="M15.1 15.1 19.6 19.6" />
    </g>
    <!-- 刷新 / 重装 -->
    <g v-else-if="name === 'refresh'">
      <path d="M19.6 12a7.6 7.6 0 1 1-2.3-5.4" />
      <path d="M19.8 4.4v4.4h-4.4" />
    </g>
    <!-- 上传 / 下载 -->
    <g v-else-if="name === 'arrow-up'">
      <path d="M12 19.4V5M6.4 10.6 12 5l5.6 5.6" />
    </g>
    <g v-else-if="name === 'arrow-down'">
      <path d="M12 4.6V19M6.4 13.4 12 19l5.6-5.6" />
    </g>
    <!-- 完成 -->
    <g v-else-if="name === 'check'">
      <path d="M5 12.6 9.4 17 19 7.4" />
    </g>
    <!-- 闪电：强制重装这类「立刻执行」的动作 -->
    <g v-else-if="name === 'bolt'">
      <path d="M13.2 3.6 5.9 13.4h4.6l-1 7 7.4-9.9h-4.7l1-6.9Z" />
    </g>
    <!-- 提示：更新出错 -->
    <g v-else-if="name === 'alert'">
      <circle cx="12" cy="12" r="8.3" />
      <path d="M12 7.8v5.1" />
      <path d="M12 16.2h.01" />
    </g>
    <!-- 冰箱 -->
    <g v-else-if="name === 'fridge'">
      <rect x="6.2" y="3.2" width="11.6" height="17.6" rx="2.6" />
      <path d="M6.2 10h11.6M9.4 6.2v1.9M9.4 13v1.9" />
    </g>
    <!-- 多选 -->
    <g v-else-if="name === 'check-square'">
      <rect x="3.8" y="3.8" width="16.4" height="16.4" rx="4" />
      <path d="M8.2 12.2 11 15l5-5.6" />
    </g>
    <!-- 新增 -->
    <g v-else-if="name === 'plus'">
      <path d="M12 5.2v13.6M5.2 12h13.6" />
    </g>
    <!-- 未完成 / 已完成 -->
    <g v-else-if="name === 'circle'">
      <circle cx="12" cy="12" r="7.8" />
    </g>
    <g v-else-if="name === 'check-circle'">
      <circle cx="12" cy="12" r="7.8" />
      <path d="M8.4 12.2 11 14.8l4.7-5.2" />
    </g>
    <!-- 关闭 -->
    <g v-else-if="name === 'xmark'">
      <path d="M6.8 6.8 17.2 17.2M17.2 6.8 6.8 17.2" />
    </g>
    <!-- 家：设置分区「家庭与日常」 -->
    <g v-else-if="name === 'home'">
      <path d="M4.6 10.8 12 4.4l7.4 6.4" />
      <path d="M6.4 9.8v8a1.8 1.8 0 0 0 1.8 1.8h7.6a1.8 1.8 0 0 0 1.8-1.8v-8" />
      <path d="M10 19.6v-4.2a2 2 0 0 1 4 0v4.2" />
    </g>
    <!-- 盾：安全与数据 -->
    <g v-else-if="name === 'shield'">
      <path d="M12 3.6 5.2 6.2v5.2c0 4.4 2.9 7.5 6.8 8.9 3.9-1.4 6.8-4.5 6.8-8.9V6.2Z" />
      <path d="M9.2 11.8l2 2 3.6-3.8" />
    </g>
    <!-- 月亮：外观深色 -->
    <g v-else-if="name === 'moon'">
      <path d="M19.4 14.2A7.6 7.6 0 0 1 9.8 4.6a7.6 7.6 0 1 0 9.6 9.6Z" />
    </g>
    <!-- 锁：口令 / 密码 -->
    <g v-else-if="name === 'lock'">
      <rect x="5.2" y="10.6" width="13.6" height="9.4" rx="2.6" />
      <path d="M8.4 10.6V7.9a3.6 3.6 0 0 1 7.2 0v2.7" />
      <path d="M12 14.2v2.4" />
    </g>
    <!-- 钥匙：改密码 -->
    <g v-else-if="name === 'key'">
      <circle cx="8.4" cy="8.4" r="4.1" />
      <path d="M11.3 11.3 19.8 19.8" />
      <path d="M15.8 16.1l2.3-2.3" />
    </g>
    <!-- 备份：存档箱 -->
    <g v-else-if="name === 'save'">
      <rect x="3.6" y="4.2" width="16.8" height="4.4" rx="1.6" />
      <path d="M5.2 8.6v8.6a2.4 2.4 0 0 0 2.4 2.4h8.8a2.4 2.4 0 0 0 2.4-2.4V8.6" />
      <path d="M10 13h4" />
    </g>
    <!-- 文件夹：数据与配置 -->
    <g v-else-if="name === 'folder'">
      <path d="M3.6 7.2a2.4 2.4 0 0 1 2.4-2.4h3.4l2.2 2.6h6.8a2.4 2.4 0 0 1 2.4 2.4v7.6a2.4 2.4 0 0 1-2.4 2.4H6a2.4 2.4 0 0 1-2.4-2.4Z" />
    </g>
    <!-- 剪贴板：版本更新 / 已下单 -->
    <g v-else-if="name === 'clipboard'">
      <rect x="5.2" y="5" width="13.6" height="15.6" rx="2.8" />
      <path d="M9 3.2h6a1.4 1.4 0 0 1 1.4 1.4v1.8H7.6V4.6A1.4 1.4 0 0 1 9 3.2Z" />
      <path d="M9 11.4h6M9 15h4.4" />
    </g>
    <!-- 图片：配图清晰度 / 有图 -->
    <g v-else-if="name === 'image'">
      <rect x="3.6" y="4.8" width="16.8" height="14.4" rx="2.8" />
      <circle cx="9" cy="9.2" r="1.4" fill="currentColor" stroke="none" />
      <path d="M3.8 16.2 8.4 12l3.8 3.6 3.2-3 4.8 4.4" />
    </g>
    <!-- 信号：省流量 -->
    <g v-else-if="name === 'signal'">
      <path d="M4.6 13.4a10.4 10.4 0 0 1 14.8 0" />
      <path d="M7.6 16.4a6 6 0 0 1 8.8 0" />
      <circle cx="12" cy="19.2" r="1.2" fill="currentColor" stroke="none" />
    </g>
    <!-- 厨师帽：掌勺 -->
    <g v-else-if="name === 'chef'">
      <path d="M6.6 13.2a3.3 3.3 0 0 1-.9-6.5 4.7 4.7 0 0 1 3.5-3.4 4.6 4.6 0 0 1 5.6 0 4.7 4.7 0 0 1 3.5 3.4 3.3 3.3 0 0 1-.9 6.5" />
      <path d="M7.2 13.4v3.2a1.8 1.8 0 0 0 1.8 1.8h6a1.8 1.8 0 0 0 1.8-1.8v-3.2" />
      <path d="M8.8 21h6.4" />
    </g>
    <!-- 洗碗：盘子 + 泡泡 -->
    <g v-else-if="name === 'wash'">
      <circle cx="12" cy="13.6" r="6" />
      <circle cx="12" cy="13.6" r="2.4" />
      <circle cx="17.6" cy="6" r="1.5" />
      <circle cx="7" cy="5.6" r="1" fill="currentColor" stroke="none" />
    </g>
    <!-- 骰子：摇骰分活 -->
    <g v-else-if="name === 'dice'">
      <rect x="4.4" y="4.4" width="15.2" height="15.2" rx="3.6" />
      <circle cx="8.6" cy="8.6" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="15.4" cy="8.6" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="8.6" cy="15.4" r="1.15" fill="currentColor" stroke="none" />
      <circle cx="15.4" cy="15.4" r="1.15" fill="currentColor" stroke="none" />
    </g>
    <!-- 声音开 / 关 -->
    <g v-else-if="name === 'sound-on'">
      <path d="M4.6 9.6v4.8h3.2L12 18V6L7.8 9.6Z" />
      <path d="M15.2 9.4a4.2 4.2 0 0 1 0 5.2" />
      <path d="M17.6 7.2a7.4 7.4 0 0 1 0 9.6" />
    </g>
    <g v-else-if="name === 'sound-off'">
      <path d="M4.6 9.6v4.8h3.2L12 18V6L7.8 9.6Z" />
      <path d="M16 9.8l4.4 4.4M20.4 9.8 16 14.2" />
    </g>
    <!-- 麦克风：语音搜菜 -->
    <g v-else-if="name === 'mic'">
      <rect x="9.2" y="3.4" width="5.6" height="10" rx="2.8" />
      <path d="M5.8 11.6a6.2 6.2 0 0 0 12.4 0" />
      <path d="M12 17.8v2.8" />
    </g>
    <!-- 相机：上传照片 -->
    <g v-else-if="name === 'camera'">
      <path d="M3.8 9.4a2.4 2.4 0 0 1 2.4-2.4h1.4l1.5-2.2h5.8l1.5 2.2h1.4a2.4 2.4 0 0 1 2.4 2.4v8a2.4 2.4 0 0 1-2.4 2.4H6.2a2.4 2.4 0 0 1-2.4-2.4Z" />
      <circle cx="12" cy="13.2" r="3.4" />
    </g>
    <!-- 太阳：屏幕常亮 -->
    <g v-else-if="name === 'sun'">
      <circle cx="12" cy="12" r="4" />
      <path d="M12 3.6v2M12 18.4v2M3.6 12h2M18.4 12h2M6.1 6.1l1.4 1.4M16.5 16.5l1.4 1.4M17.9 6.1l-1.4 1.4M7.5 16.5l-1.4 1.4" />
    </g>
    <!-- 奖杯：本月点菜 TOP -->
    <g v-else-if="name === 'trophy'">
      <path d="M7.6 4.6h8.8v4.4a4.4 4.4 0 0 1-8.8 0Z" />
      <path d="M7.6 5.8H4.8c0 2.6 1.2 4.1 2.8 4.5" />
      <path d="M16.4 5.8h2.8c0 2.6-1.2 4.1-2.8 4.5" />
      <path d="M12 13.4v3.2M8.8 20.2h6.4M9.8 16.6h4.4" />
    </g>
    <!-- 灯泡：今天吃啥推荐 -->
    <g v-else-if="name === 'bulb'">
      <path d="M12 3.6a6 6 0 0 0-3.4 10.9c.7.5 1.1 1.2 1.1 2v.5h4.6v-.5c0-.8.4-1.5 1.1-2A6 6 0 0 0 12 3.6Z" />
      <path d="M9.8 20.4h4.4" />
    </g>
    <!-- 篮子：配料 -->
    <g v-else-if="name === 'basket'">
      <path d="M4.4 9.6h15.2l-1.7 8.4a2.4 2.4 0 0 1-2.4 2H8.5a2.4 2.4 0 0 1-2.4-2Z" />
      <path d="M8.6 9.6 12 4.2l3.4 5.4" />
      <path d="M9.7 12.8v4M14.3 12.8v4" />
    </g>
    <!-- 刀叉：菜系与显示 / 全部 -->
    <g v-else-if="name === 'utensils'">
      <path d="M8.2 3.8v16.4" />
      <path d="M5.4 3.8v4.2a2.8 2.8 0 0 0 5.6 0V3.8" />
      <path d="M16 20.2V3.9c-1.9 2.2-2.7 5.2-2 8.1.3 1.3 1 2.1 2 2.3" />
    </g>
    <!-- 叶子：应季推荐 / 食材 -->
    <g v-else-if="name === 'leaf'">
      <path d="M5.4 18.6C5.4 11 11 5.4 18.6 5.4c0 7.6-5.6 13.2-13.2 13.2Z" />
      <path d="M5.4 18.6 14.8 9.2" />
    </g>
    <!-- 对话气泡：今天的话 -->
    <g v-else-if="name === 'comment'">
      <path d="M20 11.2c0 3.6-3.4 6.4-7.6 6.4-1 0-2-.1-2.9-.4L5.4 19.4l1-3.1a6 6 0 0 1-2-4.7c0-3.6 3.4-6.4 7.6-6.4s8 2.8 8 6Z" />
    </g>
    <!-- 禁止：过敏 -->
    <g v-else-if="name === 'forbid'">
      <circle cx="12" cy="12" r="8.3" />
      <path d="M6.4 6.4l11.2 11.2" />
    </g>
    <!-- 铃铛：有新版本 -->
    <g v-else-if="name === 'bell'">
      <path d="M12 4.2a5.4 5.4 0 0 0-5.4 5.4c0 3.4-1.1 4.7-2.1 5.7h15c-1-1-2.1-2.3-2.1-5.7A5.4 5.4 0 0 0 12 4.2Z" />
      <path d="M10.2 18.4a1.9 1.9 0 0 0 3.6 0" />
    </g>
    <!-- 串串：小吃解馋 -->
    <g v-else-if="name === 'skewer'">
      <path d="M4.6 19.4 19.4 4.6" />
      <circle cx="10" cy="14" r="2.5" />
      <circle cx="14.6" cy="9.4" r="2.5" />
    </g>
    <!-- 显示器：跟随系统主题 -->
    <g v-else-if="name === 'desktop'">
      <rect x="3.2" y="4.8" width="17.6" height="12" rx="2.4" />
      <path d="M9.6 20.6h4.8M12 16.8v3.8" />
    </g>
    <!-- 版式：布局说明 -->
    <g v-else-if="name === 'layout'">
      <rect x="3.6" y="3.8" width="16.8" height="16.4" rx="2.8" />
      <path d="M3.6 9.6h16.8M10.4 9.6v10.6" />
    </g>
    <!-- 文档：许可协议 -->
    <g v-else-if="name === 'file'">
      <path d="M6 3.8h8l4.4 4.4v11.2a1.8 1.8 0 0 1-1.8 1.8H6a1.8 1.8 0 0 1-1.8-1.8V5.6A1.8 1.8 0 0 1 6 3.8Z" />
      <path d="M14 3.8v4.4h4.4M8.6 12.4h6.8M8.6 15.8h4.6" />
    </g>
    <!-- 柱状图：导出 Excel -->
    <g v-else-if="name === 'chart'">
      <path d="M4.4 4.4v15.2h15.2" />
      <path d="M9 15.6V10M13 15.6V6.8M17 15.6v-5.4" />
    </g>
    <!-- 不辣：火苗加斜杠 -->
    <g v-else-if="name === 'flame-off'">
      <path d="M12 4.6c2.4 2.5 3.7 4.1 3.7 5.9a3.7 3.7 0 0 1-7.4 0c0-.8.2-1.5.7-2.3.5.8 1 1.2 1.6 1.2.7 0 1.1-.6 1.1-1.5 0-1-.2-2 .3-3.3Z" />
      <path d="M6.2 6.2l11.6 11.6" />
    </g>
    <!-- 直尺：用量精确 -->
    <g v-else-if="name === 'ruler'">
      <path d="M4.2 15.9 15.9 4.2l3.9 3.9L8.1 19.8Z" />
      <path d="M7.6 12.5l1.8 1.8M10.3 9.8l1.8 1.8M13 7.1l1.8 1.8" />
    </g>
    <!-- 趋势：近 14 天点菜量 -->
    <g v-else-if="name === 'trend'">
      <path d="M3.6 19.6h16.8" />
      <path d="M5.4 15.4 9.8 11l3.2 3 5.6-5.8" />
      <path d="M18.6 8.2h-4M18.6 8.2v4" />
    </g>
    <!-- 雪花：冷冻区 -->
    <g v-else-if="name === 'snowflake'">
      <path d="M12 3.8v16.4M4.9 7.9l14.2 8.2M4.9 16.1l14.2-8.2" />
      <path d="M9.6 5.4 12 7.4l2.4-2M9.6 18.6 12 16.6l2.4 2" />
    </g>
    <!-- 手机：保存到手机 / 添加到主屏 -->
    <g v-else-if="name === 'smartphone'">
      <rect x="7" y="3.2" width="10" height="17.6" rx="2.6" />
      <path d="M10.6 17.6h2.8" />
    </g>
    <!-- 点赞：好评 -->
    <g v-else-if="name === 'thumbs-up'">
      <path d="M7.2 10.6v9.2" />
      <path d="M3.8 10.6h3.4v9.2H4.9a1.1 1.1 0 0 1-1.1-1.1Z" />
      <path d="M7.2 11.4l3.4-6.2a1.9 1.9 0 0 1 1.8 1.9v3.1h4.9a1.9 1.9 0 0 1 1.9 2.2l-1.1 6a1.9 1.9 0 0 1-1.9 1.6H7.2" />
    </g>
    <!-- 信息：关于与版权 -->
    <g v-else-if="name === 'info'">
      <circle cx="12" cy="12" r="8.3" />
      <path d="M12 11v5.2" />
      <path d="M12 7.9h.01" />
    </g>
  </svg>
</template>
