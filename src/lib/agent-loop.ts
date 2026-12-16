/**
 * Transparent Lightweight Agent Loop for Lengchuang AI Desktop (Tauri v2)
 * - Streams via Rust native SSE (`chat_stream_start`) to https://www.prism-ai.cn/fastapi/v1/chat/completions
 * - Supports standard OpenAI tool_calls loop (local workspace FS/Shell + Prism Mall/News + SKILL.md + live MCP memory tools)
 * - Enforces dangerous-command approval guardrail before running write/destructive shell commands
 */
import { listen } from '@tauri-apps/api/event';
import { nativeJson, tauriApi } from './tauri';
import { memoryMcpClient } from './mcp-client';
import type { InstalledSkill, PendingApproval, ToolCallTrace } from '../types/prism';

const PRISM_AI_BASE = 'https://www.prism-ai.cn/ai';
const MAX_AGENT_STEPS = 12;

interface OpenAIMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  tool_calls?: Array<{
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
  }>;
  tool_call_id?: string;
}

interface StreamChunkEvent {
  streamId: string;
  kind: 'data' | 'done' | 'error';
  data: string;
}

const SAFE_READONLY_CMD_RE =
  /^\s*(ls|pwd|cat|head|tail|wc|find|grep|rg|git\s+(status|log|diff|branch)|node\s+-v|npm\s+-v|pnpm\s+-v|python3?\s+--version|rustc\s+--version|cargo\s+--version|echo\s+[^>|;]+)\b/i;

const DANGEROUS_CMD_RE =
  /\b(rm\s+-rf|rm\s+-r|sudo|mkfs|dd\s+if=|shutdown|reboot|chmod\s+-R|chown\s+-R|del\s+\/f|Remove-Item.*-Recurse|Format-Volume)\b|curl\s+.*\|\s*(ba)?sh/i;

