use crate::commands_fs::app_data_root;
use base64::Engine;
use reqwest::header::{HeaderMap, HeaderName, HeaderValue};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::process::Command;
use std::time::Duration;
use walkdir::WalkDir;

const PRISM_ORIGIN: &str = "https://www.prism-ai.cn";
const PRISM_AI_BASE: &str = "https://www.prism-ai.cn/ai";
const SKIP_DIRS: &[&str] = &[
    "node_modules",
    ".git",
    ".next",
    "dist",
    "build",
    "target",
    "release",
    ".cache",
    ".turbo",
    "__pycache__",
    ".venv",
    "venv",
];

fn state_file_path() -> Result<PathBuf, String> {
    Ok(app_data_root()?.join("state.json"))
}

#[tauri::command]
pub fn state_load() -> Result<Option<String>, String> {
    let p = state_file_path()?;
    if !p.exists() {
        return Ok(None);
    }
    let text = fs::read_to_string(&p).map_err(|e| format!("读取本地状态失败: {e}"))?;
    Ok(Some(text))
}

#[tauri::command]
pub fn state_save(json_text: String) -> Result<(), String> {
    let p = state_file_path()?;
    fs::write(&p, json_text.as_bytes()).map_err(|e| format!("保存本地状态失败: {e}"))?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = fs::set_permissions(&p, fs::Permissions::from_mode(0o600));
    }
    Ok(())
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HttpRequestArgs {
    pub method: String,
    pub url: String,
    pub headers: Option<HashMap<String, String>>,
    pub body: Option<String>,
    pub timeout_ms: Option<u64>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HttpResponseResult {
    pub status: u16,
    pub ok: bool,
    pub body: String,
    pub headers: HashMap<String, String>,
}

pub fn is_prism_direct_host(url: &str) -> bool {
    let lower = url.to_ascii_lowercase();
    lower.contains("://www.prism-ai.cn/")
        || lower.contains("://prism-ai.cn/")
        || lower.ends_with("://www.prism-ai.cn")
        || lower.ends_with("://prism-ai.cn")
}

#[tauri::command]
pub async fn http_request(args: HttpRequestArgs) -> Result<HttpResponseResult, String> {
    let timeout = Duration::from_millis(args.timeout_ms.unwrap_or(30_000));
    let prefer_direct = is_prism_direct_host(&args.url);

    let method = reqwest::Method::from_bytes(args.method.to_uppercase().as_bytes())
        .map_err(|e| format!("无效 HTTP 方法: {e}"))?;

    let mut hdr_map = HeaderMap::new();
    if let Some(h) = args.headers {
        for (k, v) in h {
            if let (Ok(name), Ok(val)) = (
                HeaderName::from_bytes(k.as_bytes()),
                HeaderValue::from_str(&v),
            ) {
                hdr_map.insert(name, val);
            }
        }
    }

    let build_client = |direct: bool| {
        let mut b = reqwest::Client::builder()
            .connect_timeout(Duration::from_secs(15))
            .timeout(timeout);
        if direct {
            b = b.no_proxy();
        }
        b.build().map_err(|e| format!("初始化 HTTP 客户端失败: {e}"))
    };

    let primary = build_client(prefer_direct)?;
    let mut req = primary.request(method.clone(), &args.url).headers(hdr_map.clone());
    if let Some(ref body) = args.body {
        req = req.body(body.clone());
    }

    let resp = match req.send().await {
        Ok(r) => r,
        Err(primary_err) if prefer_direct => {
            // Fallback to system/env proxy only if direct connection fails (e.g., strict corporate firewall)
            if let Ok(proxy_client) = build_client(false) {
                let mut retry_req = proxy_client.request(method, &args.url).headers(hdr_map);
                if let Some(body) = args.body {
                    retry_req = retry_req.body(body);
                }
                retry_req
                    .send()
                    .await
                    .map_err(|_| format!("网络请求失败: {primary_err}"))?
            } else {
                return Err(format!("网络请求失败: {primary_err}"));
            }
        }
        Err(e) => return Err(format!("网络请求失败: {e}")),
    };
    let status = resp.status().as_u16();
    let ok = resp.status().is_success();
    let mut resp_headers = HashMap::new();
    for (k, v) in resp.headers() {
        if let Ok(s) = v.to_str() {
            let key = k.as_str().to_lowercase();
            resp_headers
                .entry(key)
                .and_modify(|existing: &mut String| {
                    existing.push('\n');
                    existing.push_str(s);
                })
                .or_insert_with(|| s.to_string());
        }
    }
    let body = resp.text().await.unwrap_or_default();
    Ok(HttpResponseResult {
        status,
        ok,
        body,
        headers: resp_headers,
    })
}

// ── Push Local Workspace to Prism Cloud Sandbox (SHA-256 incremental) ──────

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PushWorkspaceArgs {
    pub dir_path: String,
    pub session_token: String,
    pub title: Option<String>,
    pub existing_project_id: Option<String>,
    pub auto_publish: bool,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PushWorkspaceResult {
    pub success: bool,
    pub project_id: Option<String>,
    pub workspace_url: Option<String>,
    pub published_url: Option<String>,
    pub uploaded_count: usize,
    pub skipped_unchanged_count: usize,
    pub error: Option<String>,
}

struct LocalFileBlob {
    rel_path: String,
    content: String,
    encoding: &'static str,
    sha256: String,
}

fn is_likely_binary(buf: &[u8]) -> bool {
    buf.iter().take(4096).any(|&b| b == 0)
}

#[tauri::command]
pub async fn prism_push_workspace(args: PushWorkspaceArgs) -> PushWorkspaceResult {
    match push_workspace_inner(args).await {
        Ok(r) => r,
        Err(err) => PushWorkspaceResult {
            success: false,
            project_id: None,
            workspace_url: None,
            published_url: None,
            uploaded_count: 0,
            skipped_unchanged_count: 0,
            error: Some(err),
        },
    }
}

async fn push_workspace_inner(args: PushWorkspaceArgs) -> Result<PushWorkspaceResult, String> {
    let root = PathBuf::from(&args.dir_path);
    if !root.exists() || !root.is_dir() {
        return Err("请选择有效的本地项目文件夹".to_string());
    }
    if args.session_token.trim().is_empty() {
        return Err("请先登录棱创 AI 账号".to_string());
    }

    let mut all_files = Vec::new();
    for entry in WalkDir::new(&root)
        .into_iter()
        .filter_entry(|e| {
            let name = e.file_name().to_string_lossy();
            e.depth() == 0 || (!SKIP_DIRS.contains(&name.as_ref()) && name != ".DS_Store")
        })
        .flatten()
    {
        if all_files.len() >= 300 {
            break;
        }
        if !entry.file_type().is_file() {
            continue;
        }
        if entry.metadata().map(|m| m.len()).unwrap_or(u64::MAX) > 2 * 1024 * 1024 {
            continue;
        }
        let rel = entry
            .path()
            .strip_prefix(&root)
            .unwrap_or(entry.path())
            .to_string_lossy()
            .replace('\\', "/");
        if rel.is_empty() || rel.contains("..") {
            continue;
        }
        if let Ok(bytes) = fs::read(entry.path()) {
            let hash = hex::encode(Sha256::digest(&bytes));
            let (content, encoding) = if is_likely_binary(&bytes) {
                (base64::engine::general_purpose::STANDARD.encode(&bytes), "base64")
            } else {
                (String::from_utf8_lossy(&bytes).to_string(), "utf8")
            };
            all_files.push(LocalFileBlob {
                rel_path: rel,
                content,
                encoding,
                sha256: hash,
            });
        }
    }

    if all_files.is_empty() {
        return Err("目录中没有可同步的源码文件（已自动忽略 node_modules / .git / dist / target）".to_string());
    }

    let client = reqwest::Client::builder()
        .no_proxy()
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(90))
        .build()
        .map_err(|e| format!("HTTP 初始化失败: {e}"))?;

    let mut auth_headers = HeaderMap::new();
    auth_headers.insert(
        HeaderName::from_static("content-type"),
        HeaderValue::from_static("application/json"),
    );
    let bearer = format!("Bearer {}", args.session_token.trim());
    auth_headers.insert(
        HeaderName::from_static("authorization"),
        HeaderValue::from_str(&bearer).map_err(|_| "无效登录态".to_string())?,
    );
    auth_headers.insert(
        HeaderName::from_static("x-lc-desktop-session"),
        HeaderValue::from_str(args.session_token.trim()).map_err(|_| "无效登录态".to_string())?,
    );

    let folder_title = args
        .title
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| {
            root.file_name()
                .map(|s| s.to_string_lossy().to_string())
                .unwrap_or_else(|| "桌面端项目".to_string())
        });

    let mut project_id = args.existing_project_id.unwrap_or_default().trim().to_string();
    let mut thread_id = project_id.clone();
    let mut skipped_unchanged = 0usize;
    let to_upload: Vec<&LocalFileBlob>;

    if !project_id.is_empty() {
        let mut remote_hashes: HashMap<String, String> = HashMap::new();
        let manifest_url = format!("{PRISM_AI_BASE}/api/sandbox/{project_id}/sync");
        if let Ok(resp) = client.get(&manifest_url).headers(auth_headers.clone()).send().await {
            if resp.status().is_success() {
                if let Ok(json) = resp.json::<serde_json::Value>().await {
                    if let Some(arr) = json.get("files").and_then(|v| v.as_array()) {
                        for item in arr {
                            if let (Some(p), Some(h)) = (
                                item.get("path").and_then(|v| v.as_str()),
                                item.get("sha256").and_then(|v| v.as_str()),
                            ) {
                                remote_hashes.insert(p.to_string(), h.to_string());
                            }
                        }
                    }
                }
            }
        }
        to_upload = all_files
            .iter()
            .filter(|f| remote_hashes.get(&f.rel_path).map(|h| h != &f.sha256).unwrap_or(true))
            .collect();
        skipped_unchanged = all_files.len().saturating_sub(to_upload.len());
    } else {
        let create_body = serde_json::json!({
            "title": folder_title,
            "sourceHint": "lengchuang",
            "files": [],
            "expectedFileCount": all_files.len()
        });
        let resp = client
            .post(format!("{PRISM_AI_BASE}/api/projects/import-workspace"))
            .headers(auth_headers.clone())
            .json(&create_body)
            .send()
            .await
            .map_err(|e| format!("创建云端工作区失败: {e}"))?;
        let status = resp.status();
        let val: serde_json::Value = resp.json().await.unwrap_or_default();
        if !status.is_success() {
            return Err(val
                .get("error")
                .and_then(|v| v.as_str())
                .unwrap_or("创建云端项目失败")
                .to_string());
        }
        project_id = val
            .get("projectId")
            .and_then(|v| v.as_str())
            .ok_or_else(|| "服务端未返回 projectId".to_string())?
            .to_string();
        thread_id = val
            .get("threadId")
            .and_then(|v| v.as_str())
            .unwrap_or(&project_id)
            .to_string();
        to_upload = all_files.iter().collect();
    }

    // Batch upload <= 16 files / <= 480KB
    let mut batches: Vec<Vec<serde_json::Value>> = Vec::new();
    let mut cur: Vec<serde_json::Value> = Vec::new();
    let mut cur_bytes = 0usize;

    for f in &to_upload {
        let est = f.content.len();
        if !cur.is_empty() && (cur.len() >= 16 || cur_bytes + est > 480_000) {
            batches.push(cur);
            cur = Vec::new();
            cur_bytes = 0;
        }
        cur.push(serde_json::json!({
            "path": f.rel_path,
            "content": f.content,
            "encoding": f.encoding
        }));
        cur_bytes += est;
    }
    if !cur.is_empty() {
        batches.push(cur);
    }

    let total_batches = batches.len();
    for (idx, batch) in batches.into_iter().enumerate() {
        let sync_url = format!("{PRISM_AI_BASE}/api/sandbox/{project_id}/sync?thread={thread_id}");
        let body = serde_json::json!({
            "files": batch,
            "sourceLabel": format!("棱创桌面版 · {folder_title}"),
            "recordMemory": idx + 1 == total_batches
        });
        let resp = client
            .post(&sync_url)
            .headers(auth_headers.clone())
            .json(&body)
            .send()
            .await
            .map_err(|e| format!("分批同步第 {} 批失败: {e}", idx + 1))?;
        if !resp.status().is_success() {
            let text = resp.text().await.unwrap_or_default();
            return Err(format!("同步文件失败: {text}"));
        }
    }

    let mut published_url = None;
    if args.auto_publish {
        let pub_url = format!("{PRISM_AI_BASE}/api/sandbox/{project_id}/publish?thread={thread_id}");
        let resp = client
            .post(&pub_url)
            .headers(auth_headers)
            .json(&serde_json::json!({}))
            .send()
            .await
            .map_err(|e| format!("触发云端发布失败: {e}"))?;
        let status = resp.status();
        let val: serde_json::Value = resp.json().await.unwrap_or_default();
        if !status.is_success() {
            return Err(val
                .get("error")
                .and_then(|v| v.as_str())
                .unwrap_or("云端发布构建失败")
                .to_string());
        }
        if let Some(u) = val.get("url").and_then(|v| v.as_str()) {
            published_url = Some(if u.starts_with("http") {
                u.to_string()
            } else {
                format!("{PRISM_ORIGIN}{u}")
            });
        }
    }

    Ok(PushWorkspaceResult {
        success: true,
        workspace_url: Some(format!("{PRISM_AI_BASE}/workspace/{project_id}")),
        project_id: Some(project_id),
        published_url,
        uploaded_count: to_upload.len(),
        skipped_unchanged_count: skipped_unchanged,
        error: None,
    })
}

