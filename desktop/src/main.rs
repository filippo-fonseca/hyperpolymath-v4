// Hyperpolymath in its own window. The app is the website: this opens it,
// remembers that you signed in, and sends every other link to your browser.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use tauri::{webview::NewWindowResponse, Manager, Url, WebviewUrl, WebviewWindowBuilder};
use tauri_plugin_opener::OpenerExt;

/// Running your own copy? Build with HYPERPOLYMATH_URL set to its address.
const SITE: &str = match option_env!("HYPERPOLYMATH_URL") {
    Some(url) => url,
    None => "https://v4.hyperpolymath.com",
};

/// Pages that open here. Google refuses to sign people in inside an app's
/// window, so connecting it happens in the browser like any other outside link.
fn stays_inside(url: &Url, site: &Url) -> bool {
    let local = url.scheme() == "tauri" || url.scheme() == "about" || url.host_str() == Some("tauri.localhost");
    local || (url.origin() == site.origin() && !url.path().starts_with("/api/google/"))
}

/// Only things a browser or mail app should open. Never a file or a program.
fn may_leave(url: &Url) -> bool {
    matches!(url.scheme(), "https" | "http" | "mailto")
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let site = Url::parse(SITE)?;
            let (moving, opening) = (app.handle().clone(), app.handle().clone());
            let leave = |app: &tauri::AppHandle, url: &Url| {
                if may_leave(url) {
                    let _ = app.opener().open_url(url.as_str(), None::<&str>);
                }
            };
            WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()))
                .title("Hyperpolymath")
                .inner_size(1240.0, 860.0)
                .min_inner_size(360.0, 480.0)
                .initialization_script(format!("window.SITE = {SITE:?};"))
                .on_navigation(move |url| {
                    let inside = stays_inside(url, &site);
                    if !inside {
                        leave(&moving, url);
                    }
                    inside
                })
                .on_new_window(move |url, _| {
                    leave(&opening, &url);
                    NewWindowResponse::Deny
                })
                .build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("could not open the window");
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_the_app_inside_and_everything_else_out() {
        let site = Url::parse("https://app.example.com").unwrap();
        let inside = |u: &str| stays_inside(&Url::parse(u).unwrap(), &site);
        assert!(inside("https://app.example.com/?v=today"));
        assert!(inside("tauri://localhost/index.html"));
        assert!(!inside("https://app.example.com/api/google/connect"));
        assert!(!inside("https://app.example.com.evil.test/"));
        assert!(!inside("http://app.example.com/"));
        assert!(!inside("https://docs.google.com/document/d/1"));
        assert!(may_leave(&Url::parse("mailto:a@example.com").unwrap()));
        assert!(!may_leave(&Url::parse("file:///etc/passwd").unwrap()));
    }
}
