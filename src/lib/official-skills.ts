export interface OfficialSkillSeed {
  slug: string;
  title: string;
  description: string;
  category: string;
  runtime: 'local' | 'cloud' | 'any';
  skillMd: string;
}

export const OFFICIAL_SKILLS: OfficialSkillSeed[] = [
  {
    slug: 'prism-smart-shop',
    title: '棱创三平台智能导购与比价',
    description: '自然语言描述购物需求，同步检索棱创商城自有现货、京东与淘宝实时报价并生成采购建议。',
    category: 'shopping',
    runtime: 'any',
    skillMd: `---
name: prism-smart-shop
description: 自然语言描述购物需求，同步检索棱创商城自有现货、京东与淘宝实时报价并生成采购建议。
category: shopping
runtime: any
---

# 棱创三平台智能导购与比价

1. 提炼品类、预算上限、核心规格与偏好品牌。
2. 调用 \`prism_ai_shop\` 工具（或棱创商城视图）获取自有现货 / 京东 / 淘宝实时报价。
3. 按「渠道 | 商品型号 | 实时价格 | 核心优势 | 推荐指数」输出 Markdown 对比表。
4. 如用户需要留档，可写入当前本机工作目录 \`purchase-comparison.md\`。
`,
  },
  {
    slug: 'prism-news-analyst',
    title: '棱视资讯全球热点与本地研报',
    description: '拉取棱视资讯全球科技与财经快讯，提炼信号、产业链影响，并支持生成本地结构化研报。',
    category: 'news',
    runtime: 'any',
    skillMd: `---
name: prism-news-analyst
description: 拉取棱视资讯全球科技与财经快讯，提炼信号、产业链影响，并支持生成本地结构化研报。
category: news
runtime: any
---

# 棱视资讯全球热点与本地研报

1. 调用 \`prism_fetch_news\` 工具获取实时全球科技与财经快讯。
2. 区分「原文事实」与「趋势研判」，按「核心事件 / 关键数据 / 业务影响 / 关注指标」整理。
3. 如用户要求归档，将研报保存至当前工作目录 \`reports/prism-brief.md\`，并将核心结论写入 \`lengchuang-memory\` 共享记忆。
`,
  },
  {
    slug: 'prism-video-publisher',
    title: 'AI 视频创作与棱视发现一键归类发布',
    description: '策划 Seedance AI 短视频分镜脚本与精准提示词，联动棱创 AI 创意工坊出片并归类发到棱视发现 7 频道。',
    category: 'media',
    runtime: 'any',
    skillMd: `---
name: prism-video-publisher
description: 策划 Seedance AI 短视频分镜脚本与精准提示词，联动棱创 AI 创意工坊出片并归类发到棱视发现 7 频道。
category: media
runtime: any
---

# AI 视频创作与棱视发现归类发布

1. 明确目标受众、时长（5s/10s/15s）、画幅比例与视觉风格。
2. 输出完整 Seedance 镜头脚本（主体动作、运镜、光影与材质细节）。
3. 自动匹配棱视发现 7 频道之一并撰写高点击标题与标签。
4. 可在工作目录 \`video-scripts/\` 归档脚本供批量复用。
`,
  },
  {
    slug: 'local-office-organizer',
    title: '本机办公文档批处理与智能归档',
    description: '批量整理本机文件夹、规范命名、提取汇总文档要点，执行前先给方案并生成可回滚清单。',
    category: 'office',
    runtime: 'local',
    skillMd: `---
name: local-office-organizer
description: 批量整理本机文件夹、规范命名、提取汇总文档要点，执行前先给方案并生成可回滚清单。
category: office
runtime: local
---

# 本机办公文档批处理与智能归档

1. 先只读扫描目标文件夹结构与文件分布，输出清晰的整理对照方案。
2. 禁止直接永久删除用户文档；待清理文件先移入 \`_archived_to_review/\`。
3. 兼容 macOS \`zsh\` 与 Windows PowerShell UTF-8。
4. 完成后输出 \`organize-manifest.json\` 方便一键回滚。
`,
  },
  {
    slug: 'fullstack-cloud-publisher',
    title: '本地全栈开发与一键推棱创云发布',
    description: '在本机开发与自测全栈 Web 应用，完成后一键 SHA-256 增量推云并发布独立公网网址。',
    category: 'fullstack',
    runtime: 'any',
    skillMd: `---
name: fullstack-cloud-publisher
description: 在本机开发与自测全栈 Web 应用，完成后一键 SHA-256 增量推云并发布独立公网网址。
category: fullstack
runtime: any
---

# 本地全栈开发与一键推棱创云发布

1. 采用清晰可构建的全栈结构（含 \`package.json\` 构建与启动脚本），遵循编辑风现代 Web 规范。
2. 推送前运行 \`tsc --noEmit\` 与构建校验，确认无报错且无硬编码密钥。
3. 引导用户点击输入框上方「一键推云发布」同步至棱创云沙箱并发布公网链接 \`/p/<id>/\`。
`,
  },
  {
    slug: 'cli-memory-bootstrapper',
    title: '本机 Claude Code / Codex 一键接入棱创生态',
    description: '检测本机 Claude Code / Codex 环境，一键接入棱创 3 折直连网关与 lengchuang-memory 共享记忆。',
    category: 'devtools',
    runtime: 'local',
    skillMd: `---
name: cli-memory-bootstrapper
description: 检测本机 Claude Code / Codex 环境，一键接入棱创 3 折直连网关与 lengchuang-memory 共享记忆。
category: devtools
runtime: local
---

# 本机 Claude Code / Codex 一键接入棱创生态

1. 探测本机 \`claude\` / \`codex\` 命令与配置文件路径。
2. 引导用户在「视频 & CLI」页点击「一键接入」自动备份原配置并写入 3 折网关与共享记忆 MCP。
3. 严禁在对话或终端日志中打印任何明文 API Key / Token。
`,
  },
];

export const OFFICIAL_SKILL_SLUGS = OFFICIAL_SKILLS.map((s) => s.slug);
