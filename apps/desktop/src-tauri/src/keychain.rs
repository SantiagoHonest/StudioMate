//! API keys for remote chat providers, in the macOS keychain. Items are created by this app,
//! so the keychain asks the person before any other program (a shell, another agent) reads
//! them. Keys never go back to the web view: the app adds them to the one request that
//! needs them, and the host process drops them when the request ends.

use core_foundation::base::{CFType, CFTypeRef, OSStatus, TCFType};
use core_foundation::boolean::CFBoolean;
use core_foundation::data::{CFData, CFDataRef};
use core_foundation::dictionary::{CFDictionary, CFDictionaryRef};
use core_foundation::string::{CFString, CFStringRef};
use serde_json::{json, Value};

#[link(name = "Security", kind = "framework")]
extern "C" {
    static kSecClass: CFStringRef;
    static kSecClassGenericPassword: CFStringRef;
    static kSecAttrService: CFStringRef;
    static kSecAttrAccount: CFStringRef;
    static kSecAttrLabel: CFStringRef;
    static kSecValueData: CFStringRef;
    static kSecReturnData: CFStringRef;
    fn SecItemAdd(attributes: CFDictionaryRef, result: *mut CFTypeRef) -> OSStatus;
    fn SecItemCopyMatching(query: CFDictionaryRef, result: *mut CFTypeRef) -> OSStatus;
    fn SecItemDelete(query: CFDictionaryRef) -> OSStatus;
}

const SERVICE: &str = "lab.sensorium.studiomate.ai";
const NOT_FOUND: OSStatus = -25300;
pub const PROVIDERS: &[&str] = &["openai", "anthropic", "compatible"];

fn key(name: CFStringRef) -> CFType {
    unsafe { CFString::wrap_under_get_rule(name) }.as_CFType()
}

fn base(account: &str) -> Vec<(CFType, CFType)> {
    vec![
        (key(unsafe { kSecClass }), key(unsafe { kSecClassGenericPassword })),
        (key(unsafe { kSecAttrService }), CFString::new(SERVICE).as_CFType()),
        (key(unsafe { kSecAttrAccount }), CFString::new(account).as_CFType()),
    ]
}

fn dictionary(pairs: Vec<(CFType, CFType)>) -> CFDictionary<CFType, CFType> {
    CFDictionary::from_CFType_pairs(&pairs)
}

/// Stores `{ key, baseUrl }` for a provider, replacing what was there.
pub fn store(account: &str, secret: &Value) -> Result<(), String> {
    remove(account)?;
    let mut pairs = base(account);
    pairs.push((
        key(unsafe { kSecAttrLabel }),
        CFString::new("StudioMate · clave de proveedor de IA").as_CFType(),
    ));
    let bytes = secret.to_string().into_bytes();
    pairs.push((key(unsafe { kSecValueData }), CFData::from_buffer(&bytes).as_CFType()));
    let status = unsafe { SecItemAdd(dictionary(pairs).as_concrete_TypeRef(), std::ptr::null_mut()) };
    if status == 0 {
        Ok(())
    } else {
        Err(format!("Keychain error {status}"))
    }
}

pub fn read(account: &str) -> Option<Value> {
    let mut pairs = base(account);
    pairs.push((key(unsafe { kSecReturnData }), CFBoolean::true_value().as_CFType()));
    let mut result: CFTypeRef = std::ptr::null();
    let status =
        unsafe { SecItemCopyMatching(dictionary(pairs).as_concrete_TypeRef(), &mut result) };
    if status != 0 || result.is_null() {
        return None;
    }
    let data = unsafe { CFData::wrap_under_create_rule(result as CFDataRef) };
    serde_json::from_slice(data.bytes()).ok()
}

/// Whether a key is stored, without reading it.
pub fn exists(account: &str) -> bool {
    let status = unsafe {
        SecItemCopyMatching(dictionary(base(account)).as_concrete_TypeRef(), std::ptr::null_mut())
    };
    status == 0
}

pub fn remove(account: &str) -> Result<(), String> {
    let status = unsafe { SecItemDelete(dictionary(base(account)).as_concrete_TypeRef()) };
    if status == 0 || status == NOT_FOUND {
        Ok(())
    } else {
        Err(format!("Keychain error {status}"))
    }
}

/// An endpoint the chat may use: https anywhere, or http only on this computer.
pub fn allowed_base_url(url: &str) -> bool {
    let local = ["http://127.0.0.1", "http://localhost", "http://[::1]"];
    let rest = |prefix: &str| url.strip_prefix(prefix).map(|tail| tail.is_empty() || tail.starts_with(':') || tail.starts_with('/'));
    (url.starts_with("https://") && url.len() > 8 && !url.contains('@'))
        || local.iter().any(|prefix| rest(prefix) == Some(true))
}

/// What the interface may know: which providers have a key, and the compatible endpoint.
pub fn status() -> Value {
    let compatible = read("compatible");
    json!({
        "openai": exists("openai"),
        "anthropic": exists("anthropic"),
        "compatible": compatible.is_some(),
        "compatibleBaseUrl": compatible.and_then(|secret| secret.get("baseUrl").cloned()),
    })
}
