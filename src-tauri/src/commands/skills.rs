//! Pi Agent Skills (`SKILL.md`) backed by real filesystem directories:
//! - User global: `~/.pi/agent/skills/<slug>/SKILL.md` (or `SKILL.md.disabled` when disabled)
//! - Project local: `<project>/.pi/skills/<slug>/SKILL.md` (loaded when project is trusted)

use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::commands::models::agent_dir;
use crate::settings::is_project_trusted;

const DESCRIPTION_FALLBACK_LIMIT: usize = 80;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct PiSkillEntry {
    pub id: String,
    pub name: String,
    pub description: String,
    pub body: String,
    pub file_path: String,
    /// `"user"` | `"project"`
    pub scope: String,
    pub origin: String,
    pub enabled: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PiSkillCatalog {
    pub user_dir: String,
    pub project_dir: Option<String>,
    pub project_trusted: bool,
    pub skills: Vec<PiSkillEntry>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ListPiSkillsRequest {
    pub project_path: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavePiSkillRequest {
    #[serde(default = "default_scope")]
    pub scope: String,
    pub name: String,
    pub description: Option<String>,
    pub body: String,
    pub enabled: Option<bool>,
    pub project_path: Option<String>,
    pub original_path: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeletePiSkillRequest {
    pub path: String,
    pub project_path: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TogglePiSkillRequest {
    pub path: String,
    pub enabled: bool,
    pub project_path: Option<String>,
}

fn default_scope() -> String {
    "user".to_string()
}

#[tauri::command]
pub async fn list_pi_skills(request: ListPiSkillsRequest) -> Result<PiSkillCatalog, String> {
    let base_agent_dir = agent_dir()?;
    discover_skills_in(&base_agent_dir, request.project_path.as_deref())
}

#[tauri::command]
pub async fn save_pi_skill(request: SavePiSkillRequest) -> Result<PiSkillCatalog, String> {
    let base_agent_dir = agent_dir()?;
    save_skill_in(&base_agent_dir, request)
}

#[tauri::command]
pub async fn toggle_pi_skill(request: TogglePiSkillRequest) -> Result<PiSkillCatalog, String> {
    let base_agent_dir = agent_dir()?;
    toggle_skill_in(&base_agent_dir, request)
}

#[tauri::command]
pub async fn delete_pi_skill(request: DeletePiSkillRequest) -> Result<PiSkillCatalog, String> {
    let base_agent_dir = agent_dir()?;
    delete_skill_in(&base_agent_dir, request)
}

pub fn validate_skill_slug(raw: &str) -> Result<String, String> {
    let trimmed = raw.trim().trim_start_matches('/');
    if trimmed.is_empty() {
        return Err("技能标识不能为空。".to_string());
    }
    if trimmed.len() > 64 {
        return Err("技能标识不能超过 64 个字符。".to_string());
    }
    if trimmed.contains("..")
        || trimmed.contains('/')
        || trimmed.contains('\\')
        || trimmed.starts_with('.')
        || trimmed.starts_with('-')
    {
        return Err("技能标识必须为安全的目录名，不能包含路径分隔符或 ..。".to_string());
    }
    let valid_chars = trimmed
        .chars()
        .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');
    if !valid_chars {
        return Err("技能标识仅支持字母、数字、连字符(-)和下划线(_)。".to_string());
    }
    Ok(trimmed.to_ascii_lowercase())
}

fn writable_skills_dir(
    base_agent_dir: &Path,
    scope: &str,
    project_path: Option<&str>,
) -> Result<PathBuf, String> {
    match scope {
        "user" => Ok(base_agent_dir.join("skills")),
        "project" => {
            let trimmed = project_path
                .map(str::trim)
                .filter(|value| !value.is_empty())
                .ok_or_else(|| "当前没有打开的项目，无法保存项目级技能。".to_string())?;
            Ok(Path::new(trimmed).join(".pi").join("skills"))
        }
        other => Err(format!("未知的技能作用域：{other}")),
    }
}

fn save_skill_in(base_agent_dir: &Path, request: SavePiSkillRequest) -> Result<PiSkillCatalog, String> {
    let slug = validate_skill_slug(&request.name)?;
    let root_dir = writable_skills_dir(base_agent_dir, &request.scope, request.project_path.as_deref())?;
    let skill_dir = root_dir.join(&slug);
    fs::create_dir_all(&skill_dir)
        .map_err(|err| format!("Failed to create skill directory {}: {err}", skill_dir.display()))?;

    let enabled = request.enabled.unwrap_or(true);
    let active_file = skill_dir.join("SKILL.md");
    let disabled_file = skill_dir.join("SKILL.md.disabled");
    let target_file = if enabled {
        active_file.clone()
    } else {
        disabled_file.clone()
    };

    if let Some(original) = request.original_path.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        let original_path = PathBuf::from(original);
        if original_path != active_file && original_path != disabled_file {
            if is_valid_skill_file_path(base_agent_dir, &original_path, request.project_path.as_deref()) {
                let _ = fs::remove_file(&original_path);
                if let Some(old_dir) = original_path.parent() {
                    let _ = fs::remove_dir(old_dir);
                }
            }
        }
    }

    let description = request
        .description
        .as_deref()
        .map(str::trim)
        .filter(|value| !value.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| slug.clone());
    let rendered = render_skill_markdown(&slug, &description, &request.body);

    let temp_path = target_file.with_extension("tmp");
    fs::write(&temp_path, rendered)
        .map_err(|err| format!("Failed to write {}: {err}", temp_path.display()))?;
    fs::rename(&temp_path, &target_file).map_err(|err| {
        let _ = fs::remove_file(&temp_path);
        format!("Failed to save skill at {}: {err}", target_file.display())
    })?;

    // Remove the sibling state file so only active OR disabled exists.
    if enabled && disabled_file.exists() {
        let _ = fs::remove_file(&disabled_file);
    } else if !enabled && active_file.exists() {
        let _ = fs::remove_file(&active_file);
    }

    crate::audit::ok(
        "skill_save",
        serde_json::json!({
            "scope": request.scope,
            "name": slug,
            "enabled": enabled,
        }),
    );
    discover_skills_in(base_agent_dir, request.project_path.as_deref())
}

fn toggle_skill_in(
    base_agent_dir: &Path,
    request: TogglePiSkillRequest,
) -> Result<PiSkillCatalog, String> {
    let source = PathBuf::from(request.path.trim());
    if !is_valid_skill_file_path(base_agent_dir, &source, request.project_path.as_deref()) {
        return Err("只能切换全局或当前项目下的技能文件。".to_string());
    }
    if !source.exists() {
        return Err(format!("技能文件不存在：{}", source.display()));
    }
    let parent = source
        .parent()
        .ok_or_else(|| "无效的技能目录。".to_string())?;
    let target = if request.enabled {
        parent.join("SKILL.md")
    } else {
        parent.join("SKILL.md.disabled")
    };
    if source != target {
        fs::rename(&source, &target)
            .map_err(|err| format!("Failed to toggle skill {}: {err}", source.display()))?;
    }
    crate::audit::ok(
        "skill_toggle",
        serde_json::json!({
            "path": target.display().to_string(),
            "enabled": request.enabled,
        }),
    );
    discover_skills_in(base_agent_dir, request.project_path.as_deref())
}

fn delete_skill_in(
    base_agent_dir: &Path,
    request: DeletePiSkillRequest,
) -> Result<PiSkillCatalog, String> {
    let target = PathBuf::from(request.path.trim());
    if !is_valid_skill_file_path(base_agent_dir, &target, request.project_path.as_deref()) {
        return Err("只能删除全局或项目级技能。".to_string());
    }
    if target.exists() {
        fs::remove_file(&target)
            .map_err(|err| format!("Failed to delete {}: {err}", target.display()))?;
    }
    if let Some(dir) = target.parent() {
        // Remove the skill directory only when empty so user assets aren't wiped blindly.
        let _ = fs::remove_dir(dir);
    }
    crate::audit::ok(
        "skill_delete",
        serde_json::json!({ "path": target.display().to_string() }),
    );
    discover_skills_in(base_agent_dir, request.project_path.as_deref())
}

fn is_valid_skill_file_path(
    base_agent_dir: &Path,
    candidate: &Path,
    project_path: Option<&str>,
) -> bool {
    let Some(file_name) = candidate.file_name().and_then(|n| n.to_str()) else {
        return false;
    };
    if file_name != "SKILL.md" && file_name != "SKILL.md.disabled" {
        return false;
    }
    if candidate.components().any(|c| matches!(c, std::path::Component::ParentDir)) {
        return false;
    }
    let Some(skill_dir) = candidate.parent() else {
        return false;
    };
    let Some(root_dir) = skill_dir.parent() else {
        return false;
    };
    let user_skills = base_agent_dir.join("skills");
    if root_dir == user_skills {
        return true;
    }
    if let Some(project_root) = project_path.map(str::trim).filter(|s| !s.is_empty()) {
        if root_dir == Path::new(project_root).join(".pi").join("skills") {
            return true;
        }
    }
    root_dir.ends_with(Path::new(".pi").join("skills"))
}

pub fn discover_skills_in(
    base_agent_dir: &Path,
    project_path: Option<&str>,
) -> Result<PiSkillCatalog, String> {
    let user_dir = base_agent_dir.join("skills");
    let cleaned_project = project_path.map(str::trim).filter(|p| !p.is_empty());
    let project_dir = cleaned_project.map(|p| Path::new(p).join(".pi").join("skills"));
    let project_trusted = cleaned_project.is_some_and(|p| is_project_trusted(Path::new(p)));

    let mut skills = Vec::new();
    let mut seen = HashSet::new();

    if project_trusted {
        if let Some(dir) = project_dir.as_ref() {
            collect_skills_dir(dir, "project", "项目", &mut skills, &mut seen);
        }
    }
    collect_skills_dir(&user_dir, "user", "全局", &mut skills, &mut seen);

    skills.sort_by(|a, b| a.name.cmp(&b.name).then(a.scope.cmp(&b.scope)));
    Ok(PiSkillCatalog {
        user_dir: user_dir.to_string_lossy().to_string(),
        project_dir: project_dir.map(|d| d.to_string_lossy().to_string()),
        project_trusted,
        skills,
    })
}

fn collect_skills_dir(
    dir: &Path,
    scope: &str,
    origin: &str,
    out: &mut Vec<PiSkillEntry>,
    seen: &mut HashSet<String>,
) {
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let Some(dir_name) = path.file_name().and_then(|n| n.to_str()) else {
            continue;
        };
        if dir_name.starts_with('.') {
            continue;
        }
        let active_path = path.join("SKILL.md");
        let disabled_path = path.join("SKILL.md.disabled");
        let (skill_file, enabled) = if active_path.is_file() {
            (active_path, true)
        } else if disabled_path.is_file() {
            (disabled_path, false)
        } else {
            continue;
        };
        let Ok(raw) = fs::read_to_string(&skill_file) else {
            continue;
        };
        let (frontmatter_name, frontmatter_desc, body) = parse_skill_markdown(&raw);
        let name = frontmatter_name
            .filter(|n| !n.trim().is_empty())
            .unwrap_or_else(|| dir_name.to_string());
        let dedup_key = format!("{scope}:{name}");
        if !seen.insert(dedup_key) {
            continue;
        }
        let description = frontmatter_desc
            .filter(|d| !d.trim().is_empty())
            .unwrap_or_else(|| fallback_description(&body, &name));
        out.push(PiSkillEntry {
            id: format!("{scope}:{dir_name}"),
            name,
            description,
            body,
            file_path: skill_file.to_string_lossy().to_string(),
            scope: scope.to_string(),
            origin: origin.to_string(),
            enabled,
        });
    }
}

pub fn render_skill_markdown(name: &str, description: &str, body: &str) -> String {
    let clean_body = body.replace("\r\n", "\n");
    let clean_body = clean_body.trim_end();
    format!(
        "---\nname: {}\ndescription: {}\n---\n\n{clean_body}\n",
        yaml_scalar(name),
        yaml_scalar(description)
    )
}

fn yaml_scalar(value: &str) -> String {
    let needs_quotes = value.is_empty()
        || value.starts_with(['"', '\'', '[', '{', '&', '*', '#', '!', '|', '>', '%', '@', '`'])
        || value.contains(": ")
        || value.contains('\n')
        || value.ends_with(':');
    if needs_quotes {
        format!("\"{}\"", value.replace('\\', "\\\\").replace('"', "\\\""))
    } else {
        value.to_string()
    }
}

pub fn parse_skill_markdown(raw: &str) -> (Option<String>, Option<String>, String) {
    let normalized = raw.replace("\r\n", "\n");
    if !normalized.starts_with("---\n") {
        return (None, None, normalized.trim().to_string());
    }
    let rest = &normalized[4..];
    let Some(end_idx) = rest.find("\n---") else {
        return (None, None, normalized.trim().to_string());
    };
    let header = &rest[..end_idx];
    let after = &rest[end_idx + 4..];
    let body = after.trim_start_matches('\n').trim_end().to_string();

    let mut name = None;
    let mut description = None;
    for line in header.lines() {
        let trimmed = line.trim();
        if let Some((key, value)) = trimmed.split_once(':') {
            let unquoted = unquote_yaml(value.trim());
            match key.trim() {
                "name" => name = Some(unquoted),
                "description" => description = Some(unquoted),
                _ => {}
            }
        }
    }
    (name, description, body)
}

fn unquote_yaml(value: &str) -> String {
    if value.len() >= 2
        && ((value.starts_with('"') && value.ends_with('"'))
            || (value.starts_with('\'') && value.ends_with('\'')))
    {
        let inner = &value[1..value.len() - 1];
        if value.starts_with('"') {
            return inner.replace("\\\"", "\"").replace("\\\\", "\\");
        }
        return inner.to_string();
    }
    value.to_string()
}

fn fallback_description(body: &str, name: &str) -> String {
    for line in body.lines() {
        let trimmed = line.trim().trim_start_matches('#').trim();
        if !trimmed.is_empty() {
            return trimmed.chars().take(DESCRIPTION_FALLBACK_LIMIT).collect();
        }
    }
    name.to_string()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{SystemTime, UNIX_EPOCH};

    fn temp_dir(label: &str) -> PathBuf {
        let nanos = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0);
        let dir = std::env::temp_dir().join(format!("picode-skills-test-{label}-{nanos}"));
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn validates_skill_slug_and_blocks_traversal() {
        assert_eq!(validate_skill_slug("Release-Check_1").unwrap(), "release-check_1");
        assert!(validate_skill_slug("../escape").is_err());
        assert!(validate_skill_slug("foo/bar").is_err());
        assert!(validate_skill_slug("bad space").is_err());
        assert!(validate_skill_slug("").is_err());
    }

    #[test]
    fn renders_and_parses_frontmatter_round_trip() {
        let rendered = render_skill_markdown(
            "doc-summary",
            "Summarize: documents cleanly",
            "# Steps\n\n1. Read\n2. Summarize",
        );
        let (name, desc, body) = parse_skill_markdown(&rendered);
        assert_eq!(name.as_deref(), Some("doc-summary"));
        assert_eq!(desc.as_deref(), Some("Summarize: documents cleanly"));
        assert_eq!(body, "# Steps\n\n1. Read\n2. Summarize");
    }

    #[test]
    fn save_toggle_list_and_delete_user_skill() {
        let root = temp_dir("crud");
        let agent = root.join("agent");
        fs::create_dir_all(&agent).unwrap();

        let catalog = save_skill_in(
            &agent,
            SavePiSkillRequest {
                scope: "user".to_string(),
                name: "weekly-report".to_string(),
                description: Some("Draft weekly reports".to_string()),
                body: "# Guide\nWrite bullets".to_string(),
                enabled: Some(true),
                project_path: None,
                original_path: None,
            },
        )
        .unwrap();

        assert_eq!(catalog.skills.len(), 1);
        assert_eq!(catalog.skills[0].name, "weekly-report");
        assert!(catalog.skills[0].enabled);

        let toggled = toggle_skill_in(
            &agent,
            TogglePiSkillRequest {
                path: catalog.skills[0].file_path.clone(),
                enabled: false,
                project_path: None,
            },
        )
        .unwrap();
        assert_eq!(toggled.skills.len(), 1);
        assert!(!toggled.skills[0].enabled);
        assert!(toggled.skills[0].file_path.ends_with("SKILL.md.disabled"));

        let after_delete = delete_skill_in(
            &agent,
            DeletePiSkillRequest {
                path: toggled.skills[0].file_path.clone(),
                project_path: None,
            },
        )
        .unwrap();
        assert!(after_delete.skills.is_empty());

        let _ = fs::remove_dir_all(root);
    }
}
