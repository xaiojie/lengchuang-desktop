use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::Duration;
use tokio::process::Command;
use walkdir::WalkDir;

const SKIP_DIRS: &[&str] = &[
    "node_modules",
    ".git",
    ".next",
    "dist",
    "build",
    "target",
    ".turbo",
    ".cache",
    "__pycache__",
    ".venv",
    "venv",
];

fn should_skip_name(name: &str) -> bool {
    SKIP_DIRS.contains(&name) || name == ".DS_Store"
}

pub fn app_data_root() -> Result<PathBuf, String> {
    let home = dirs::home_dir().ok_or_else(|| "无法获取用户主目录".to_string())?;
    let dir = home.join(".lengchuang-desktop");
    fs::create_dir_all(&dir).map_err(|e| format!("创建数据目录失败: {e}"))?;
    Ok(dir)
}

pub fn installed_skills_root() -> Result<PathBuf, String> {
    let dir = app_data_root()?.join("skills");
    fs::create_dir_all(&dir).map_err(|e| format!("创建技能目录失败: {e}"))?;
    Ok(dir)
}

#[tauri::command]
pub fn get_default_workdir() -> Result<String, String> {
    let base = dirs::document_dir()
        .or_else(dirs::home_dir)
        .ok_or_else(|| "无法获取默认工作目录".to_string())?;
    let dir = base.join("LengchuangWorkspace");
    fs::create_dir_all(&dir).map_err(|e| format!("创建默认工作目录失败: {e}"))?;
    Ok(dir.to_string_lossy().to_string())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DirEntryItem {
    pub name: String,
    pub path: String,
    pub is_dir: bool,
    pub size: u64,
}

#[tauri::command]
pub fn fs_list_dir(dir_path: String, max_entries: Option<usize>) -> Result<Vec<DirEntryItem>, String> {
    let root = PathBuf::from(&dir_path);
    if !root.exists() || !root.is_dir() {
        return Err(format!("目录不存在: {dir_path}"));
    }
    let limit = max_entries.unwrap_or(200).min(500);
    let mut items = Vec::new();
    let rd = fs::read_dir(&root).map_err(|e| format!("读取目录失败: {e}"))?;
    for entry in rd.flatten() {
        if items.len() >= limit {
            break;
        }
        let name = entry.file_name().to_string_lossy().to_string();
        if name == ".DS_Store" {
            continue;
        }
        let p = entry.path();
        let meta = entry.metadata().ok();
        let is_dir = meta.as_ref().map(|m| m.is_dir()).unwrap_or(false);
        let size = meta.as_ref().map(|m| m.len()).unwrap_or(0);
        items.push(DirEntryItem {
            name,
            path: p.to_string_lossy().to_string(),
            is_dir,
            size,
        });
    }
    items.sort_by(|a, b| b.is_dir.cmp(&a.is_dir).then(a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    Ok(items)
}

fn resolve_target_path(base_dir: &str, rel_or_abs: &str) -> Result<PathBuf, String> {
    let candidate = PathBuf::from(rel_or_abs);
    if candidate.is_absolute() {
        Ok(candidate)
    } else {
        Ok(PathBuf::from(base_dir).join(candidate))
    }
}

#[tauri::command]
pub fn fs_read_file(base_dir: String, file_path: String) -> Result<String, String> {
    let target = resolve_target_path(&base_dir, &file_path)?;
    let meta = fs::metadata(&target).map_err(|e| format!("文件不存在或无法读取: {e}"))?;
    if meta.len() > 512 * 1024 {
        return Err(format!("文件过大 ({} 字节)，超过 512KB 读取限制", meta.len()));
    }
    fs::read_to_string(&target).map_err(|e| format!("读取文本失败: {e}"))
}

#[tauri::command]
pub fn fs_write_file(base_dir: String, file_path: String, content: String) -> Result<String, String> {
    let target = resolve_target_path(&base_dir, &file_path)?;
    if let Some(parent) = target.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("创建父目录失败: {e}"))?;
    }
    fs::write(&target, content.as_bytes()).map_err(|e| format!("写入文件失败: {e}"))?;
    Ok(target.to_string_lossy().to_string())
}

#[tauri::command]
pub fn fs_edit_file(
    base_dir: String,
    file_path: String,
    old_text: String,
    new_text: String,
) -> Result<String, String> {
    let target = resolve_target_path(&base_dir, &file_path)?;
    let current = fs::read_to_string(&target).map_err(|e| format!("读取原文件失败: {e}"))?;
    if !current.contains(&old_text) {
        return Err("未在文件中找到完全匹配的目标片段 (old_text)".to_string());
    }
    let updated = current.replacen(&old_text, &new_text, 1);
    fs::write(&target, updated.as_bytes()).map_err(|e| format!("保存修改失败: {e}"))?;
    Ok(target.to_string_lossy().to_string())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchMatch {
    pub path: String,
    pub line: usize,
    pub snippet: String,
}

#[tauri::command]
pub fn fs_search_files(
    base_dir: String,
    query: String,
    max_results: Option<usize>,
) -> Result<Vec<SearchMatch>, String> {
    let root = PathBuf::from(&base_dir);
    if !root.exists() {
        return Err("工作目录不存在".to_string());
    }
    let q = query.trim().to_lowercase();
    if q.is_empty() {
        return Ok(Vec::new());
    }
    let limit = max_results.unwrap_or(50).min(120);
    let mut matches = Vec::new();

    for entry in WalkDir::new(&root)
        .max_depth(8)
        .into_iter()
        .filter_entry(|e| {
            let name = e.file_name().to_string_lossy();
            e.depth() == 0 || !should_skip_name(&name)
        })
        .flatten()
    {
        if matches.len() >= limit {
            break;
        }
        if !entry.file_type().is_file() {
            continue;
        }
        let rel = entry
            .path()
            .strip_prefix(&root)
            .unwrap_or(entry.path())
            .to_string_lossy()
            .replace('\\', "/");

        if rel.to_lowercase().contains(&q) {
            matches.push(SearchMatch {
                path: rel.clone(),
                line: 0,
                snippet: "[文件名匹配]".to_string(),
            });
            if matches.len() >= limit {
                break;
            }
        }
        if entry.metadata().map(|m| m.len()).unwrap_or(u64::MAX) > 256 * 1024 {
            continue;
        }
        if let Ok(text) = fs::read_to_string(entry.path()) {
            for (idx, line_str) in text.lines().enumerate() {
                if line_str.to_lowercase().contains(&q) {
                    let clipped: String = line_str.trim().chars().take(160).collect();
                    matches.push(SearchMatch {
                        path: rel.clone(),
                        line: idx + 1,
                        snippet: clipped,
                    });
                    if matches.len() >= limit {
                        break;
                    }
                }
            }
        }
    }
    Ok(matches)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ShellRunResult {
    pub exit_code: i32,
    pub stdout: String,
    pub stderr: String,
    pub timed_out: bool,
}

#[tauri::command]
pub async fn shell_run(cwd: String, command: String, timeout_secs: Option<u64>) -> Result<ShellRunResult, String> {
    let dir = PathBuf::from(&cwd);
    if !dir.exists() {
        return Err(format!("工作目录不存在: {cwd}"));
    }

    #[cfg(target_os = "windows")]
    let mut cmd = {
        let mut c = Command::new("powershell.exe");
        let utf8_cmd = format!(
            "chcp 65001 > $null; [Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $OutputEncoding = [System.Text.Encoding]::UTF8; {}",
            command
        );
        c.args(["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", &utf8_cmd]);
        c
    };

    #[cfg(not(target_os = "windows"))]
    let mut cmd = {
        let shell = if Path::new("/bin/zsh").exists() { "/bin/zsh" } else { "/bin/bash" };
        let mut c = Command::new(shell);
        c.args(["-lc", &command]);
        c
    };

    cmd.current_dir(&dir);
    let secs = timeout_secs.unwrap_or(60).clamp(5, 300);

    match tokio::time::timeout(Duration::from_secs(secs), cmd.output()).await {
        Ok(Ok(output)) => {
            let mut stdout = String::from_utf8_lossy(&output.stdout).to_string();
            let mut stderr = String::from_utf8_lossy(&output.stderr).to_string();
            if stdout.len() > 28_000 {
                stdout.truncate(28_000);
                stdout.push_str("\n...[输出已截断]");
            }
            if stderr.len() > 12_000 {
                stderr.truncate(12_000);
                stderr.push_str("\n...[错误输出已截断]");
            }
            Ok(ShellRunResult {
                exit_code: output.status.code().unwrap_or(-1),
                stdout,
                stderr,
                timed_out: false,
            })
        }
        Ok(Err(e)) => Err(format!("启动终端命令失败: {e}")),
        Err(_) => Ok(ShellRunResult {
            exit_code: -1,
            stdout: String::new(),
            stderr: format!("命令执行超过 {secs} 秒已超时终止"),
            timed_out: true,
        }),
    }
}

// ── Local SKILL.md Management ──────────────────────────────────────────────

#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct InstalledSkillMeta {
    pub slug: String,
    pub name: String,
    pub description: String,
    pub category: String,
    pub runtime: String,
    pub path: String,
    pub is_official: bool,
}

fn parse_frontmatter(content: &str) -> (String, String, String, String) {
    let mut name = String::new();
    let mut description = String::new();
    let mut category = "general".to_string();
    let mut runtime = "any".to_string();

    if let Some(rest) = content.strip_prefix("---\n").or_else(|| content.strip_prefix("---\r\n")) {
        if let Some(end_idx) = rest.find("\n---") {
            let fm = &rest[..end_idx];
            for line in fm.lines() {
                if let Some((k, v)) = line.split_once(':') {
                    let key = k.trim().to_lowercase();
                    let val = v.trim().trim_matches('"').trim_matches('\'').trim().to_string();
                    match key.as_str() {
                        "name" => name = val,
                        "description" => description = val,
                        "category" => category = val,
                        "runtime" => runtime = val,
                        _ => {}
                    }
                }
            }
        }
    }
    (name, description, category, runtime)
}

fn sanitize_slug(raw: &str) -> String {
    raw.trim()
        .to_lowercase()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' || c == '_' { c } else { '-' })
        .collect::<String>()
        .trim_matches('-')
        .to_string()
}

#[tauri::command]
pub fn skills_list_installed(official_slugs: Vec<String>) -> Result<Vec<InstalledSkillMeta>, String> {
    let root = installed_skills_root()?;
    let official_set: HashSet<String> = official_slugs.into_iter().collect();
    let mut out = Vec::new();

    for entry in fs::read_dir(&root).map_err(|e| format!("读取技能目录失败: {e}"))?.flatten() {
        let p = entry.path();
        if !p.is_dir() {
            continue;
        }
        let md = p.join("SKILL.md");
        if !md.exists() {
            continue;
        }
        let slug = entry.file_name().to_string_lossy().to_string();
        if let Ok(text) = fs::read_to_string(&md) {
            let (name, description, category, runtime) = parse_frontmatter(&text);
            out.push(InstalledSkillMeta {
                is_official: official_set.contains(&slug),
                name: if name.is_empty() { slug.clone() } else { name },
                description,
                category,
                runtime,
                slug,
                path: p.to_string_lossy().to_string(),
            });
        }
    }
    out.sort_by(|a, b| b.is_official.cmp(&a.is_official).then(a.slug.cmp(&b.slug)));
    Ok(out)
}

#[tauri::command]
pub fn skills_write_package(
    slug: String,
    skill_md: String,
    scripts: Option<HashMap<String, String>>,
) -> Result<String, String> {
    let clean = sanitize_slug(&slug);
    if clean.len() < 2 {
        return Err("技能标识不合法".to_string());
    }
    let dir = installed_skills_root()?.join(&clean);
    fs::create_dir_all(&dir).map_err(|e| format!("创建技能目录失败: {e}"))?;
    fs::write(dir.join("SKILL.md"), skill_md.as_bytes()).map_err(|e| format!("写入 SKILL.md 失败: {e}"))?;

    if let Some(map) = scripts {
        for (rel, content) in map {
            let safe_rel = rel.replace('\\', "/").trim_start_matches('/').to_string();
            if safe_rel.is_empty() || safe_rel.contains("..") {
                continue;
            }
            let dest = dir.join(&safe_rel);
            if let Some(parent) = dest.parent() {
                fs::create_dir_all(parent).ok();
            }
            fs::write(dest, content.as_bytes()).ok();
        }
    }
    Ok(dir.to_string_lossy().to_string())
}

#[tauri::command]
pub fn skills_read_md(slug: String) -> Result<String, String> {
    let clean = sanitize_slug(&slug);
    let md = installed_skills_root()?.join(&clean).join("SKILL.md");
    fs::read_to_string(&md).map_err(|e| format!("读取技能 {clean} 失败: {e}"))
}

#[tauri::command]
pub fn skills_delete(slug: String) -> Result<(), String> {
    let clean = sanitize_slug(&slug);
    let dir = installed_skills_root()?.join(&clean);
    if dir.exists() {
        fs::remove_dir_all(&dir).map_err(|e| format!("删除技能失败: {e}"))?;
    }
    Ok(())
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveredSkillItem {
    pub slug: String,
    pub name: String,
    pub description: String,
    pub source_label: String,
    pub source_path: String,
    pub already_installed: bool,
}

#[tauri::command]
pub fn skills_scan_external() -> Result<Vec<DiscoveredSkillItem>, String> {
    let home = dirs::home_dir().ok_or_else(|| "无法获取用户目录".to_string())?;
    let installed_root = installed_skills_root()?;
    let roots = [
        ("~/.agents/skills", home.join(".agents").join("skills")),
        ("~/.claude/skills", home.join(".claude").join("skills")),
        ("~/.codex/skills", home.join(".codex").join("skills")),
    ];

    let mut found = Vec::new();
    let mut seen = HashSet::new();

    for (label, root) in roots {
        if !root.exists() {
            continue;
        }
        if let Ok(rd) = fs::read_dir(&root) {
            for entry in rd.flatten() {
                let p = entry.path();
                if !p.is_dir() {
                    continue;
                }
                let md = p.join("SKILL.md");
                if !md.exists() {
                    continue;
                }
                let key = p.to_string_lossy().to_string();
                if !seen.insert(key.clone()) {
                    continue;
                }
                if let Ok(content) = fs::read_to_string(&md) {
                    let (name, description, _, _) = parse_frontmatter(&content);
                    let folder_name = entry.file_name().to_string_lossy().to_string();
                    let slug = sanitize_slug(if name.is_empty() { &folder_name } else { &name });
                    let already_installed = installed_root.join(&slug).join("SKILL.md").exists();
                    found.push(DiscoveredSkillItem {
                        name: if name.is_empty() { folder_name } else { name },
                        description: if description.is_empty() {
                            "本机已发现标准 SKILL.md 技能".to_string()
                        } else {
                            description
                        },
                        slug,
                        source_label: label.to_string(),
                        source_path: key,
                        already_installed,
                    });
                }
            }
        }
    }
    Ok(found)
}

fn copy_dir_recursive(src: &Path, dst: &Path) -> Result<(), String> {
    fs::create_dir_all(dst).map_err(|e| format!("创建目录失败: {e}"))?;
    for entry in fs::read_dir(src).map_err(|e| format!("读取目录失败: {e}"))?.flatten() {
        let sp = entry.path();
        let dp = dst.join(entry.file_name());
        if sp.is_dir() {
            copy_dir_recursive(&sp, &dp)?;
        } else if sp.is_file() {
            fs::copy(&sp, &dp).map_err(|e| format!("复制文件失败: {e}"))?;
        }
    }
    Ok(())
}

#[tauri::command]
pub fn skills_import_dir(source_dir: String) -> Result<String, String> {
    let src = PathBuf::from(&source_dir);
    let md = src.join("SKILL.md");
    if !md.exists() {
        return Err("所选目录未包含 SKILL.md 文件".to_string());
    }
    let content = fs::read_to_string(&md).map_err(|e| format!("读取 SKILL.md 失败: {e}"))?;
    let (name, _, _, _) = parse_frontmatter(&content);
    let fallback = src
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "custom-skill".to_string());
    let slug = sanitize_slug(if name.is_empty() { &fallback } else { &name });
    let dst = installed_skills_root()?.join(&slug);
    if dst.exists() {
        fs::remove_dir_all(&dst).ok();
    }
    copy_dir_recursive(&src, &dst)?;
    Ok(slug)
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReadSkillFolderResult {
    pub slug: String,
    pub title: String,
    pub description: String,
    pub skill_md: String,
    pub scripts: HashMap<String, String>,
}

#[tauri::command]
pub fn skills_read_folder(source_dir: String) -> Result<ReadSkillFolderResult, String> {
    let src = PathBuf::from(&source_dir);
    let md = src.join("SKILL.md");
    if !md.exists() {
        return Err("所选目录未包含 SKILL.md 文件".to_string());
    }
    let skill_md = fs::read_to_string(&md).map_err(|e| format!("读取 SKILL.md 失败: {e}"))?;
    let (name, description, _, _) = parse_frontmatter(&skill_md);
    let fallback = src
        .file_name()
        .map(|s| s.to_string_lossy().to_string())
        .unwrap_or_else(|| "my-skill".to_string());
    let title = if name.is_empty() { fallback.clone() } else { name.clone() };
    let slug = sanitize_slug(&title);

    let mut scripts = HashMap::new();
    let scripts_dir = src.join("scripts");
    if scripts_dir.is_dir() {
        if let Ok(rd) = fs::read_dir(&scripts_dir) {
            for entry in rd.flatten() {
                let p = entry.path();
                if p.is_file() && p.metadata().map(|m| m.len()).unwrap_or(u64::MAX) <= 64 * 1024 {
                    if let Ok(txt) = fs::read_to_string(&p) {
                        scripts.insert(format!("scripts/{}", entry.file_name().to_string_lossy()), txt);
                    }
                }
            }
        }
    }

    Ok(ReadSkillFolderResult {
        slug,
        title,
        description,
        skill_md,
        scripts,
    })
}
