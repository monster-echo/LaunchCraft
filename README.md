# LaunchCraft Studio

三端应用商店上架资料、真实竞品模板库与 Web MCP 工作台 — 面向 **Apple App Store**、**Google Play** 与 **鸿蒙 AppGallery** 的一站式发版视觉与合规工作室。

## 核心能力

- **真实上架信息即模板（Live Store Templates）**
  - 内置头部标杆 App（Royal Match、Block Blast!、Duolingo、Notion、ChatGPT、Strava 等）的**真实线上商店信息**（真实图标、实拍上架截图、评分、开发者、简介与更新日志）。
  - 支持 **US 美区 / CN 国区 / JP 日区 / GB 英区** 实时切换与刷新。
  - 支持**搜索任意已上架 App** 或直接粘贴 **App Store / Google Play 链接**，抓取真实上架资料并自动拆解为可复用的商业视觉模板（同时支持上传参考截图提取）。
- **三端商店实景画布 & Gemini Visual Copilot**
  - 实景对照 Apple 6.3" 搜索三联 / 详情页、Google Play 1024×500 置顶大图安全区（15% 外边距 + 居中播放键避让）、鸿蒙 AppGallery 17 字简介与 1080×1920 截图规范。
  - 选中任意截图、图标或置顶大图后，右侧 Gemini Visual Copilot 会结合**当前真实参考模板的实拍截图**调用 Nano Banana 3 进行对话式改图与文案优化，支持一键撤回、本地换图与 24-bit 不透明精确像素导出。
- **27 项三端防拒审红线实时校验**
  - 覆盖 Apple 关键词去空格/不重叠、6.3" 灵动岛像素、886×1920 App Preview、ATT / PrivacyInfo / UIScene、根域名 `app-ads.txt` 实时探测；Google Play 16KB Page Size、`extractNativeLibs`、AD_ID & Data Safety；鸿蒙 17 字简介、极限词与跨商店词拦截、ICP/软著/隐私合规。
- **实时 Streamable HTTP Web MCP 服务**
  - 一键发布当前项目为 JSON-RPC 2.0 MCP 端点（`/api/mcp/:packageId`），供 Cursor / Claude / Antigravity 直接调用 `get_listing_package`、`get_audit_manifest`、`validate_store_compliance`、`get_platform_asset_specs`、`export_fastlane_metadata`，并支持下载标准 `listing-package.json`、`audit-manifest.json` 与 `app-ads.txt`。
- **云端同步 + 访客本地持久化**
  - 支持 Firebase Google 登录自动云端同步，未登录时自动持久化至浏览器 `localStorage`。

## 快速开始

### 1. 安装依赖

```bash
npm install
```

### 2. 配置环境变量

复制 `.env.example` 为 `.env` 并填入你的 `GEMINI_API_KEY`（未配置 Key 时仍可正常使用真实商店模板抓取、三端预览、27 项合规校验与 Web MCP 导出）：

```bash
cp .env.example .env
```

可选模型覆盖变量：
- `GEMINI_TEXT_MODEL`（默认 `gemini-helium`）
- `GEMINI_IMAGE_MODEL`（默认 `gemini-nano-banana-3`）

### 3. 本地开发与验证

```bash
# 启动开发服务器（Express API + Vite HMR，默认端口 3000）
npm run dev

# 运行 TypeScript 类型检查
npm run lint

# 运行单元测试
npm test

# 构建生产包并运行
npm run build
npm start
```

## 主要后端 API

| 接口 | 说明 |
| --- | --- |
| `GET /api/health` | 服务健康检查与 Gemini 模型配置状态 |
| `GET /api/store/curated?country=us\|cn\|jp\|gb` | 批量拉取并缓存精选真实已上架 App 的商店信息 |
| `GET /api/store/search?term=...&country=...` | 搜索 App Store 真实已上架应用 |
| `POST /api/store/lookup` | 解析并抓取 App Store 链接/ID 或 Google Play 链接的真实上架信息 |
| `POST /api/ai/template-from-store` | 将真实商店上架信息转化为可复用模板（有 Key 时启用 Gemini 多模态拆解） |
| `POST /api/github/analyze` | 分析公开 GitHub 仓库与截图并生成三端元数据 |
| `POST /api/ai/studio-chat` | Gemini Visual Copilot 对话式改图与文案微调（支持携带真实参考模板实图） |
| `POST /api/utils/check-app-ads` | SSRF 加固的 `https://<root-domain>/app-ads.txt` 实时探测 |
| `POST /api/mcp/publish` & `POST /api/mcp/:packageId` | 发布并调用 Streamable HTTP JSON-RPC 2.0 MCP 服务 |
