//! Cross-platform desktop shell for RUBHYSANT.
//!
//! Opens a native window (tao) hosting the universe web client in a system
//! WebView (wry). The CLI starts the embedded universe server first and then
//! hands its local URL to [`run`]. Failures are returned as readable errors so
//! the CLI can log them, show a message and fall back to the browser instead of
//! exiting silently.

use std::panic::{catch_unwind, AssertUnwindSafe};
use tao::{
    dpi::LogicalSize,
    event::{Event, WindowEvent},
    event_loop::{ControlFlow, EventLoop},
    window::WindowBuilder,
};
use wry::WebViewBuilder;

/// Open the RUBHYSANT desktop window pointed at `url`. Blocks until the
/// window is closed. Returns a clear error when the display/GTK backend or the
/// system WebView cannot start (for example a headless session without
/// `DISPLAY`, a missing WebKitGTK runtime, or Windows without WebView2).
pub fn run(url: &str, title: &str) -> Result<(), String> {
    let event_loop = match catch_unwind(AssertUnwindSafe(EventLoop::new)) {
        Ok(loop_) => loop_,
        Err(_) => {
            return Err(
                "gagal memulai backend jendela GTK/display — pastikan sesi grafis (DISPLAY/Wayland) aktif dan runtime WebKitGTK 4.1 terpasang"
                    .to_string(),
            )
        }
    };
    let window = WindowBuilder::new()
        .with_title(title)
        .with_inner_size(LogicalSize::new(1440.0, 920.0))
        .with_min_inner_size(LogicalSize::new(960.0, 640.0))
        .build(&event_loop)
        .map_err(|e| format!("gagal membuat jendela desktop: {e}"))?;

    let webview = WebViewBuilder::new()
        .with_url(url)
        .with_devtools(cfg!(debug_assertions))
        .build(&window)
        .map_err(|e| {
            if cfg!(target_os = "windows") {
                format!(
                    "gagal membuat webview (pastikan Microsoft Edge WebView2 Runtime terpasang dari https://developer.microsoft.com/microsoft-edge/webview2/): {e}"
                )
            } else if cfg!(target_os = "linux") {
                format!("gagal membuat webview (pastikan libwebkit2gtk-4.1 terpasang): {e}")
            } else {
                format!("gagal membuat webview: {e}")
            }
        })?;

    window.set_visible(true);
    event_loop.run(move |event, _, control_flow| {
        let _keep_webview_alive = &webview;
        *control_flow = ControlFlow::Wait;
        if let Event::WindowEvent { event: WindowEvent::CloseRequested, .. } = event {
            *control_flow = ControlFlow::Exit;
        }
    });
}
