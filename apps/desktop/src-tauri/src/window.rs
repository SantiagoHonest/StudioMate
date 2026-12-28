//! Remembers where the window was and whether it was in companion mode. Only this app's own
//! configuration folder is written.

use serde_json::{json, Value};
use std::fs;
use std::path::PathBuf;
use tauri::{LogicalSize, Manager, PhysicalPosition, PhysicalSize, Runtime, WebviewWindow, Window};

const COMPACT: (f64, f64) = (420.0, 760.0);
const COMPACT_MIN: (f64, f64) = (360.0, 520.0);
const FULL_MIN: (f64, f64) = (760.0, 560.0);

fn state_file<R: Runtime, M: Manager<R>>(manager: &M) -> Option<PathBuf> {
    manager.path().app_config_dir().ok().map(|dir| dir.join("window.json"))
}

fn load<R: Runtime, M: Manager<R>>(manager: &M) -> Value {
    state_file(manager)
        .and_then(|path| fs::read_to_string(path).ok())
        .and_then(|text| serde_json::from_str(&text).ok())
        .unwrap_or_else(|| json!({}))
}

fn save<R: Runtime, M: Manager<R>>(manager: &M, state: &Value) {
    let Some(path) = state_file(manager) else { return };
    if let Some(dir) = path.parent() {
        let _ = fs::create_dir_all(dir); // a missing folder only means nothing is remembered
    }
    let _ = fs::write(path, state.to_string());
}

/// Saves the frame for the current mode, so each mode keeps its own size.
pub fn remember<R: Runtime>(window: &Window<R>) {
    let (Ok(position), Ok(size)) = (window.outer_position(), window.inner_size()) else { return };
    if window.is_minimized().unwrap_or(false) {
        return;
    }
    let mut state = load(window);
    let mode = if state["compact"].as_bool() == Some(true) { "compactFrame" } else { "fullFrame" };
    state[mode] = json!({ "x": position.x, "y": position.y, "w": size.width, "h": size.height });
    save(window, &state);
}

fn frame_of(state: &Value, mode: &str) -> Option<(PhysicalPosition<i32>, PhysicalSize<u32>)> {
    let frame = state.get(mode)?;
    let number = |key: &str| frame.get(key).and_then(Value::as_i64);
    let (x, y, w, h) = (number("x")?, number("y")?, number("w")?, number("h")?);
    if w < 300 || h < 400 {
        return None;
    }
    Some((PhysicalPosition::new(x as i32, y as i32), PhysicalSize::new(w as u32, h as u32)))
}

pub fn restore<R: Runtime>(window: &WebviewWindow<R>) {
    let state = load(window);
    let compact = state["compact"].as_bool() == Some(true);
    let _ = set_limits(window, compact);
    let _ = window.set_always_on_top(compact && state["onTop"].as_bool() == Some(true));
    if let Some((position, size)) = frame_of(&state, if compact { "compactFrame" } else { "fullFrame" }) {
        let _ = window.set_size(size);
        let _ = window.set_position(position);
    }
}

fn set_limits<R: Runtime>(window: &WebviewWindow<R>, compact: bool) -> tauri::Result<()> {
    let (w, h) = if compact { COMPACT_MIN } else { FULL_MIN };
    window.set_min_size(Some(LogicalSize::new(w, h)))
}

pub fn apply_mode<R: Runtime>(window: &WebviewWindow<R>, compact: bool, on_top: bool) -> tauri::Result<()> {
    let mut state = load(window);
    state["compact"] = json!(compact);
    state["onTop"] = json!(on_top);
    save(window, &state);
    set_limits(window, compact)?;
    window.set_always_on_top(compact && on_top)?;
    match frame_of(&state, if compact { "compactFrame" } else { "fullFrame" }) {
        Some((position, size)) => {
            window.set_size(size)?;
            window.set_position(position)?;
        }
        None if compact => window.set_size(LogicalSize::new(COMPACT.0, COMPACT.1))?,
        None => window.set_size(LogicalSize::new(1120.0, 800.0))?,
    }
    Ok(())
}