function buildToolSchemas(enabledSkills: InstalledSkill[]) {
  const baseTools: Array<{
    type: 'function';
    function: { name: string; description: string; parameters: Record<string, unknown> };
  }> = [
    {
      type: 'function',
      function: {
        name: 'list_dir',
        description: '列出当前本地工作目录或子目录中的文件与文件夹。',
        parameters: {
          type: 'object',
          properties: {
            path: { type: 'string', description: '相对当前工作目录的路径（留空则列出工作目录根）' },
          },
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'read_file',
        description: '读取本地工作目录中的文本文件内容（最大 512KB）。',
        parameters: {
          type: 'object',
          properties: {
            path: { type: 'string', description: '文件相对路径或绝对路径' },
          },
          required: ['path'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'write_file',
        description: '创建或覆盖写入本地工作目录中的文本文件（自动创建父目录）。',
        parameters: {
          type: 'object',
          properties: {
            path: { type: 'string', description: '目标文件路径' },
            content: { type: 'string', description: '完整文件内容' },
          },
          required: ['path', 'content'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'edit_file',
        description: '精确替换本地文件中的一段文本。',
        parameters: {
          type: 'object',
          properties: {
            path: { type: 'string', description: '文件路径' },
            old_text: { type: 'string', description: '原文件中精确匹配的文本片段' },
            new_text: { type: 'string', description: '替换后的新文本' },
          },
          required: ['path', 'old_text', 'new_text'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'search_files',
        description: '在本地工作目录中递归搜索文件名或文本内容。',
        parameters: {
          type: 'object',
          properties: {
            query: { type: 'string', description: '搜索关键词' },
          },
          required: ['query'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'run_command',
        description: '在当前本地工作目录执行本机终端命令（macOS zsh / Windows PowerShell UTF-8）。写操作或高危命令会先向用户请求审批。',
        parameters: {
          type: 'object',
          properties: {
            command: { type: 'string', description: '要执行的 Shell 命令' },
          },
          required: ['command'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'prism_ai_shop',
        description: '调用棱创商城 AI 三平台比价接口，同步检索棱创自有现货、京东与淘宝实时报价。',
        parameters: {
          type: 'object',
          properties: {
            prompt: { type: 'string', description: '自然语言购物需求描述' },
          },
          required: ['prompt'],
        },
      },
    },
    {
      type: 'function',
      function: {
        name: 'prism_fetch_news',
        description: '拉取棱视资讯最新全球科技、AI 与财经热点快讯。',
        parameters: {
          type: 'object',
          properties: {
            query: { type: 'string', description: '可选筛选关键词' },
          },
        },
      },
    },
  ];

  if (enabledSkills.length > 0) {
    baseTools.push({
      type: 'function',
      function: {
        name: 'load_skill',
        description: '按需加载某个已安装 SKILL.md 技能的完整执行指南正文。',
        parameters: {
          type: 'object',
          properties: {
            slug: { type: 'string', description: '技能标识 slug' },
          },
          required: ['slug'],
        },
      },
    });
  }

  // Register live lengchuang-memory MCP tools
  if (memoryMcpClient.isConnected) {
    for (const mcpTool of memoryMcpClient.availableTools) {
      baseTools.push({
        type: 'function',
        function: {
          name: `mcp__${mcpTool.name}`,
          description: `[棱创共享记忆 MCP] ${mcpTool.description}`,
          parameters: mcpTool.inputSchema,
        },
      });
    }
  }

  return baseTools;
}

function buildSystemPrompt(
  workdir: string,
  enabledSkills: InstalledSkill[],
  preloadedSkillBlock: string
): string {
  const skillsCatalog =
    enabledSkills.length > 0
      ? enabledSkills.map((s) => `- \`/${s.slug}\`: ${s.description}`).join('\n')
      : '（当前无已启用技能）';

  const mcpNote = memoryMcpClient.isConnected
    ? `已连接 \`lengchuang-memory\` 共享记忆 MCP（${memoryMcpClient.availableTools.length} 个工具可用，均以 \`mcp__\` 前缀注册），可在需要回忆或沉淀项目上下文时直接调用。`
    : '当前未连接共享记忆 MCP。';

  return `你是「棱创 AI 桌面版」本地智能助手，运行在用户的个人电脑上。
当前本地工作目录：\`${workdir}\`
当前共享记忆状态：${mcpNote}

## 可用技能目录（渐进式加载：命中意图时请先调 load_skill 读取完整规范）
${skillsCatalog}
${preloadedSkillBlock}

## 工作准则
- 优先使用简洁、清晰、结构化的中文回复。
- 操作本地文件前尽量先只读查看目录或文件，避免覆盖用户未确认的重要数据。
- 严禁在回复或命令中打印任何明文 API Key / Token / 密钥。`;
}

async function runSingleStreamTurn(params: {
  baseUrl: string;
  apiKey: string;
  model: string;
  messages: OpenAIMessage[];
  tools: ReturnType<typeof buildToolSchemas>;
  onTextDelta: (delta: string) => void;
  onStreamId: (id: string) => void;
}): Promise<{
  text: string;
  toolCalls: Array<{ id: string; name: string; arguments: string }>;
  aborted: boolean;
}> {
  const streamId = `s_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  params.onStreamId(streamId);

  let text = '';
  let aborted = false;
  const toolAcc = new Map<number, { id: string; name: string; arguments: string }>();

  const payload = {
    model: params.model,
    messages: params.messages,
    tools: params.tools.length > 0 ? params.tools : undefined,
    stream: true,
  };

  return new Promise((resolve, reject) => {
    let unlistenFn: (() => void) | null = null;
    const cleanup = () => {
      if (unlistenFn) {
        unlistenFn();
        unlistenFn = null;
      }
    };

    listen<StreamChunkEvent>('chat-stream-event', (event) => {
      const ev = event.payload;
      if (ev.streamId !== streamId) return;

      if (ev.kind === 'error') {
        cleanup();
        reject(new Error(ev.data));
        return;
      }

      if (ev.kind === 'done') {
        if (ev.data === 'aborted') aborted = true;
        cleanup();
        const ordered = Array.from(toolAcc.entries())
          .sort((a, b) => a[0] - b[0])
          .map(([, tc]) => tc);
        resolve({ text, toolCalls: ordered, aborted });
        return;
      }

      try {
        const parsed = JSON.parse(ev.data) as {
          error?: { message?: string };
          choices?: Array<{
            delta?: {
              content?: string | null;
              tool_calls?: Array<{
                index?: number;
                id?: string;
                function?: { name?: string; arguments?: string };
              }>;
            };
          }>;
        };
        if (parsed.error?.message) {
          cleanup();
          reject(new Error(parsed.error.message));
          return;
        }
        const delta = parsed.choices?.[0]?.delta;
        if (!delta) return;

        if (typeof delta.content === 'string' && delta.content.length > 0) {
          text += delta.content;
          params.onTextDelta(delta.content);
        }

        if (Array.isArray(delta.tool_calls)) {
          for (const tc of delta.tool_calls) {
            const idx = typeof tc.index === 'number' ? tc.index : 0;
            const cur = toolAcc.get(idx) ?? {
              id: tc.id || `call_${idx}_${Date.now()}`,
              name: '',
              arguments: '',
            };
            if (tc.id) cur.id = tc.id;
            if (tc.function?.name) cur.name += tc.function.name;
            if (tc.function?.arguments) cur.arguments += tc.function.arguments;
            toolAcc.set(idx, cur);
          }
        }
      } catch {
        // Ignore malformed SSE keepalive frames
      }
    })
      .then((unlisten) => {
        unlistenFn = unlisten;
        return tauriApi.chatStreamStart({
          streamId,
          baseUrl: params.baseUrl,
          apiKey: params.apiKey,
          payloadJson: JSON.stringify(payload),
        });
      })
      .catch((err) => {
        cleanup();
        reject(err);
      });
  });
}

export interface RunAgentTurnParams {
  baseUrl: string;
  apiKey: string;
  model: string;
  workdir: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  userPrompt: string;
  enabledSkills: InstalledSkill[];
  sessionAutoApprovedShell: Set<string>;
  requestApproval: (approval: Omit<PendingApproval, 'resolve'>) => Promise<'allow' | 'allow_session' | 'deny'>;
  onUpdate: (content: string, toolTraces: ToolCallTrace[]) => void;
  onStreamId: (streamId: string | null) => void;
  isAborted: () => boolean;
}

export async function runAgentTurn(params: RunAgentTurnParams): Promise<{
  content: string;
  toolTraces: ToolCallTrace[];
}> {
  // Progressive skill preload if user explicitly invoked `/<slug>`
  let preloadedSkillBlock = '';
  const slashMatch = params.userPrompt.trim().match(/^\/([a-z0-9_-]+)/i);
  if (slashMatch) {
    const slug = slashMatch[1].toLowerCase();
    const matched = params.enabledSkills.find((s) => s.slug.toLowerCase() === slug);
    if (matched) {
      try {
        const md = await tauriApi.skillsReadMd(matched.slug);
        preloadedSkillBlock = `\n## 已点名激活的技能完整规范（/${matched.slug}）\n${md}\n`;
      } catch {
        // ignore
      }
    }
  }

  const tools = buildToolSchemas(params.enabledSkills);
  const messages: OpenAIMessage[] = [
    {
      role: 'system',
      content: buildSystemPrompt(params.workdir, params.enabledSkills, preloadedSkillBlock),
    },
    ...params.history.slice(-16).map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content: params.userPrompt },
  ];

  let accumulatedContent = '';
  const toolTraces: ToolCallTrace[] = [];

  for (let step = 0; step < MAX_AGENT_STEPS; step += 1) {
    if (params.isAborted()) break;

    let turnText = '';
    const turnRes = await runSingleStreamTurn({
      baseUrl: params.baseUrl,
      apiKey: params.apiKey,
      model: params.model,
      messages,
      tools,
      onStreamId: (id) => params.onStreamId(id),
      onTextDelta: (delta) => {
        turnText += delta;
        const preview = accumulatedContent ? `${accumulatedContent}\n\n${turnText}` : turnText;
        params.onUpdate(preview, [...toolTraces]);
      },
    });
    params.onStreamId(null);

    if (turnRes.text.trim()) {
      accumulatedContent = accumulatedContent
        ? `${accumulatedContent}\n\n${turnRes.text}`
        : turnRes.text;
      params.onUpdate(accumulatedContent, [...toolTraces]);
    }

    if (turnRes.aborted || turnRes.toolCalls.length === 0) {
      break;
    }

    // Append assistant tool_calls message
    messages.push({
      role: 'assistant',
      content: turnRes.text || null,
      tool_calls: turnRes.toolCalls.map((tc) => ({
        id: tc.id,
        type: 'function',
        function: { name: tc.name, arguments: tc.arguments },
      })),
    });

    // Execute each tool call sequentially with safety approval guardrail
    for (const tc of turnRes.toolCalls) {
      if (params.isAborted()) break;

      const trace: ToolCallTrace = {
        id: tc.id,
        name: tc.name,
        argsJson: tc.arguments,
        status: 'running',
      };
      toolTraces.push(trace);
      params.onUpdate(accumulatedContent, [...toolTraces]);

      let parsedArgs: Record<string, unknown> = {};
      try {
        parsedArgs = tc.arguments ? (JSON.parse(tc.arguments) as Record<string, unknown>) : {};
      } catch {
        parsedArgs = {};
      }

      let toolOutput = '';
      try {
        // Approval check for write_file / edit_file / non-readonly shell commands
        const needsApproval =
          tc.name === 'run_command' &&
          typeof parsedArgs.command === 'string' &&
          !SAFE_READONLY_CMD_RE.test(parsedArgs.command) &&
          (DANGEROUS_CMD_RE.test(parsedArgs.command) || !params.sessionAutoApprovedShell.has('shell'));

        if (needsApproval) {
          const cmdStr = String(parsedArgs.command || '');
          trace.status = 'pending_approval';
          params.onUpdate(accumulatedContent, [...toolTraces]);
          const decision = await params.requestApproval({
            id: tc.id,
            toolName: 'run_command',
            summary: DANGEROUS_CMD_RE.test(cmdStr)
              ? '高危终端命令审批（请仔细核对）'
              : '请求在本机终端执行命令',
            detail: cmdStr,
          });
          if (decision === 'deny') {
            trace.status = 'denied';
            trace.output = '用户拒绝了该命令执行。';
            params.onUpdate(accumulatedContent, [...toolTraces]);
            messages.push({ role: 'tool', tool_call_id: tc.id, content: trace.output });
            continue;
          }
          if (decision === 'allow_session' && !DANGEROUS_CMD_RE.test(cmdStr)) {
            params.sessionAutoApprovedShell.add('shell');
          }
          trace.status = 'running';
          params.onUpdate(accumulatedContent, [...toolTraces]);
        }

        if (tc.name === 'list_dir') {
          const rel = typeof parsedArgs.path === 'string' && parsedArgs.path.trim() ? parsedArgs.path.trim() : '';
          const isAbs = rel.startsWith('/') || /^[a-zA-Z]:[\\/]/.test(rel);
          const target =
            !rel || rel === '.' || rel === './'
              ? params.workdir
              : isAbs
                ? rel
                : `${params.workdir.replace(/[/\\]+$/, '')}/${rel.replace(/^\.\/+/, '')}`;
          const entries = await tauriApi.fsListDir(target, 150);
          toolOutput = JSON.stringify(entries, null, 2);
        } else if (tc.name === 'read_file') {
          toolOutput = await tauriApi.fsReadFile(params.workdir, String(parsedArgs.path || ''));
        } else if (tc.name === 'write_file') {
          const saved = await tauriApi.fsWriteFile(
            params.workdir,
            String(parsedArgs.path || ''),
            String(parsedArgs.content || '')
          );
          toolOutput = `已写入文件：${saved}`;
        } else if (tc.name === 'edit_file') {
          const edited = await tauriApi.fsEditFile(
            params.workdir,
            String(parsedArgs.path || ''),
            String(parsedArgs.old_text || ''),
            String(parsedArgs.new_text || '')
          );
          toolOutput = `已更新文件：${edited}`;
        } else if (tc.name === 'search_files') {
          const matches = await tauriApi.fsSearchFiles(params.workdir, String(parsedArgs.query || ''), 50);
          toolOutput = JSON.stringify(matches, null, 2);
        } else if (tc.name === 'run_command') {
          const res = await tauriApi.shellRun(params.workdir, String(parsedArgs.command || ''), 60);
          toolOutput = [
            `exit_code: ${res.exitCode}${res.timedOut ? ' (timed out)' : ''}`,
            res.stdout ? `stdout:\n${res.stdout}` : '',
            res.stderr ? `stderr:\n${res.stderr}` : '',
          ]
            .filter(Boolean)
            .join('\n');
        } else if (tc.name === 'prism_ai_shop') {
          const data = await nativeJson<Record<string, unknown>>({
            method: 'POST',
            url: `${PRISM_AI_BASE}/api/ecosystem/mall/ai-shop`,
            body: { prompt: String(parsedArgs.prompt || '') },
            timeoutMs: 35_000,
          });
          toolOutput = JSON.stringify(data).slice(0, 12_000);
        } else if (tc.name === 'prism_fetch_news') {
          const q = typeof parsedArgs.query === 'string' && parsedArgs.query.trim()
            ? `?q=${encodeURIComponent(parsedArgs.query.trim())}`
            : '';
          const data = await nativeJson<Record<string, unknown>>({
            method: 'GET',
            url: `${PRISM_AI_BASE}/api/ecosystem/news${q}`,
            timeoutMs: 25_000,
          });
          toolOutput = JSON.stringify(data).slice(0, 12_000);
        } else if (tc.name === 'load_skill') {
          toolOutput = await tauriApi.skillsReadMd(String(parsedArgs.slug || ''));
        } else if (tc.name.startsWith('mcp__')) {
          const realName = tc.name.slice(5);
          toolOutput = await memoryMcpClient.callTool(realName, parsedArgs);
        } else {
          toolOutput = `未知工具: ${tc.name}`;
        }

        trace.status = 'completed';
        trace.output = toolOutput.slice(0, 2000);
      } catch (err) {
        trace.status = 'error';
        toolOutput = `工具执行出错: ${err instanceof Error ? err.message : String(err)}`;
        trace.output = toolOutput;
      }

      params.onUpdate(accumulatedContent, [...toolTraces]);
      messages.push({
        role: 'tool',
        tool_call_id: tc.id,
        content: toolOutput.slice(0, 14_000),
      });
    }
  }

  return { content: accumulatedContent, toolTraces };
}
