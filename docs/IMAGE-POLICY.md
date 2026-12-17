# 图片瘦身策略与页级预算

## 执行原则

- 只改图片和引用，不改图文含义。先备份、再压缩、再按实际落盘文件断言尺寸与字节数，最后生成报告。
- 单文件默认上限 **500,000 bytes**；脚本 `--budget` 可覆盖。`--dry-run` 不写任何文件。
- 默认备份到输入目录下 `.image-backups/`，正式站点建议用 `--backup-dir` 指向发布树之外。备份不覆盖首次原件。
- 新转换的输出尺寸必须与 EXIF 校正后的源尺寸一致；修复已有 WebP 时保持该 WebP 自身尺寸，避免无谓放大。超预算或尺寸不符时回滚，退出码为 1。重复运行已达标文件为 no-op。
- 不把 WebP 文件再转成 WebP 造成代际损失；已有合格同 stem WebP 直接复用。

## 优先级目标清单

| 优先级 | 目标 | 基线 | 建议动作 | 验收 |
|---|---|---:|---|---|
| P0 | `roadbook/vendor/map-base.png` | 3.6 MB；同目录 `map-base.webp` 约 444 KB | **直接以现有 WebP 为首选，不重新转码 PNG。** 将 app 的主路径固定为 `map-base.webp`；WebP 不支持或加载失败时显示静态卡片降级，并提供用户主动点击的“查看高清 PNG”链接，不再自动拉取 3.6 MB PNG | 实测 WebP 为 1600×1200、PNG 为 2048×1536，均为 4:3；视觉核验后接受现有较低分辨率，不强制重编码。≤500 KB；失败路径不请求 PNG；静态卡片可读 |
| P0 | `qingming/assets/qingming-original.webp` | 1 MB | 先尝试保持原尺寸、quality 78–82；若仍 >500 KB，评估 4096px 宽 WebP（长卷允许宽度缩减，必须在 alt/说明中如实表述），或提供“查看原图”按需加载 | 显示尺寸不小于 220% 容器所需有效像素；≤500 KB；肉眼检查文字、桥索、人物边缘 |
| P1 | `promo/poster_beta1.1.png` | 476 KB | 生成 `promo/poster_beta1.1-1280.webp` 与 `promo/poster_beta1.1-820.webp`；PNG 仅保留给明确需要无损的调用方。og:image 使用 1280 版本 | 1280 版 ≤250 KB，820 版 ≤160 KB；比例 16:9 不变；分享卡片不变形 |
| P1 | `qingming/assets/qingming-original.jpg`（审计补充） | 线上 CSS hero 背景，基线未列体积 | 生成 1280/820 WebP 变体，用 `image-set()` 或媒体查询选择；保留 JPG 作为明确降级资产，不默认双载 | 首屏 hero ≤220 KB；不同时下载 JPG 与 WebP |
| P2 | 其余海报、路书缩略图 | 需脚本报告 | 按实际展示宽度生成 1280/820 两档；去掉大于 2× 展示尺寸的无用分辨率 | 每张 ≤200 KB，缩略图 ≤120 KB |

### WebP + 降级链接的落地方式

1. 保留 PNG 文件，但页面不自动请求它；删除 `baseImage.onerror` 中自动切 PNG 的分支。
2. WebP `onerror` 时调用现有 `showFallback()`，状态文字说明“地图图片加载失败，请使用下方路书卡片”。
3. 在 fallback 中放 `<a href="./vendor/map-base.png" download>下载高清地图 PNG</a>`，只有用户主动点击才产生 3.6 MB 传输。
4. 验证旧浏览器/断网：地图区不裂开、卡片列表完整、focus 顺序不进入不可见地图。

## 每页图片总预算

预算指**页面主动加载的图片字节总和**，不含视频、字体、CSS/JS；懒加载图片计入“完整浏览预算”，不计首屏。CDN/浏览器缓存不作为放宽理由。