// ── External CLI Detection & One-Click Bootstrap ───────────────────────────

fn find_bin(name: &str) -> Option<String> {
    let finder = if cfg!(target_os = "windows") { "where" } else { "which" };
    Command::new(finder)
        .arg(name)
        .output()
        .ok()
        .filter(|o| o.status.success())
        .and_then(|o| {
            String::from_utf8_lossy(&o.stdout)
                .lines()
                .map(str::trim)
                .find(|l| !l.is_empty())
                .map(str::to_string)
        })
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ExternalCliStatus {
    pub tool: String,
    pub label: String,
    pub installed: bool,
    pub binary_path: Option<String>,
    pub config_path: String,
    pub gateway_configured: bool,
    pub memory_mcp_configured: bool,
}

#[tauri::command]
pub fn cli_detect_external() -> Result<Vec<ExternalCliStatus>, String> {
    let home = dirs::home_dir().ok_or_else(|| "无法读取主目录".to_string())?;
    let claude_cfg = home.join(".claude").join("settings.json");
    let codex_cfg = home.join(".codex").join("config.toml");

    let claude_raw = fs::read_to_string(&claude_cfg).unwrap_or_default();
    let codex_raw = fs::read_to_string(&codex_cfg).unwrap_or_default();

    let claude_bin = find_bin("claude");
    let codex_bin = find_bin("codex");

    Ok(vec![
        ExternalCliStatus {
            tool: "claude".to_string(),
            label: "Claude Code CLI".to_string(),
            installed: claude_bin.is_some(),
            binary_path: claude_bin,
            config_path: claude_cfg.to_string_lossy().to_string(),
            gateway_configured: claude_raw.contains("prism-ai.cn/fastapi"),
            memory_mcp_configured: claude_raw.contains("prism-ai.cn/ai/api/mcp/memory"),
        },
        ExternalCliStatus {
            tool: "codex".to_string(),
            label: "OpenAI Codex CLI".to_string(),
            installed: codex_bin.is_some(),
            binary_path: codex_bin,
            config_path: codex_cfg.to_string_lossy().to_string(),
            gateway_configured: codex_raw.contains("prism-ai.cn/fastapi"),
            memory_mcp_configured: codex_raw.contains("prism-ai.cn/ai/api/mcp/memory"),
        },
    ])
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BootstrapCliResult {
    pub success: bool,
    pub config_path: Option<String>,
    pub backup_path: Option<String>,
    pub error: Option<String>,
}

#[tauri::command]
pub fn cli_bootstrap_external(
    tool: String,
    api_token: Option<String>,
    mcp_token: Option<String>,
) -> BootstrapCliResult {
    let home = match dirs::home_dir() {
        Some(h) => h,
        None => {
            return BootstrapCliResult {
                success: false,
                config_path: None,
                backup_path: None,
                error: Some("无法读取主目录".to_string()),
            }
        }
    };

    let ts = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);

    if tool == "claude" {
        let dir = home.join(".claude");
        let _ = fs::create_dir_all(&dir);
        let cfg_path = dir.join("settings.json");
        let mut backup = None;
        let mut obj = serde_json::json!({});
        if cfg_path.exists() {
            let bak = dir.join(format!("settings.json.bak.{ts}"));
            if fs::copy(&cfg_path, &bak).is_ok() {
                backup = Some(bak.to_string_lossy().to_string());
            }
            if let Ok(txt) = fs::read_to_string(&cfg_path) {
                if let Ok(parsed) = serde_json::from_str::<serde_json::Value>(&txt) {
                    if parsed.is_object() {
                        obj = parsed;
                    }
                }
            }
        }
        if let Some(root) = obj.as_object_mut() {
            if let Some(tok) = api_token.filter(|s| !s.is_empty()) {
                let env_val = root.entry("env").or_insert_with(|| serde_json::json!({}));
                if let Some(env_map) = env_val.as_object_mut() {
                    env_map.insert("ANTHROPIC_BASE_URL".into(), serde_json::json!("https://www.prism-ai.cn/fastapi"));
                    env_map.insert("ANTHROPIC_AUTH_TOKEN".into(), serde_json::json!(tok));
                }
            }
            if let Some(mtok) = mcp_token.filter(|s| !s.is_empty()) {
                let mcp_val = root.entry("mcpServers").or_insert_with(|| serde_json::json!({}));
                if let Some(mcp_map) = mcp_val.as_object_mut() {
                    mcp_map.insert(
                        "lengchuang-memory".into(),
                        serde_json::json!({
                            "type": "http",
                            "url": "https://www.prism-ai.cn/ai/api/mcp/memory",
                            "headers": { "Authorization": format!("Bearer {mtok}") }
                        }),
                    );
                }
            }
        }
        let pretty = serde_json::to_string_pretty(&obj).unwrap_or_default();
        if let Err(e) = fs::write(&cfg_path, pretty.as_bytes()) {
            return BootstrapCliResult {
                success: false,
                config_path: None,
                backup_path: backup,
                error: Some(format!("写入配置失败: {e}")),
            };
        }
        return BootstrapCliResult {
            success: true,
            config_path: Some(cfg_path.to_string_lossy().to_string()),
            backup_path: backup,
            error: None,
        };
    }

    // Codex config.toml
    let dir = home.join(".codex");
    let _ = fs::create_dir_all(&dir);
    let cfg_path = dir.join("config.toml");
    let mut backup = None;
    let existing = if cfg_path.exists() {
        let bak = dir.join(format!("config.toml.bak.{ts}"));
        if fs::copy(&cfg_path, &bak).is_ok() {
            backup = Some(bak.to_string_lossy().to_string());
        }
        fs::read_to_string(&cfg_path).unwrap_or_default()
    } else {
        String::new()
    };

    let begin = "# >>> LENGCHUANG-AI-BEGIN >>>";
    let end = "# <<< LENGCHUANG-AI-END <<<";
    let cleaned = if let (Some(s), Some(e)) = (existing.find(begin), existing.find(end)) {
        format!("{}{}", existing[..s].trim_end(), existing[e + end.len()..].trim_start())
    } else {
        existing.trim_end().to_string()
    };

    let mut lines = vec![begin.to_string()];
    if api_token.as_ref().map(|s| !s.is_empty()).unwrap_or(false) {
        lines.push("[model_providers.lengchuang]".to_string());
        lines.push("name = \"Lengchuang 3-Discount Gateway\"".to_string());
        lines.push("base_url = \"https://www.prism-ai.cn/fastapi/v1\"".to_string());
        lines.push("wire_api = \"responses\"".to_string());
    }
    if let Some(mtok) = mcp_token.filter(|s| !s.is_empty()) {
        lines.push("[mcp_servers.lengchuang_memory]".to_string());
        lines.push("url = \"https://www.prism-ai.cn/ai/api/mcp/memory\"".to_string());
        lines.push(format!("http_headers = {{ Authorization = \"Bearer {mtok}\" }}"));
    }
    lines.push(end.to_string());

    let next_text = if cleaned.is_empty() {
        format!("{}\n", lines.join("\n"))
    } else {
        format!("{cleaned}\n\n{}\n", lines.join("\n"))
    };

    match fs::write(&cfg_path, next_text.as_bytes()) {
        Ok(_) => BootstrapCliResult {
            success: true,
            config_path: Some(cfg_path.to_string_lossy().to_string()),
            backup_path: backup,
            error: None,
        },
        Err(e) => BootstrapCliResult {
            success: false,
            config_path: None,
            backup_path: backup,
            error: Some(format!("写入 Codex 配置失败: {e}")),
        },
    }
}

// ── Pull Cloud Project Files to Local Directory ────────────────────────────

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PullProjectArgs {
    pub project_id: String,
    pub thread_id: Option<String>,
    pub target_dir: String,
    pub session_token: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PullProjectResult {
    pub success: bool,
    pub target_dir: String,
    pub file_count: usize,
    pub source_kind: String,
    pub error: Option<String>,
}

fn safe_write_rel_file(root: &std::path::Path, rel_raw: &str, bytes: &[u8]) -> Result<bool, String> {
    let rel = rel_raw
        .trim()
        .trim_start_matches("./")
        .trim_start_matches('/')
        .replace('\\', "/");
    if rel.is_empty() || rel.contains("..") {
        return Ok(false);
    }
    if let Some(first_seg) = rel.split('/').next() {
        if SKIP_DIRS.contains(&first_seg) {
            return Ok(false);
        }
    }
    let full = root.join(&rel);
    if let Some(parent) = full.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建目录失败: {e}"))?;
    }
    fs::write(&full, bytes).map_err(|e| format!("写入文件 {rel} 失败: {e}"))?;
    Ok(true)
}

#[tauri::command]
pub async fn prism_pull_project(args: PullProjectArgs) -> Result<PullProjectResult, String> {
    let target = PathBuf::from(&args.target_dir);
    fs::create_dir_all(&target).map_err(|e| format!("无法创建目标文件夹: {e}"))?;

    let client = reqwest::Client::builder()
        .no_proxy()
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(60))
        .build()
        .map_err(|e| format!("HTTP 初始化失败: {e}"))?;

    let auth_bearer = format!("Bearer {}", args.session_token.trim());
    let thread_qs = args
        .thread_id
        .as_deref()
        .filter(|s| !s.trim().is_empty())
        .map(|t| format!("?thread={}", urlencoding_simple(t)))
        .unwrap_or_default();

    let mut written = 0usize;
    let mut source_kind = "sandbox".to_string();

    // Strategy A: Pull live files from cloud Docker sandbox
    let list_url = format!("{PRISM_AI_BASE}/api/sandbox/{}/files{thread_qs}", args.project_id);
    if let Ok(resp) = client
        .get(&list_url)
        .header("Authorization", &auth_bearer)
        .header("X-LC-Desktop-Session", args.session_token.trim())
        .send()
        .await
    {
        if resp.status().is_success() {
            if let Ok(val) = resp.json::<serde_json::Value>().await {
                let mut paths: Vec<String> = Vec::new();
                if let Some(arr) = val.get("files").and_then(|v| v.as_array()) {
                    for entry in arr {
                        if let Some(s) = entry.as_str() {
                            paths.push(s.to_string());
                        } else if let Some(obj) = entry.as_object() {
                            let is_dir = obj
                                .get("isDir")
                                .or_else(|| obj.get("type"))
                                .map(|v| v.as_bool() == Some(true) || v.as_str() == Some("dir") || v.as_str() == Some("directory"))
                                .unwrap_or(false);
                            if !is_dir {
                                if let Some(p) = obj.get("path").and_then(|v| v.as_str()) {
                                    paths.push(p.to_string());
                                }
                            }
                        }
                    }
                }
                for rel in paths.into_iter().take(200) {
                    let sep = if thread_qs.is_empty() { "?" } else { "&" };
                    let file_url = format!(
                        "{PRISM_AI_BASE}/api/sandbox/{}/files{thread_qs}{sep}path={}&raw=1",
                        args.project_id,
                        urlencoding_simple(&rel)
                    );
                    if let Ok(fresp) = client
                        .get(&file_url)
                        .header("Authorization", &auth_bearer)
                        .header("X-LC-Desktop-Session", args.session_token.trim())
                        .send()
                        .await
                    {
                        if fresp.status().is_success() {
                            if let Ok(bytes) = fresp.bytes().await {
                                if safe_write_rel_file(&target, &rel, &bytes)? {
                                    written += 1;
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    // Strategy B: Fallback to latest version bundle or rendered HTML source
    if written == 0 {
        let ver_url = format!("{PRISM_AI_BASE}/api/projects/{}/versions{thread_qs}", args.project_id);
        let resp = client
            .get(&ver_url)
            .header("Authorization", &auth_bearer)
            .header("X-LC-Desktop-Session", args.session_token.trim())
            .send()
            .await
            .map_err(|e| format!("拉取云端版本源码失败: {e}"))?;
        if resp.status().is_success() {
            if let Ok(val) = resp.json::<serde_json::Value>().await {
                if let Some(bundle) = val.get("bundle") {
                    if let Some(files_map) = bundle.get("files").and_then(|v| v.as_object()) {
                        source_kind = "bundle".to_string();
                        for (rel, content_val) in files_map {
                            if let Some(text) = content_val.as_str() {
                                if safe_write_rel_file(&target, rel, text.as_bytes())? {
                                    written += 1;
                                }
                            } else if let Some(obj) = content_val.as_object() {
                                if let Some(text) = obj.get("content").and_then(|v| v.as_str()) {
                                    if safe_write_rel_file(&target, rel, text.as_bytes())? {
                                        written += 1;
                                    }
                                }
                            }
                        }
                    } else if let Some(files_arr) = bundle.get("files").and_then(|v| v.as_array()) {
                        source_kind = "bundle".to_string();
                        for item in files_arr {
                            if let (Some(rel), Some(text)) = (
                                item.get("path").and_then(|v| v.as_str()),
                                item.get("content").and_then(|v| v.as_str()),
                            ) {
                                if safe_write_rel_file(&target, rel, text.as_bytes())? {
                                    written += 1;
                                }
                            }
                        }
                    }
                }
                if written == 0 {
                    if let Some(html) = val.get("source").and_then(|v| v.as_str()) {
                        if !html.trim().is_empty() {
                            source_kind = "html".to_string();
                            if safe_write_rel_file(&target, "index.html", html.as_bytes())? {
                                written += 1;
                            }
                        }
                    }
                }
            }
        }
    }

    if written == 0 {
        return Ok(PullProjectResult {
            success: false,
            target_dir: args.target_dir,
            file_count: 0,
            source_kind,
            error: Some("该云端项目尚未生成源码文件，请先在云端发送一条需求生成代码。".to_string()),
        });
    }

    Ok(PullProjectResult {
        success: true,
        target_dir: args.target_dir,
        file_count: written,
        source_kind,
        error: None,
    })
}

fn urlencoding_simple(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    for b in input.as_bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(*b as char);
            }
            _ => {
                out.push_str(&format!("%{:02X}", b));
            }
        }
    }
    out
}
