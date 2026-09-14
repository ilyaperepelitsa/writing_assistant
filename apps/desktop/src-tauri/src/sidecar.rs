use std::io::{Read, Write};
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::Mutex;
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use tauri::{AppHandle, Manager};

const LOCALHOST: &str = "127.0.0.1";

#[derive(Default)]
pub struct SupervisedChildren(pub Mutex<Vec<Child>>);

struct SidecarSpec {
    name: &'static str,
    program: PathBuf,
    args: Vec<String>,
    cwd: Option<PathBuf>,
    env: Vec<(&'static str, String)>,
}

pub fn spawn_all(app: &AppHandle) {
    if cfg!(debug_assertions) {
        return;
    }

    let api_port = match reserve_local_port() {
        Some(port) => port,
        None => {
            eprintln!("[writing-assistant] could not reserve an API port");
            return;
        }
    };
    let ui_port = match reserve_local_port() {
        Some(port) => port,
        None => {
            eprintln!("[writing-assistant] could not reserve a UI port");
            return;
        }
    };
    let api_addr = format!("{LOCALHOST}:{api_port}");
    let ui_addr = format!("{LOCALHOST}:{ui_port}");
    let api_url = format!("http://{api_addr}");
    let ui_url = format!(
        "http://{ui_addr}/?api={}",
        api_url.replace(":", "%3A").replace("/", "%2F")
    );

    let (specs, startup_token) = match build_specs(app, api_port, ui_port, &api_url) {
        Some(result) => result,
        None => {
            eprintln!("[writing-assistant] resource dir unavailable; skipping sidecars");
            return;
        }
    };

    let state = app.state::<SupervisedChildren>();
    for spec in specs {
        if !spec.program.exists() {
            eprintln!(
                "[writing-assistant] {} missing at {}; skipping",
                spec.name,
                spec.program.display()
            );
            continue;
        }
        let mut cmd = Command::new(&spec.program);
        cmd.args(&spec.args)
            .stdout(Stdio::inherit())
            .stderr(Stdio::inherit());
        if let Some(cwd) = &spec.cwd {
            cmd.current_dir(cwd);
        }
        for (key, value) in &spec.env {
            cmd.env(key, value);
        }
        match cmd.spawn() {
            Ok(child) => {
                eprintln!("[writing-assistant] started {} pid {}", spec.name, child.id());
                if let Ok(mut children) = state.0.lock() {
                    children.push(child);
                }
            }
            Err(err) => eprintln!("[writing-assistant] failed to start {}: {err}", spec.name),
        }
    }

    if let Some(window) = app.get_webview_window("main") {
        thread::spawn(move || {
            if !wait_for_port(&ui_addr, Duration::from_secs(30)) {
                eprintln!("[writing-assistant] UI server did not come up");
                return;
            }
            if !wait_for_api_token(&api_addr, &startup_token, Duration::from_secs(30)) {
                eprintln!("[writing-assistant] API server did not return the expected startup token");
                return;
            }
            if let Ok(url) = ui_url.parse::<tauri::Url>() {
                let _ = window.navigate(url);
            }
        });
    }
}

pub fn shutdown(app: &AppHandle) {
    let state = app.state::<SupervisedChildren>();
    let mut children = match state.0.lock() {
        Ok(guard) => guard,
        Err(poisoned) => poisoned.into_inner(),
    };
    for mut child in children.drain(..) {
        let _ = child.kill();
        let _ = child.wait();
    }
}

fn build_specs(
    app: &AppHandle,
    api_port: u16,
    ui_port: u16,
    api_url: &str,
) -> Option<(Vec<SidecarSpec>, String)> {
    let root = std::env::var("WRITING_ASSISTANT_SIDECAR_DIR")
        .map(PathBuf::from)
        .ok()
        .or_else(|| app.path().resource_dir().ok().map(|dir| dir.join("resources")))?;
    let api_bin = std::env::var("WRITING_ASSISTANT_API_BIN")
        .map(PathBuf::from)
        .unwrap_or_else(|_| root.join(exe_name("writing-assistant-api")));
    let next_dir = std::env::var("WRITING_ASSISTANT_NEXT_DIR")
        .map(PathBuf::from)
        .unwrap_or_else(|_| root.join("next-standalone"));
    let node_bin = std::env::var("WRITING_ASSISTANT_NODE_BIN")
        .map(PathBuf::from)
        .unwrap_or_else(|_| root.join(exe_name("node")));
    let data_dir = std::env::var("WRITING_ASSISTANT_DATA_DIR")
        .map(PathBuf::from)
        .ok()
        .or_else(|| app.path().app_data_dir().ok());
    let startup_token =
        std::env::var("WRITING_ASSISTANT_STARTUP_TOKEN").unwrap_or_else(|_| new_startup_token());
    let mut api_env = data_dir
        .map(|path| vec![("WRITING_ASSISTANT_DATA_DIR", path.to_string_lossy().into_owned())])
        .unwrap_or_default();
    api_env.push(("WRITING_ASSISTANT_STARTUP_TOKEN", startup_token.clone()));

    Some((vec![
        SidecarSpec {
            name: "assistant-api",
            program: api_bin,
            args: vec![
                "--host".into(),
                LOCALHOST.into(),
                "--port".into(),
                api_port.to_string(),
            ],
            cwd: None,
            env: api_env,
        },
        SidecarSpec {
            name: "ui-server",
            program: node_bin,
            args: vec![next_dir.join("server.js").to_string_lossy().into_owned()],
            cwd: Some(next_dir),
            env: vec![
                ("PORT", ui_port.to_string()),
                ("HOSTNAME", LOCALHOST.into()),
                ("NEXT_PUBLIC_ASSISTANT_API_BASE", api_url.to_string()),
            ],
        },
    ], startup_token))
}

#[cfg(windows)]
fn exe_name(stem: &str) -> String {
    format!("{stem}.exe")
}

#[cfg(not(windows))]
fn exe_name(stem: &str) -> String {
    stem.to_string()
}

fn wait_for_port(addr: &str, timeout: Duration) -> bool {
    let target: SocketAddr = match addr.parse() {
        Ok(parsed) => parsed,
        Err(_) => return false,
    };
    let deadline = Instant::now() + timeout;
    while Instant::now() < deadline {
        if TcpStream::connect_timeout(&target, Duration::from_millis(500)).is_ok() {
            return true;
        }
        thread::sleep(Duration::from_millis(250));
    }
    false
}

fn wait_for_api_token(addr: &str, token: &str, timeout: Duration) -> bool {
    let target: SocketAddr = match addr.parse() {
        Ok(parsed) => parsed,
        Err(_) => return false,
    };
    let deadline = Instant::now() + timeout;
    while Instant::now() < deadline {
        if let Ok(mut stream) = TcpStream::connect_timeout(&target, Duration::from_millis(500)) {
            let _ = stream.set_read_timeout(Some(Duration::from_millis(800)));
            let request = format!(
                "GET /health HTTP/1.1\r\nHost: {addr}\r\nConnection: close\r\n\r\n"
            );
            if stream.write_all(request.as_bytes()).is_ok() {
                let mut response = String::new();
                if stream.read_to_string(&mut response).is_ok()
                    && response.contains("\"status\":\"ok\"")
                    && response.contains("\"startup_token\"")
                    && response.contains(token)
                {
                    return true;
                }
            }
        }
        thread::sleep(Duration::from_millis(250));
    }
    false
}

fn new_startup_token() -> String {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_nanos())
        .unwrap_or_default();
    format!("{}-{nanos}", std::process::id())
}

fn reserve_local_port() -> Option<u16> {
    let listener = TcpListener::bind((LOCALHOST, 0)).ok()?;
    Some(listener.local_addr().ok()?.port())
}
