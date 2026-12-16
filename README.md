<p align="center">
  <img src="public/logo.png" alt="棱创AI 桌面版" height="56" />
</p>

<h1 align="center">棱创AI 桌面版 · LengChuang Desktop</h1>

<p align="center">
  <strong>轻量原生跨平台（macOS + Windows）桌面端 AI Agent 工作台</strong><br />
  基于 Tauri v2 + Rust 原生内核（安装包仅 ~7 MB），集成本机文件与终端直操、棱创云沙箱实时预览与双向拉推、国内 3 折直连模型网关、标准 <code>SKILL.md</code> 技能广场、多端共享记忆 MCP 以及棱创商城 / 棱视资讯 / AI 创意工坊。
</p>

<p align="center">
  <a href="https://www.prism-ai.cn/ai"><img src="https://img.shields.io/badge/在线官网-prism--ai.cn%2Fai-1d4ed8?style=flat-square&logo=googlechrome&logoColor=white" alt="在线官网" /></a>
  <a href="https://www.prism-ai.cn/ai/download"><img src="https://img.shields.io/badge/桌面版下载-macOS_%2B_Windows-111214?style=flat-square&logo=apple&logoColor=white" alt="桌面版下载" /></a>
  <a href="https://github.com/xaiojie/lengchuang-ai"><img src="https://img.shields.io/badge/主站仓库-lengchuang--ai-4f46e5?style=flat-square&logo=github&logoColor=white" alt="主站仓库" /></a>
  <a href="https://github.com/xaiojie/lengchuang-desktop/actions"><img src="https://img.shields.io/badge/双端_CI-macOS_%2B_Windows-0e7a5f?style=flat-square&logo=githubactions&logoColor=white" alt="双端 CI" /></a>
  <a href="https://github.com/xaiojie/lengchuang-desktop/releases"><img src="https://img.shields.io/badge/Releases-v1.0.0-f59e0b?style=flat-square&logo=github&logoColor=white" alt="Releases" /></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Tauri-v2-FFC131?style=flat-square&logo=tauri&logoColor=111214" alt="Tauri v2" />
  <img src="https://img.shields.io/badge/Rust-Native_Core-000000?style=flat-square&logo=rust&logoColor=white" alt="Rust" />
  <img src="https://img.shields.io/badge/React-19.1-61DAFB?style=flat-square&logo=react&logoColor=111827" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 5.8" />
  <img src="https://img.shields.io/badge/Vite-6.4-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite 6" />
  <img src="https://img.shields.io/badge/Installer-~7_MB-10b981?style=flat-square" alt="Installer Size ~7 MB" />
  <img src="https://img.shields.io/badge/MCP-Streamable_HTTP_(9_Tools)-8b5cf6?style=flat-square" alt="MCP Streamable HTTP" />
  <img src="https://img.shields.io/badge/License-MIT-3b82f6?style=flat-square" alt="MIT License" />
</p>

---

## 目录

