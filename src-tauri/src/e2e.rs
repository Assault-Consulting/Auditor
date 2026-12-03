// SPDX-FileCopyrightText: Assault Consulting
// SPDX-License-Identifier: Apache-2.0

//! Stand-ins for the native file dialogs, for end-to-end tests only (T-E2E).
//!
//! WebDriver drives the webview, but it cannot drive an operating system's
//! file dialog. A test that opens a chain has to name the file some other
//! way. With the `e2e` cargo feature, each dialog first looks for an answer
//! in the environment:
//! - `AUDITOR_E2E_PICK_<NAME>` holds the path a pick dialog returns;
//! - `AUDITOR_E2E_SAVE_DIR` holds the directory a save dialog writes into,
//!   under the suggested name.
//!
//! An empty value means the user cancelled.
//!
//! The feature is off in every build that ships. Without it, these
//! functions are constant `None`, and the dialogs are the only way a path
//! reaches this process. A release cannot be told a path by its environment.

use std::path::PathBuf;

/// The answer a test gave for the dialog `name`, if this is an e2e build and
/// it gave one. `Some(None)` is a cancelled dialog.
#[cfg(feature = "e2e")]
pub fn pick(name: &str) -> Option<Option<String>> {
    let value = std::env::var(format!("AUDITOR_E2E_PICK_{}", name.to_ascii_uppercase())).ok()?;
    Some((!value.is_empty()).then_some(value))
}

#[cfg(not(feature = "e2e"))]
pub fn pick(_name: &str) -> Option<Option<String>> {
    None
}

/// Where a save dialog writes `suggested`, if this is an e2e build with a
/// save directory named.
#[cfg(feature = "e2e")]
pub fn save(suggested: &str) -> Option<PathBuf> {
    let dir = std::env::var("AUDITOR_E2E_SAVE_DIR").ok()?;
    // Only the name is kept: a suggested name cannot climb out of the
    // directory the test chose.
    let name = std::path::Path::new(suggested).file_name()?;
    Some(PathBuf::from(dir).join(name))
}

#[cfg(not(feature = "e2e"))]
pub fn save(_suggested: &str) -> Option<PathBuf> {
    None
}

/// Open the main window so that a WebDriver can attach to it on Windows.
///
/// Edge WebDriver hands the webview its arguments, among them a debugging
/// port, in `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS`. wry always passes its
/// own arguments to WebView2, and the variable is then ignored: the first
/// Windows runs showed WebView2 started with wry's arguments alone, and no
/// debugging port to attach to. So in an e2e build the main window is not
/// created from the configuration (`tauri.e2e.json` sets `create: false`).
/// It is built here, from the same window configuration, with wry's default
/// arguments followed by the driver's. Elsewhere this changes nothing.
#[cfg(feature = "e2e")]
pub fn open_main_window(app: &tauri::App) -> tauri::Result<()> {
    let Some(config) = app.config().app.windows.iter().find(|w| !w.create) else {
        return Ok(());
    };
    #[allow(unused_mut)]
    let mut builder = tauri::WebviewWindowBuilder::from_config(app.handle(), config)?;
    #[cfg(windows)]
    {
        let driver = std::env::var("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS").unwrap_or_default();
        let args =
            format!("--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection {driver}");
        builder = builder.additional_browser_args(args.trim());
    }
    builder.build()?;
    Ok(())
}

#[cfg(not(feature = "e2e"))]
pub fn open_main_window(_app: &tauri::App) -> tauri::Result<()> {
    Ok(())
}

#[cfg(all(test, not(feature = "e2e")))]
mod tests {
    use super::*;

    #[test]
    fn a_shipped_build_takes_no_path_from_its_environment() {
        std::env::set_var("AUDITOR_E2E_PICK_CHAIN_FILE", "/etc/passwd");
        std::env::set_var("AUDITOR_E2E_SAVE_DIR", "/tmp");
        assert_eq!(pick("chain_file"), None);
        assert_eq!(save("report.json"), None);
    }
}
