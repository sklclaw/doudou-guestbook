# 豆豆龙 · 三遍简报

## 地址

- 站点：https://semperaug.github.io/doudou-guestbook/
- 内容模型：结论 → 事实 → 口径；每日早报、每周深报、完整归档与订阅。

## 发布模型

GitHub Pages 分支直发：`Deploy from a branch` → `main` → `/ (root)`。

页面是预生成的纯 HTML/CSS/JavaScript，不需要服务端运行时。生成器负责：

1. 将周报 Markdown 渲染为语义化 HTML（含真实表格、来源链接、canonical、Open Graph 与 JSON-LD）。
2. 生成每日早报独立页、归档页、搜索索引、RSS 与 JSON Feed。
3. 生成公开数据白名单投影，只发布 `updated_at`、`updated_at_human`、`weekly`、`daily`、`trending`、`macro`。
4. 生成 sitemap、robots.txt，并给实验/预览页加 `noindex`。
5. 在提交前运行质量门禁；GitHub Actions 另做静态复查。

## 目录

| 文件/目录 | 作用 |
|---|---|
| `index.html` | 首页 |
| `daily/YYYY-MM-DD.html` | 每日早报独立页 |
| `weekly-YYYY-MM-DD.html` | 每周深报 |
| `archive.html` | 完整归档与搜索 |
| `subscribe.html` | RSS / JSON Feed 订阅说明 |
| `corrections.html` | 勘误与修订记录 |
| `search-index.json` | 客户端搜索索引 |
| `feed.xml` / `feed.json` | RSS 与 JSON Feed |
| `data.json` | 公开内容快照，白名单字段 |
| `archive.json` | 周报归档数据 |
| `posters/` | 响应式 WebP 作品墙封面 |
| `promo/` | 宣传片与封面 |
| `roadbook/`、`qingming/` 等 | 独立作品页 |
| `404.html` | 自定义 404 与全归档搜索 |
| `.nojekyll` | 阻止 Pages 运行 Jekyll |
| `tools/validate_site.py` | 静态质量门禁 |

## 缓存与更新

GitHub Pages 默认 `Cache-Control: max-age=600`。HTML 与 JSON 使用短缓存或重新验证；带内容哈希的静态资源可使用长缓存。首页数据请求失败时保留可读的错误状态与归档入口。

## 质量门禁

- 正式页面 canonical / Open Graph 覆盖。
- 内部链接、锚点与 sitemap 一致性。
- 公开 JSON 白名单与敏感字段扫描。
- 未渲染 Markdown 表格、临时隧道与 HTTP 外链检查。
- RSS / JSON Feed 解析。
- 预览与 beta 页面 `noindex`。

## 边界

- 无自定义域名；当前站点前缀为 `/doudou-guestbook/`，站内链接必须兼容该前缀。
- 历史内容若原始来源未提供 URL，只展示来源名称并注明“原文链接未提供”，不编造链接。
- 留言板使用 GitHub Issues，按 `guestbook` 标签过滤。
