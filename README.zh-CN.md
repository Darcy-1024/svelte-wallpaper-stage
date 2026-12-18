# svelte-wallpaper-stage

[English](./README.md) | 简体中文

[![CI](https://github.com/Darcy-1024/svelte-wallpaper-stage/actions/workflows/ci.yml/badge.svg)](https://github.com/Darcy-1024/svelte-wallpaper-stage/actions/workflows/ci.yml)
[![Live Demo](https://img.shields.io/badge/Live%20Demo-GitHub%20Pages-1B4965)](https://darcy-1024.github.io/svelte-wallpaper-stage/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

一个 Svelte 5 响应式壁纸舞台组件，支持解码后图片预加载、单飞随机切换、视频播放，以及省流量 / 减少动态效果适配。

**在线演示：** https://darcy-1024.github.io/svelte-wallpaper-stage/

## 特性

- **响应式壁纸集** — 桌面端与移动端各自独立的壁纸列表，以及桌面端/移动端默认海报与可选默认视频，通过可配置的 `mobileQuery` 切换。
- **过渡前解码预加载** — `loadWallpaper` 会等待 `image.decode()` 完成（支持超时与取消）后才开始淡入淡出切换。
- **带失败回退的单飞随机切换器** — `WallpaperCandidate` 同一时间只准备一个候选；若加载失败，下次切换会重试，且出错时保留当前壁纸。
- **动态视频背景与静态海报回退** — 在静态海报之上播放静音循环的行内视频；视频出错或无法播放时平滑回退到静态图片。
- **页面可见性暂停/恢复** — 页面隐藏时暂停视频播放，重新可见时恢复播放。
- **`navigator.connection.saveData` 与 `prefers-reduced-motion` 适配** — 开启省流量模式或偏好减少动态效果时，禁用视频与后台空闲预加载。

## 快速开始

需要 Node.js 22.12+ 或 24+（`^22.12.0 || >=24.0.0`）。

```bash
npm install
npm run dev
npm run check
npm test
npm run build
```

## 用法

```svelte
<script lang="ts">
  import { WallpaperStage } from './lib';

  const wallpapers = {
    desktop: ['/wallpapers/desktop-1.jpg', '/wallpapers/desktop-2.jpg'],
    mobile: ['/wallpapers/mobile-1.jpg', '/wallpapers/mobile-2.jpg'],
  };
  const defaultWallpaper = {
    desktop: { poster: '/wallpapers/default-desktop.jpg', video: '/wallpapers/default-desktop.mp4' },
    mobile: { poster: '/wallpapers/default-mobile.jpg' },
  };
</script>

<WallpaperStage {defaultWallpaper} {wallpapers} preloadNext showControls>
  {#snippet children({ state, nextWallpaper, selectWallpaper, restoreDefault })}
    <main>
      <button onclick={nextWallpaper} disabled={state.busy}>随机切换</button>
      <button onclick={restoreDefault}>恢复默认</button>
      <button onclick={() => selectWallpaper('/wallpapers/custom.jpg')}>自定义</button>
    </main>
  {/snippet}
</WallpaperStage>
```

### `WallpaperStage.svelte`

属性（`WallpaperStageProps`）：

| 属性 | 类型 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `defaultWallpaper` | `ResponsiveWallpapers<WallpaperMediaSource>` | —（必填） | 默认的桌面端/移动端海报与可选视频。 |
| `wallpapers` | `ResponsiveWallpapers<string[]>` | —（必填） | 桌面端/移动端候选壁纸 URL 列表。 |
| `mobileQuery` | `string` | `'(max-width: 640px)'` | 用于选择移动端壁纸集及 `<source>` 媒体条件的媒体查询。 |
| `preloadNext` | `boolean` | `false` | 在页面加载/空闲后预加载下一个随机候选。 |
| `positioned` | `'fixed' \| 'absolute'` | `'fixed'` | 舞台容器的 CSS 定位方式。 |
| `fadeDurationMs` | `number` | `650` | 淡入淡出时长；减少动态效果模式下强制为 `0`。 |
| `shade` | `boolean \| string` | `true` | 是否显示遮罩层（`true` 使用默认渐变，或传入自定义 CSS 背景）。 |
| `showControls` | `boolean` | `false` | 是否渲染内置的随机切换 / 恢复默认按钮与状态文本。 |
| `onStateChange` | `(state: WallpaperStageState) => void` | — | 舞台状态变化时调用。 |
| `children` | `Snippet<[WallpaperStageSlotApi]>` | — | 渲染在舞台之上的内容插槽，接收插槽 API。 |
| `dependencies` | `WallpaperStageDependencies` | — | 可选的平台适配依赖（`window`、`document`、`navigator`、`loadWallpaper`、`attachVideo`、`random`），用于测试和嵌入环境。 |

插槽 API（`WallpaperStageSlotApi`）：

| 成员 | 类型 | 说明 |
| --- | --- | --- |
| `state` | `WallpaperStageState` | 当前响应式状态快照。 |
| `nextWallpaper` | `() => Promise<void>` | 切换到下一个已预加载的随机壁纸。 |
| `selectWallpaper` | `(url: string) => Promise<void>` | 解码后选择指定 URL 的壁纸。 |
| `restoreDefault` | `() => void` | 取消待处理加载并恢复默认壁纸。 |

`WallpaperStageState` 字段：`currentUrl`、`previousUrl`、`isDefault`、`isMobile`、`videoSrc`、`videoActive`、`videoPlaying`、`videoReady`、`videoFailed`、`busy`、`error`、`reducedMotion`、`saveData`、`pageVisible`。

### 控制器 API

`createWallpaperStageController(options: WallpaperStageOptions): WallpaperStageController`

选项在 `WallpaperStageDependencies` 的基础上增加 `defaultWallpaper`、`wallpapers`、`mobileQuery?`、`preloadNext?`、`loadTimeoutMs?`、`loadErrorMessage?` 和 `onChange(state)`。

| 方法 | 说明 |
| --- | --- |
| `mount()` | 读取媒体查询与可见性状态，订阅 `change` / `visibilitychange` 事件，并发出初始状态。 |
| `nextWallpaper(): Promise<void>` | 取出或准备下一个随机候选，解码后切换；失败时保留当前壁纸。 |
| `selectWallpaper(url: string): Promise<void>` | 取消待处理任务，加载并解码 `url` 后切换；失败时保留当前壁纸。 |
| `restoreDefault()` | 取消待处理加载、清空过渡状态、恢复默认海报/视频，并重置视频失败状态。 |
| `completeTransition()` | 淡入淡出过渡结束后清除 `previousUrl`。 |
| `attachVideoElement(video): { destroy(): void }` | 将 `HTMLVideoElement` 绑定到舞台，并返回解绑句柄。 |
| `dispose()` | 移除所有监听器、取消待处理加载并销毁视频绑定。 |

### 媒体 API

| 导出 | 说明 |
| --- | --- |
| `WallpaperCandidate` | 单飞随机候选管理器，提供 `prepare(list, current)`、`take(list, current)` 和 `clear()`。失败的候选会在下次 `take` 时重试。 |
| `loadWallpaper(url, { timeoutMs })` | 加载图片并在 `decode()` 完成后 resolve（默认超时 `10000` ms）。返回 `{ image, ready, cancel }`，失败或取消时清除 `src`。 |
| `attachVideo(video, ready, failed, canPlay?)` | 绑定播放事件监听、对 `play()` 调用去重、忽略过期拒绝，并在 `destroy()` 时清理监听器与 `src`。返回 `{ resume, pause, destroy }`。 |
| `afterLoadIdle(run, win?, doc?)` | 在窗口 `load` 事件后通过 `requestIdleCallback`（或 300 ms 超时回退）执行 `run`，返回取消函数。 |
| `backgroundAllowed(doc?, nav?)` | 仅当文档可见且 `navigator.connection.saveData` 不为 `true` 时返回 `true`。 |
| `NetworkConnection`、`MediaNavigator` | `navigator.connection` 与 `saveData` 的最小类型定义。 |
| `WallpaperLoadOptions`、`WallpaperLoad`、`WallpaperLoader`、`PreparedWallpaper` | 图片加载契约及已准备候选的结构（`WallpaperLoad & { url }`）。 |
| `VideoController`、`VideoAttacher` | 视频播放控制器与绑定器契约。 |

所有导出均可从 `src/lib/index.ts` 获取。

## 测试

`npm test` 会运行 `src/lib/stage.test.ts` 中的 13 个 `node:test` 测试，覆盖单飞候选选择、失败回退、视频播放与清理、空闲/后台调度、断点切换、显式选择与失效处理、可见性/省流量/减少动态效果门控、销毁清理，以及图片加载的解码/超时/取消。

## 参与贡献

工作流程与本地验证命令请参阅 [CONTRIBUTING.md](CONTRIBUTING.md)。版本变更记录见 [CHANGELOG.md](CHANGELOG.md)。

## 来源说明

提取自 [Darcy-1024/dcelysion-home](https://github.com/Darcy-1024/dcelysion-home)，以 [MIT 许可证](LICENSE) 发布。
