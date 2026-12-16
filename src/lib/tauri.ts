import { invoke } from '@tauri-apps/api/core';
import type {
  DirEntry,
  DiscoveredLocalSkill,
  ExternalCliStatus,
  InstalledSkill,
} from '../types/prism';

export interface HttpResponse {
  status: number;
  ok: boolean;
  body: string;
  headers: Record<string, string>;
}

export async function nativeHttp(params: {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  url: string;
  headers?: Record<string, string>;
  body?: unknown;
  timeoutMs?: number;
}): Promise<HttpResponse> {
  const headers: Record<string, string> = { ...(params.headers || {}) };
  let bodyStr: string | undefined;
  if (params.body !== undefined) {
    if (typeof params.body === 'string') {
      bodyStr = params.body;
    } else {
      bodyStr = JSON.stringify(params.body);
      if (!headers['Content-Type'] && !headers['content-type']) {
        headers['Content-Type'] = 'application/json';
      }
    }
  }
  return invoke<HttpResponse>('http_request', {
    args: {
      method: params.method,
      url: params.url,
      headers,
      body: bodyStr,
      timeoutMs: params.timeoutMs ?? 30_000,
    },
  });
}

export async function nativeJson<T>(params: {
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  url: string;
  headers?: Record<string, string>;
  body?: unknown;
  timeoutMs?: number;
}): Promise<T> {
  const res = await nativeHttp(params);
  let parsed: Record<string, unknown> = {};
  try {
    parsed = res.body ? (JSON.parse(res.body) as Record<string, unknown>) : {};
  } catch {
    if (!res.ok) throw new Error(`服务返回异常 (HTTP ${res.status})`);
  }
  if (!res.ok) {
    const msg =
      (typeof parsed.error === 'string' && parsed.error) ||
      (typeof parsed.message === 'string' && parsed.message) ||
      `请求失败 (HTTP ${res.status})`;
    throw new Error(msg);
  }
  return parsed as T;
}

export const tauriApi = {
  takePendingDeepLink: () => invoke<string | null>('take_pending_deep_link'),
  getDefaultWorkdir: () => invoke<string>('get_default_workdir'),
  stateLoad: () => invoke<string | null>('state_load'),
  stateSave: (jsonText: string) => invoke<void>('state_save', { jsonText }),

  fsListDir: (dirPath: string, maxEntries = 200) =>
    invoke<DirEntry[]>('fs_list_dir', { dirPath, maxEntries }),
  fsReadFile: (baseDir: string, filePath: string) =>
    invoke<string>('fs_read_file', { baseDir, filePath }),
  fsWriteFile: (baseDir: string, filePath: string, content: string) =>
    invoke<string>('fs_write_file', { baseDir, filePath, content }),
  fsEditFile: (baseDir: string, filePath: string, oldText: string, newText: string) =>
    invoke<string>('fs_edit_file', { baseDir, filePath, oldText, newText }),
  fsSearchFiles: (baseDir: string, query: string, maxResults = 50) =>
    invoke<Array<{ path: string; line: number; snippet: string }>>('fs_search_files', {
      baseDir,
      query,
      maxResults,
    }),
  shellRun: (cwd: string, command: string, timeoutSecs = 60) =>
    invoke<{ exitCode: number; stdout: string; stderr: string; timedOut: boolean }>('shell_run', {
      cwd,
      command,
      timeoutSecs,
    }),

  skillsListInstalled: (officialSlugs: string[]) =>
    invoke<InstalledSkill[]>('skills_list_installed', { officialSlugs }),
  skillsWritePackage: (slug: string, skillMd: string, scripts?: Record<string, string>) =>
    invoke<string>('skills_write_package', { slug, skillMd, scripts }),
  skillsReadMd: (slug: string) => invoke<string>('skills_read_md', { slug }),
  skillsDelete: (slug: string) => invoke<void>('skills_delete', { slug }),
  skillsScanExternal: () => invoke<DiscoveredLocalSkill[]>('skills_scan_external'),
  skillsImportDir: (sourceDir: string) => invoke<string>('skills_import_dir', { sourceDir }),
  skillsReadFolder: (sourceDir: string) =>
    invoke<{
      slug: string;
      title: string;
      description: string;
      skillMd: string;
      scripts: Record<string, string>;
    }>('skills_read_folder', { sourceDir }),

  pushWorkspaceToCloud: (args: {
    dirPath: string;
    sessionToken: string;
    title?: string;
    existingProjectId?: string;
    autoPublish: boolean;
  }) =>
    invoke<{
      success: boolean;
      projectId?: string;
      workspaceUrl?: string;
      publishedUrl?: string;
      uploadedCount: number;
      skippedUnchangedCount: number;
      error?: string;
    }>('prism_push_workspace', { args }),

  pullProjectToLocal: (args: {
    projectId: string;
    threadId?: string;
    targetDir: string;
    sessionToken: string;
  }) =>
    invoke<{
      success: boolean;
      targetDir: string;
      fileCount: number;
      sourceKind: string;
      error?: string;
    }>('prism_pull_project', { args }),

  detectExternalClis: () => invoke<ExternalCliStatus[]>('cli_detect_external'),
  bootstrapExternalCli: (tool: 'claude' | 'codex', apiToken?: string, mcpToken?: string) =>
    invoke<{ success: boolean; configPath?: string; backupPath?: string; error?: string }>(
      'cli_bootstrap_external',
      { tool, apiToken, mcpToken }
    ),

  chatStreamStart: (args: {
    streamId: string;
    baseUrl: string;
    apiKey: string;
    payloadJson: string;
  }) => invoke<void>('chat_stream_start', { args }),
  chatStreamAbort: (streamId: string) => invoke<boolean>('chat_stream_abort', { streamId }),
};