- [核心亮点（六大原生体验）](#核心亮点六大原生体验)
- [本机电脑 ↔ 棱创云沙箱双向联动](#本机电脑--棱创云沙箱双向联动)
- [预置 6 大官方 SKILL.md 技能](#预置-6-大官方-skillmd-技能)
- [功能全景矩阵](#功能全景矩阵)
- [系统架构](#系统架构)
- [目录结构](#目录结构)
- [本地开发与双端打包](#本地开发与双端打包)
- [关联仓库与协议](#关联仓库与协议)

---

## 核心亮点（六大原生体验）

1. **Tauri v2 原生极轻架构（~7 MB 双端安装包）**
   - 彻底告别百兆 Electron 运行时，基于 Rust + 系统原生 WebView，冷启动秒开、内存占用极低，原生支持 **macOS（Apple Silicon + Intel `.dmg`）** 与 **Windows（64 位 NSIS `.exe`）**。
   - 内置全局呼出快捷键（macOS `Option + Space` / Windows `Alt + Space`）、系统托盘常驻、自定义协议 `lengchuang://` 唤起与后台任务完成系统通知。
   - 遵循棱创编辑风双主题规范（浅色暖纸面 `#fbfbf9` / 深色石墨 `#0b0c0e` / 跟随系统），支持国内直连（自动绕过本机失效代理，零梯子直连 `prism-ai.cn`）。

2. **统一登录弹窗 + 零门槛 3 折直连网关**
   - 应用内原生登录弹窗支持 **邮箱密码登录**、**新账号注册（含图形验证码与 6 位邮箱验证码）** 以及 **浏览器一键免密授权（`lengchuang://` Deep Link）** 三种方式。
   - 登录后自动获取专属 **棱创 3 折 OpenAI 兼容网关**（`https://www.prism-ai.cn/fastapi/v1`，实时同步 Claude / GPT / Gemini / DeepSeek 共 13 款主力模型），无需手动配置 API Key；亦可在设置中配置自定义兼容通道。
   - 退出登录后自动按账号隔离并清空侧边栏会话与云端资产，保障多账号隐私安全。

3. **与网页版工作台实时双同步 + 完整原生个人中心**
   - 登录后自动同步网页版的 **最近对话**（`/api/chat/sessions`，支持继续对话、内联重命名、删除回写）与 **最近项目树**（`/api/projects` + 子对话线程 `/api/projects/:id/threads`）。
   - 内置原生 **个人中心**，在桌面端内直接查看与管理：头像与昵称修改、云端项目与源码存储统计、积分钱包与变动流水明细、兑换码即时兑换、创作者应用变现收益、按项目筛选的模型调用用量，以及 3 折 API Token / MCP 共享记忆条目增删查。

4. **默认「本机电脑」+ 可选「棱创云沙箱」双引擎**
   - **本机电脑（默认）**：直接在用户授权的工作目录（默认 `~/Documents/棱创工作区`）读写代码与文档、全文检索并执行本机终端命令（自动适配 macOS `zsh` 与 Windows `PowerShell` UTF-8），高危终端命令均受内联审批护栏保护。
   - **棱创云服务器（可选）**：点击侧边栏任意云端项目自动切入云服务器分屏工作台——左侧直接向云服务器发指令改代码，右侧支持可拖拽调宽的 **实时画面预览**、**可折叠云端文件目录树** 与 **一键发布公网**。

5. **完整 `SKILL.md` 技能中心 + 多端共享记忆 MCP**
   - 遵循标准 `SKILL.md` 渐进式加载规范：平时仅注入已启用技能的 `name + description`，命中任务或聊天框 `/skill` 点名时按需读取全文。
   - 覆盖 4 大板块：**官方预置 6 大技能**、**云端技能广场**（搜索 & 一键安装）、**发布我的技能**（桌面端直接发布分享至社区）、**扫描本机技能**（自动发现 `~/.agents/skills`、`~/.claude/skills`、`~/.codex/skills` 一键导入）。
   - 登录后自动连接 `lengchuang-memory` Streamable HTTP MCP（9 个标准工具），并在「AI 工坊 & CLI」页支持一键将 3 折网关与共享记忆写入本机 **Claude Code** / **Codex CLI**。

6. **棱创生态工作台无缝融合**
   - **棱创商城**：默认展示在售自有现货货架与分类筛选，支持一句话自然语言 **棱创现货 + 京东 + 淘宝** 三平台实时比价，一键发回本地 Agent 生成选购报告。
   - **棱视资讯**：编辑风杂志排版（头条聚焦 + Top 3 热点速递 + 频道筛选），支持将单条资讯或今日热点一键交由本地 Agent 生成本地 Markdown 研报。
   - **AI 创意工坊**：内置 **Seedance AI 文生视频**（同步云端视频作品库与首帧封面播放）与 **AI 创意生图**（同步云端画廊与直接出图）。

---

## 本机电脑 ↔ 棱创云沙箱双向联动

```text
  左侧点击云端项目 ──► 自动进入「云服务器模式」分屏工作台
                         ├─ 左栏：同步云端对话历史，直接向云服务器发指令改代码
                         ├─ 右栏：实时运行预览 (/ai/p/<id>) + 可折叠云端目录树 + 发布公网
                         │
                         ▼ 点击「拉取到本地开发」
                   选择本机目标父目录 ──► Rust 原生拉取云端源码到本地文件夹
                         │                并自动绑定「本地目录 ↔ 云项目」关联
                         ▼ 自动切换「本机电脑模式」
                   本机直操文件 & 终端（审批护栏保护）高效开发调试
                         │
                         ▼ 点击「同步推回云端」
                   SHA-256 增量分批上传 ──► 自动构建并更新固定公网链接
```

---

## 预置 6 大官方 `SKILL.md` 技能

| 技能标识（`/skill`） | 核心用途 |
|---|---|
| `/prism-smart-shop` | 棱创商城现货 + 京东 / 淘宝三平台自然语言比价与采购建议 |
| `/prism-news-analyst` | 拉取棱视资讯全球科技/财经热点，在本地工作区生成结构化 Markdown 研报 |
| `/prism-video-publisher` | 策划 Seedance AI 短视频分镜提示词，并自动匹配棱视发现 7 大频道发布 |
| `/local-office-organizer` | 只读盘点本机文档、表格与文件夹结构，给出可回滚的分类归档方案 |
| `/fullstack-cloud-publisher` | 本机全栈应用开发自测后，一键 SHA-256 增量推送到棱创云沙箱发布变现 |
| `/cli-memory-bootstrapper` | 检测并引导本机 Claude Code / Codex CLI 一键接入 3 折网关与多端共享记忆 |

---

## 功能全景矩阵

| 模块 | 核心能力 |
|---|---|
| **智能工作区（本机）** | 多轮 SSE 流式对话、工具调用透明轨迹折叠卡片、本机文件读写/检索、跨平台终端与危险命令审批护栏、`/skill` 快捷点名、13 款实时模型切换、右侧文件与 MCP 状态抽屉 |
| **云服务器工作台** | 侧边栏项目树点击自动切云、云端对话发送与任务轮询、可拖拽左右分栏、全栈实时预览与容器一键唤醒、可折叠云端文件目录树、一键发布公网、拉取到本地 / 推本地上云双向同步 |
| **技能 & MCP 中心** | 预置 6 大官方技能、云端技能广场搜索与安装、本地目录读取并发布社区技能、扫描 `~/.agents` / `~/.claude` / `~/.codex` 外部技能、共享记忆 MCP 实时握手与 9 工具状态展示 |
| **生态直通工作台** | 棱创商城自有现货货架 + 三平台 AI 比价、棱视资讯编辑风杂志速报、AI 视频（Seedance 首帧封面播放与文生视频）、AI 生图画廊、Claude Code / Codex 一键协同配置 |
| **个人中心与账号** | 统一登录/注册/浏览器授权弹窗、账号会话完全隔离、头像与昵称同步、积分钱包与流水、兑换码即时核销、创作者变现收益、按项目筛选模型用量、API/MCP 令牌管理与共享记忆库 CRUD |

---

## 系统架构

```text
lengchuang-desktop (Tauri v2 Native App · macOS + Windows)
  ├─ Frontend (React 19 + TypeScript + Vite 6 + Zustand)
  │    ├─ Editorial Dual Theme (Light Warm Paper / Dark Graphite / System)
  │    ├─ Lightweight Agent Loop (SSE Streaming + Tool Calling + Approval Guardrail)
  │    ├─ Progressive SKILL.md Loader & Streamable HTTP JSON-RPC 2.0 MCP Client
  │    └─ Views: Workspace / CloudSandbox / SkillsHub / Mall / News / Studio / Profile
  │
  └─ Rust Native Core (src-tauri/)
       ├─ lib.rs            (Single-Instance, lengchuang:// Deep Link, Alt/Option+Space, Tray)
       ├─ commands_fs.rs    (Local FS, Search, zsh/PowerShell UTF-8 Shell, SKILL.md Scanner)
       ├─ commands_prism.rs (Direct-Connect no_proxy HTTP, SHA-256 Push, Cloud Pull, CLI Bootstrap)
       └─ commands_chat.rs  (CORS-Free Native Reqwest SSE Streaming & Abort)
             │
             ▼ HTTPS Domestic Direct Connect (https://www.prism-ai.cn)
       ├─ 棱创 AI 主站 (/ai/api/*)      — SSO、对话/项目同步、云沙箱、技能广场、个人中心、商城/资讯/工坊
       ├─ 3 折模型网关 (/fastapi/v1)    — Claude / OpenAI / Gemini / DeepSeek 统一通道
       └─ 共享记忆 MCP (/ai/api/mcp/memory) — 跨桌面端 / 网页端 / Claude Code / Codex 实时记忆底座
```

---

## 目录结构

```text
├─ .github/workflows/
│   └─ release.yml                GitHub Actions 双端并行构建（macOS arm64/x64 .dmg + Windows x64 .exe）
├─ public/
│   └─ logo.png                   棱创 AI 品牌图标
├─ src/
│   ├─ components/
│   │   ├─ AuthModal.tsx          统一原生登录弹窗（邮箱密码登录 / 注册 / 浏览器一键授权）
│   │   ├─ Sidebar.tsx            对齐网页版的侧边栏（同步云端对话 + 项目树 + 账号与个人中心入口）
│   │   ├─ WorkspaceView.tsx      本机电脑智能工作区（流式对话、工具轨迹、审批护栏、模型与技能选择器）
│   │   ├─ CloudSandboxView.tsx   棱创云服务器分屏工作台（云对话、可拖拽分栏、实时预览、云端目录树、拉取到本地）
│   │   ├─ PushToCloudModal.tsx   本地项目 SHA-256 增量推云发布弹窗
│   │   ├─ SkillsHubView.tsx      4 板块 SKILL.md 技能与 MCP 中心
│   │   ├─ EcosystemViews.tsx     棱创商城货架与比价、棱视资讯杂志页、AI 视频/生图工坊与外部 CLI 协同
│   │   ├─ ProfileView.tsx        原生个人中心（资料、钱包流水、兑换码、创作者收益、用量、Token 与记忆库）
│   │   ├─ RightDrawer.tsx        本机工作区目录与 MCP 在线工具抽屉
│   │   └─ SettingsModal.tsx      主题、默认工作目录、自定义通道覆盖与快捷键设置
│   ├─ lib/
│   │   ├─ agent-loop.ts          多轮工具调度、危险命令审批与渐进式 SKILL.md 注入引擎
│   │   ├─ mcp-client.ts          Streamable HTTP JSON-RPC 2.0 共享记忆客户端
│   │   ├─ official-skills.ts     内置 6 大官方 SKILL.md 技能包
│   │   └─ tauri.ts               前端类型安全 IPC 桥接
│   ├─ store/app-store.ts         Zustand 全局状态、账号隔离持久化与云端双向同步
│   ├─ styles/app.css             棱创编辑风浅/深双主题样式系统
│   └─ types/prism.ts             核心领域模型定义
└─ src-tauri/
    ├─ Cargo.toml                 Rust 依赖与 release 体积优化配置
    ├─ tauri.conf.json            应用标识 (cn.prismai.desktop)、lengchuang:// 协议与双端打包配置
    ├─ capabilities/default.json  Tauri v2 最小权限声明
    └─ src/                       Rust 原生后端（窗口、托盘、深链、文件/终端、直连 HTTP、SSE、推拉同步）
```

---

## 本地开发与双端打包

### 环境要求
- **Node.js** `>= 22`
- **Rust** `stable`（`rustc` / `cargo`）
- macOS 需安装 Xcode Command Line Tools；Windows 需安装 Visual Studio C++ Build Tools 与 WebView2

### 本地开发
```bash
# 1. 安装前端依赖
npm install

# 2. 启动 Tauri 原生桌面开发窗口（支持热更新）
npm run tauri:dev
```

### 校验与本地构建
```bash
# TypeScript 类型检查 + Vite 生产打包
npm run build

# macOS 打包 .dmg 安装包
npx tauri build --bundles dmg

# Windows 打包 NSIS .exe 安装包
npx tauri build --bundles nsis
```

### 双端 CI 自动发布（GitHub Actions）
推送 `v*` 标签（或在 Actions 页面手动触发 `workflow_dispatch`）即可自动并行构建 **macOS Apple Silicon**、**macOS Intel** 与 **Windows 64 位** 三个平台的安装包并生成 Release：

```bash
git tag v1.0.0
git push origin v1.0.0
```

---

## 关联仓库与协议

- **棱创 AI 主站与云端底座**：[xaiojie/lengchuang-ai](https://github.com/xaiojie/lengchuang-ai)
- **在线体验官网**：https://www.prism-ai.cn/ai
- **开源协议**：MIT License