| 页面/场景 | 首屏图片预算 | 完整浏览图片预算 | 备注 |
|---|---:|---:|---|
| 首页 `index.html` | ≤350 KB | ≤700 KB | 宣传 poster 懒加载；SVG 内联 mascot 不占图片请求 |
| 路书 `roadbook/index.html` | ≤500 KB | ≤650 KB | 444 KB 地图为主；PNG 降级链接不计入自动加载；Leaflet 本地图标若使用另计 ≤100 KB |
| 清明 `qingming/index.html` | ≤300 KB | ≤1.4 MB | hero ≤220 KB；四张缩略图各 ≤120 KB；原卷 ≤500 KB；首屏不同时请求原卷 |
| 留言板 `guestbook.html` | ≤100 KB | ≤250 KB | GitHub 头像按 44px 显示，单张 ≤30 KB，最多 20 张 |
| 搜索页 | ≤100 KB | ≤200 KB | 搜索索引 JSON 另计，不属于图片 |
| 社交分享卡片 | — | ≤300 KB | og:image 1280 WebP ≤250 KB；文件可被外网抓取 |

发现单页超出预算时，优先缩小展示尺寸/生成响应式变体，其次才提高压缩比；不以明显噪点、断层换取达标。任何超过 500 KB 的图片在 CI 中警告，由维护者按优先级处理。

## 命名规则

沿用站点现有后缀习惯，不改变目录语义：

```text
<stem>-1280.webp   # 长边/宽度 1280，用于卡片、og:image、桌面 hero
<stem>-820.webp    # 宽度 820，用于移动端或小卡片
<stem>.webp        # 仅用于只有一个主尺寸的资产，例如 map-base
<stem>.png         # 需要无损或按需下载时保留
```

- 小写扩展名；同 stem、同后缀；不要 `-1`、`-final`、`copy`。
- 保留原图时放备份目录，不在公开目录制造 `orig`、`old`、`new` 多份。
- HTML 用 `srcset` + `sizes`；CSS 背景用媒体查询或 `image-set()`。始终提供 `width`/`height` 或 `aspect-ratio` 防抖动。
- `alt` 描述内容，不写“图片”“photo”；装饰图用空 alt 或 CSS 背景。
- OG 图片允许相对路径由页面脚本补全，但社交爬虫不支持 JS 时，正式上线应在构建/发布阶段生成绝对 URL；不在客户端代码写死仓库前缀。

## 工具命令

```bash
# 先看计划和预算，不写文件
python3 image-slim/opt_images.py roadbook/vendor --budget 500000 --to-webp --dry-run

# 正式生成 WebP；备份放到发布目录之外
python3 image-slim/opt_images.py roadbook/vendor --budget 500000 --to-webp \
  --backup-dir backups/images --report map-report.json
python3 image-slim/opt_images.py qingming/assets --budget 500000 --max-width 4096 \
  --backup-dir backups/images --report scroll-report.json
python3 image-slim/opt_images.py promo --budget 250000 --to-webp --max-width 1280 --variant-suffix \
  --backup-dir backups/images --report poster-report.json

# 已转为 WebP 的资产，仅修复仍超预算的文件（同格式幂等）
python3 image-slim/opt_images.py qingming/assets --budget 500000 --max-width 4096
```

报告字段：`file`、`output`、`backup`、`width`、`height`、`source_width`、`source_height`、`original_bytes`、`bytes`、`saved_bytes`、`saved_percent`、`status`、`reason`。`status` 为 `compressed / dry-run / skipped / failed`。

## 2026-12-17 实测基线

| 文件 | 实测字节 | 实测尺寸 |
|---|---:|---|
| `roadbook/vendor/map-base.png` | 3,756,899 | 2048×1536 |
| `roadbook/vendor/map-base.webp` | 451,690 | 1600×1200 |
| `qingming/assets/qingming-original.webp` | 1,026,008 | 10703×480 |
| `promo/poster_beta1.1.png` | 484,277 | 1920×1080 |

工具副本实测：清明原卷 quality 82 同尺寸输出 944,862 bytes，触发 500,000 字节断言并回滚；加 `--max-width 4096` 后输出 4096×184、123,060 bytes，断言通过。海报转 1280 WebP 可直接满足预算。以上数字用于验收，不作为线上已压缩的声明。

## 发布验收

1. 对照报告确认所有目标尺寸一致、输出 ≤ 预算、备份存在；抽查地图、长卷和海报的 100% 视图。
2. DevTools Network 按页面路径验证：首屏不加载原卷，不重复加载 JPG+WebP，不支持 WebP 时不自动下载 3.6 MB PNG。
3. 跑 `ci/checks.py`，处理 >500 KB 警告；确认没有把 `.image-backups` 发布到站点。
