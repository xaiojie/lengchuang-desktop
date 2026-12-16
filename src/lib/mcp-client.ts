/**
 * Lightweight Streamable HTTP MCP Client (JSON-RPC 2.0)
 * Connects directly to https://www.prism-ai.cn/ai/api/mcp/memory via Rust native HTTP (zero CORS).
 */
import { nativeHttp } from './tauri';
import type { McpToolDef } from '../types/prism';

export class StreamableMcpClient {
  private url = '';
  private token = '';
  private sessionId: string | null = null;
  private reqId = 1;
  private tools: McpToolDef[] = [];
  private connected = false;

  get isConnected(): boolean {
    return this.connected;
  }

  get availableTools(): McpToolDef[] {
    return this.tools;
  }

  private parseRpcResponse(body: string): Record<string, unknown> {
    const trimmed = body.trim();
    if (!trimmed) return {};
    if (trimmed.startsWith('{')) {
      return JSON.parse(trimmed) as Record<string, unknown>;
    }
    // Streamable HTTP may return text/event-stream with `data: {...}`
    const lines = trimmed.split(/\r?\n/);
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      const line = lines[i].trim();
      if (line.startsWith('data:')) {
        const jsonPart = line.slice(5).trim();
        if (jsonPart && jsonPart.startsWith('{')) {
          return JSON.parse(jsonPart) as Record<string, unknown>;
        }
      }
    }
    return {};
  }

  private async rpc(method: string, params?: Record<string, unknown>): Promise<Record<string, unknown>> {
    const id = this.reqId++;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      Authorization: `Bearer ${this.token}`,
    };
    if (this.sessionId) {
      headers['Mcp-Session-Id'] = this.sessionId;
    }

    const res = await nativeHttp({
      method: 'POST',
      url: this.url,
      headers,
      body: {
        jsonrpc: '2.0',
        id,
        method,
        ...(params ? { params } : {}),
      },
      timeoutMs: 20_000,
    });

    if (res.headers['mcp-session-id']) {
      this.sessionId = res.headers['mcp-session-id'];
    }
    if (!res.ok) {
      throw new Error(`MCP ${method} 失败 (HTTP ${res.status})`);
    }
    const parsed = this.parseRpcResponse(res.body);
    if (parsed.error && typeof parsed.error === 'object') {
      const errObj = parsed.error as { message?: string };
      throw new Error(errObj.message || `MCP ${method} 返回错误`);
    }
    return (parsed.result as Record<string, unknown>) || {};
  }

  async connect(url: string, token: string): Promise<McpToolDef[]> {
    this.url = url;
    this.token = token;
    this.sessionId = null;
    this.connected = false;
    this.tools = [];

    if (!url || !token) return [];

    await this.rpc('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'lengchuang-desktop', version: '1.0.0' },
    });

    const listRes = await this.rpc('tools/list', {});
    const rawTools = Array.isArray(listRes.tools) ? listRes.tools : [];
    this.tools = rawTools
      .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
      .map((t) => ({
        name: String(t.name || ''),
        description: String(t.description || ''),
        inputSchema:
          t.inputSchema && typeof t.inputSchema === 'object'
            ? (t.inputSchema as Record<string, unknown>)
            : { type: 'object', properties: {} },
      }))
      .filter((t) => Boolean(t.name));

    this.connected = true;
    return this.tools;
  }

  disconnect(): void {
    this.connected = false;
    this.tools = [];
    this.sessionId = null;
  }

  async callTool(name: string, args: Record<string, unknown>): Promise<string> {
    if (!this.connected) {
      throw new Error('lengchuang-memory MCP 尚未连接');
    }
    const result = await this.rpc('tools/call', { name, arguments: args });
    const content = Array.isArray(result.content) ? result.content : [];
    const texts = content
      .map((c) => {
        if (c && typeof c === 'object' && 'text' in c) {
          return String((c as { text?: unknown }).text || '');
        }
        return JSON.stringify(c);
      })
      .filter(Boolean);
    return texts.join('\n') || JSON.stringify(result);
  }
}

export const memoryMcpClient = new StreamableMcpClient();
