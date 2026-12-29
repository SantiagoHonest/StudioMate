//! Starts the trusted process (packages/desktop-host) and talks to it over its stdin/stdout.
//! No socket or port is opened: only this app holds the pipe.

use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::path::PathBuf;
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{channel, Sender};
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter};

use crate::keychain;

/// Methods that talk to a chat provider: the app adds the key from the keychain itself.
const CREDENTIALED: &[&str] = &["assistantSend", "providerModels"];

/// The web view never supplies a key or an endpoint; only the keychain does.
fn with_credential(method: &str, params: &mut Value) {
    let Some(object) = params.as_object_mut() else { return };
    object.remove("credential");
    if !CREDENTIALED.contains(&method) {
        return;
    }
    let provider = object.get("provider").and_then(Value::as_str).unwrap_or_default();
    if !keychain::PROVIDERS.contains(&provider) {
        return;
    }
    if let Some(secret) = keychain::read(provider) {
        object.insert("credential".into(), secret);
    }
}

/// Same closed list as the host's protocol: checked here too, before anything is sent.
const METHODS: &[&str] = &[
    "status", "connect", "disconnect", "studio", "trackDetails", "pairBegin", "pairFinish",
    "getPolicy", "setProfile", "setRule", "setTrackLock", "grant", "revokeGrant", "lockWrites",
    "unlockWrites",
    "emergencyStop", "execute", "proposals", "approve", "reject", "plans", "planEdit",
    "planRefresh", "planApprove", "planResume", "planCancel", "history", "scriptStatus",
    "scriptInstall", "scriptUninstall", "scriptRestore", "connections", "integrationsStatus", "integrationTest", "smxCandidates", "smxPreview", "smxImport", "soundEntries", "soundSwitch", "assistantSettings", "providerUpdate",
    "providerSelect", "providerModels", "assistantSend", "assistantCancel", "assistantReset",
    "performanceGet", "performanceSet", "localModelUnload",
];

type Pending = Arc<Mutex<HashMap<u64, Sender<Value>>>>;

pub struct Host {
    child: Mutex<Child>,
    stdin: Mutex<Option<ChildStdin>>,
    pending: Pending,
    next_id: AtomicU64,
}

fn error(code: &str, message: &str) -> Value {
    json!({ "code": code, "message": message })
}

impl Host {
    pub fn start(resources: Option<PathBuf>, app: AppHandle) -> std::io::Result<Host> {
        let mut command = host_command(resources);
        let mut child = command
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::inherit())
            .spawn()?;
        let stdin = child.stdin.take();
        let stdout = child.stdout.take().expect("host stdout is piped");
        let pending: Pending = Arc::new(Mutex::new(HashMap::new()));

        let readers = Arc::clone(&pending);
        std::thread::spawn(move || {
            for line in BufReader::new(stdout).lines().map_while(Result::ok) {
                let Ok(message) = serde_json::from_str::<Value>(&line) else { continue };
                // Lines without an id are events (proposals changed, a streamed answer…).
                if message.get("event").and_then(Value::as_str).is_some() {
                    let _ = app.emit("host-event", message); // no window yet: nothing to tell
                    continue;
                }
                let Some(id) = message.get("id").and_then(Value::as_u64) else { continue };
                if let Some(sender) = readers.lock().expect("pending lock").remove(&id) {
                    let _ = sender.send(message); // the caller may have timed out
                }
            }
        });

        Ok(Host {
            child: Mutex::new(child),
            stdin: Mutex::new(stdin),
            pending,
            next_id: AtomicU64::new(1),
        })
    }

    pub async fn call(&self, method: String, mut params: Value) -> Result<Value, Value> {
        if !METHODS.contains(&method.as_str()) {
            return Err(error("UNKNOWN_OPERATION", "Unknown method"));
        }
        with_credential(&method, &mut params);
        let id = self.next_id.fetch_add(1, Ordering::Relaxed);
        let (sender, receiver) = channel();
        self.pending.lock().expect("pending lock").insert(id, sender);

        let line = json!({ "id": id, "method": method, "params": params }).to_string();
        {
            let mut stdin = self.stdin.lock().expect("stdin lock");
            let Some(pipe) = stdin.as_mut() else {
                return Err(error("DISCONNECTED", "StudioMate is closing"));
            };
            if writeln!(pipe, "{line}").and_then(|_| pipe.flush()).is_err() {
                return Err(error("DISCONNECTED", "The StudioMate process stopped"));
            }
        }

        // A local model can take minutes; everything else answers in seconds.
        let wait = match method.as_str() {
            "assistantSend" => 240,
            "planApprove" => 120,
            _ => 20,
        };
        let pending = Arc::clone(&self.pending);
        let answer = tauri::async_runtime::spawn_blocking(move || {
            let result = receiver.recv_timeout(Duration::from_secs(wait));
            pending.lock().expect("pending lock").remove(&id);
            result
        })
        .await
        .map_err(|_| error("INTERNAL", "Internal error"))?
        .map_err(|_| error("TIMEOUT", "StudioMate did not answer in time"))?;

        if answer.get("ok").and_then(Value::as_bool) == Some(true) {
            Ok(answer.get("result").cloned().unwrap_or(Value::Null))
        } else {
            Err(answer
                .get("error")
                .cloned()
                .unwrap_or_else(|| error("INTERNAL", "Internal error")))
        }
    }

    pub fn shutdown(&self) {
        drop(self.stdin.lock().expect("stdin lock").take());
        let mut child = self.child.lock().expect("child lock");
        for _ in 0..30 {
            if let Ok(Some(_)) = child.try_wait() {
                return;
            }
            std::thread::sleep(Duration::from_millis(100));
        }
        let _ = child.kill();
    }
}

/// Development: Node running the built host from the repository.
/// Compiled out of release builds, so the repository path never ships.
#[cfg(debug_assertions)]
fn host_command(_resources: Option<PathBuf>) -> Command {
    let repo = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../..");
    let node = std::env::var("STUDIOMATE_NODE").unwrap_or_else(|_| "node".into());
    let mut command = Command::new(node);
    command.arg(repo.join("packages/desktop-host/dist/main.js"));
    command
}

/// Packaged: the bundled host binary next to the app's executable.
#[cfg(not(debug_assertions))]
fn host_command(resources: Option<PathBuf>) -> Command {
    let executable = std::env::current_exe().expect("current executable");
    let mut command = Command::new(executable.with_file_name("studiomate-host"));
    if let Some(resources) = resources {
        command
            .arg("--script-source")
            .arg(resources.join("remote-script/StudioMateProbe"));
    }
    command
}
