mod album;
mod assoc;
mod autostart;
#[cfg(test)]
mod bench;
mod boot;
mod cli;
#[cfg(test)]
mod cors_tests;
mod clipboard;
mod natural;
mod original;
mod paths;
mod pool;
mod scheme;
mod settings;
mod share;
mod shell;
mod splash;
mod svgz;
mod tray;
mod update;
mod wallpaper;
mod window;
// Decoders live in the `vislo-core` crate; bound here so `crate::decode` and friends keep resolving.
use vislo_core::{decode, exif_info, resize, thumbs};

use paths::Allowed;
use pool::Pool;
use scheme::Services;
use std::{path::Path, sync::Arc};
use tauri::{AppHandle, Emitter, Manager, State};

const THUMB_CACHE_BUDGET: u64 = 256 * 1024 * 1024;
const JOB_BACKLOG: usize = 256;

/// How the process was launched: the file it was given (file association / "Open with") and
/// whether it should start parked in the tray (`--background`, from the login entry).
struct Launch {
    path: Option<String>,
    background: bool,
    /// A native splash is already painting the picture (see splash.rs).
    splash: bool,
}

#[tauri::command]
fn initial_path(launch: State<Launch>) -> Option<String> {
    launch.path.clone()
}

/// Lists the folder of `path` and remembers it as opened so the `vislo` protocol and `file_info`
/// accept paths inside it.
#[tauri::command]
async fn open_path(
    svc: State<'_, Arc<Services>>,
    path: String,
) -> Result<album::Album, album::OpenError> {
    let album = album::open(Path::new(&path))?;
    svc.allowed.allow_dir(Path::new(&album.dir));
    Ok(album)
}

/// Sync check for the folder on screen: `null` while nothing was added, removed or renamed in it.
#[tauri::command]
async fn list_changed(
    path: String,
    stamp: Option<String>,
) -> Result<Option<album::Album>, album::OpenError> {
    album::list_changed(Path::new(&path), stamp.as_deref())
}

#[tauri::command]
async fn file_info(svc: State<'_, Arc<Services>>, path: String) -> Result<exif_info::Info, String> {
    let file = svc.allowed.resolve(&path)?;
    Ok(exif_info::info(&file))
}

#[tauri::command]
fn get_settings(store: State<settings::Store>) -> settings::Settings {
    store.get()
}

#[tauri::command]
fn set_settings(
    store: State<settings::Store>,
    settings: settings::Settings,
) -> Result<settings::Settings, String> {
    // the Run entry is touched only when the choice changes, and is reverted if the save fails,
    // so a blocked registry neither fails every later save nor leaves the entry out of step
    let start = settings.clone().normalised().start_with_windows;
    autostart::with_entry_for(store.get().start_with_windows, start, autostart::apply, || {
        store.set(settings)
    })
}

/// Registers Vislo as handler of the chosen format groups (none = all), then opens Settings so
/// the user can confirm it.
#[tauri::command]
fn register_associations(groups: Vec<String>) -> Result<(), String> {
    assoc::register(&groups)?;
    assoc::open_settings()
}

/// The "Image files" open dialog; `None` when cancelled.
#[tauri::command]
async fn pick_image(app: AppHandle, window: tauri::WebviewWindow) -> Option<String> {
    use tauri_plugin_dialog::DialogExt;
    let exts: Vec<&str> = album::extensions().collect();
    // Parented, so the viewer is blocked while the dialog is up and a second one cannot stack.
    let file = app
        .dialog()
        .file()
        .set_parent(&window)
        .add_filter("Image files", &exts)
        .blocking_pick_file()?;
    file.into_path()
        .ok()
        .map(|p| p.to_string_lossy().into_owned())
}

#[tauri::command]
async fn copy_image(svc: State<'_, Arc<Services>>, path: String) -> Result<Option<(u32, u32)>, String> {
    clipboard::copy_image(&svc.allowed.resolve(&path)?)
}

#[tauri::command]
async fn reveal_in_folder(svc: State<'_, Arc<Services>>, path: String) -> Result<(), String> {
    shell::reveal(&svc.allowed.resolve(&path)?)
}

#[tauri::command]
async fn open_with(svc: State<'_, Arc<Services>>, path: String) -> Result<(), String> {
    shell::open_with(&svc.allowed.resolve(&path)?)
}

/// Where converted wallpaper and lock screen pictures are kept: Windows keeps referring to them.
fn desk_dir(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    app.path().app_data_dir().map(|d| d.join("desk")).map_err(|e| e.to_string())
}

#[tauri::command]
async fn set_wallpaper(app: AppHandle, svc: State<'_, Arc<Services>>, path: String) -> Result<(), String> {
    let (src, dir) = (svc.allowed.resolve(&path)?, desk_dir(&app)?);
    tauri::async_runtime::spawn_blocking(move || wallpaper::set_wallpaper(&src, &dir))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn set_lock_screen(app: AppHandle, svc: State<'_, Arc<Services>>, path: String) -> Result<(), String> {
    let (src, dir) = (svc.allowed.resolve(&path)?, desk_dir(&app)?);
    tauri::async_runtime::spawn_blocking(move || wallpaper::set_lock_screen(&src, &dir))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
async fn share_picture(window: tauri::WebviewWindow, svc: State<'_, Arc<Services>>, path: String) -> Result<(), String> {
    let src = svc.allowed.resolve(&path)?;
    tauri::async_runtime::spawn_blocking(move || share::share_file(&window, &src))
        .await
        .map_err(|e| e.to_string())?
}

/// Looks for a newer release on GitHub; `None` when this build is current.
#[tauri::command]
async fn check_update() -> Result<Option<update::Update>, String> {
    tauri::async_runtime::spawn_blocking(|| update::check(env!("CARGO_PKG_VERSION")))
        .await
        .map_err(|e| e.to_string())?
}

/// Downloads and verifies the latest installer, starts it and quits so it can replace the files.
#[tauri::command]
async fn install_update(app: AppHandle) -> Result<(), String> {
    let _session = update::InstallSession::start()?;
    let reporter = app.clone();
    let setup = tauri::async_runtime::spawn_blocking(move || {
        update::fetch_installer(env!("CARGO_PKG_VERSION"), &mut |p| {
            let _ = reporter.emit("update-progress", p);
        })
    })
    .await
    .map_err(|e| e.to_string())??;
    update::run_installer(setup)?;
    app.exit(0);
    Ok(())
}

/// Stops a download that `install_update` is running; the partial file is discarded.
#[tauri::command]
fn cancel_update() {
    update::cancel_install();
}

/// Portable copies cannot replace themselves: send the user to the releases page.
#[tauri::command]
fn open_releases() -> Result<(), String> {
    shell::open_url(&format!("https://github.com/{}/releases/latest", update::REPO))
}

fn setup(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let cache_dir = app.path().app_cache_dir()?.join("thumbs");
    let workers = std::thread::available_parallelism()
        .map_or(2, |n| n.get())
        .clamp(2, 6);
    app.manage(Arc::new(Services {
        allowed: Allowed::default(),
        pool: Pool::new(workers, JOB_BACKLOG),
        cache_dir: cache_dir.clone(),
    }));

    let store = settings::Store::open(app.path().app_config_dir()?.join("settings.json"));
    let current = store.get();
    app.manage(store);
    std::thread::spawn(update::remove_stale_runs_at_startup);

    let launch = app.state::<Launch>();
    if launch.background && !current.keep_ready {
        let _ = autostart::apply(false); // drop the stale login entry that started us
        app.handle().exit(0);
        return Ok(());
    }
    let (init_script, launch_dir) = boot::script(
        &current,
        launch.path.as_deref(),
        launch.background,
        launch.splash,
    );
    if let Some(dir) = launch_dir {
        // Authorised now so the page can start loading the picture before any IPC round trip.
        app.state::<Arc<Services>>().allowed.allow_dir(&dir);
    }
    // Neither may stop the viewer from starting (policy-blocked Run key, tray not ready at sign-in).
    if let Err(e) = autostart::apply(current.start_with_windows) {
        eprintln!("vislo: login entry not updated: {e}");
    }
    if current.keep_ready {
        if let Err(e) = tray::ensure(app.handle()) {
            eprintln!("vislo: tray icon unavailable: {e}");
        }
    }

    std::thread::spawn(move || {
        if let Err(e) = thumbs::evict(&cache_dir, THUMB_CACHE_BUDGET) {
            eprintln!("vislo: thumbnail cache eviction failed: {e}");
        }
    });
    window::build(app, &current, &init_script)?;
    Ok(())
}

/// Starts the native first paint before anything slow (WebView2) is touched. Settings are read
/// straight from the config folder because Tauri's path resolver does not exist yet.
fn early_splash(launch: &Launch) -> bool {
    let Some(dir) = std::env::var_os("APPDATA") else {
        return false;
    };
    let settings = settings::load(
        &Path::new(&dir)
            .join(splash::IDENTIFIER)
            .join("settings.json"),
    );
    splash::eligible(&settings, launch.path.as_deref(), launch.background)
        .is_some_and(splash::start)
}

pub fn run() {
    if let Some(code) = cli::run() {
        std::process::exit(code);
    }
    let cwd = std::env::current_dir().unwrap_or_default();
    let mut launch = Launch {
        path: album::path_from_args(cli::args())
            .map(|p| album::absolutize(&p, &cwd).to_string_lossy().into_owned()),
        background: cli::args().any(|a| a == "--background"),
        splash: false,
    };
    launch.splash = early_splash(&launch);
    tauri::Builder::default()
        // Must be first: a second launch forwards its file to the running window.
        .plugin(tauri_plugin_single_instance::init(|app, argv, cwd| {
            let Some(w) = app.get_webview_window("main") else {
                return;
            };
            // A relative argument names a file in the second process's folder, not this one's.
            let path = album::path_from_args(argv).map(|p| album::resolve_arg(&p, Path::new(&cwd)));
            if w.is_visible().unwrap_or(false) {
                if let Some(path) = path {
                    let _ = app.emit("open-path", path);
                }
                let _ = w.unminimize();
                let _ = w.set_focus();
            } else if let Some(path) = path {
                // Parked: the page reveals the window once the new picture is decoded.
                let _ = app.emit("open-path", path);
            } else {
                let _ = app.emit("reveal", ()); // plain launch of a parked instance
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .manage(launch)
        .manage(window::Mode::default())
        .register_asynchronous_uri_scheme_protocol("vislo", |ctx, request, responder| {
            let svc = Arc::clone(ctx.app_handle().state::<Arc<Services>>().inner());
            let Some(route) = scheme::parse(
                request.uri().path(),
                request.uri().query().unwrap_or_default(),
            ) else {
                responder.respond(scheme::bad_request());
                return;
            };
            let worker = Arc::clone(&svc);
            let range = request.headers().get("range").and_then(|v| v.to_str().ok()).map(str::to_owned);
            let request_origin = request.headers().get("origin").and_then(|v| v.to_str().ok()).map(str::to_owned);
            svc.pool.spawn(move |shed| {
                let reply = if shed {
                    scheme::shed()
                } else {
                    // A decoder panic becomes a 500; a dropped responder would leave the request pending.
                    std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                        // Forward the request Origin so /o can echo it for canvas-based copy of AVIF/SVG.
                        scheme::serve(&worker, route, range.as_deref(), request_origin.as_deref())
                    }))
                    .unwrap_or_else(|_| scheme::failed())
                };
                responder.respond(reply);
            });
        })
        .on_window_event(|window, event| {
            let tauri::WindowEvent::CloseRequested { api, .. } = event else {
                return;
            };
            let app = window.app_handle();
            if app.state::<settings::Store>().get().keep_ready && tray::ensure(app).is_ok() {
                api.prevent_close();
                let _ = window.set_fullscreen(false);
                let _ = window.hide();
                let _ = window.emit("parked", ());
            }
        })
        .setup(setup)
        .invoke_handler(tauri::generate_handler![
            initial_path,
            open_path,
            list_changed,
            file_info,
            get_settings,
            set_settings,
            register_associations,
            pick_image,
            copy_image,
            reveal_in_folder,
            open_with,
            set_wallpaper,
            set_lock_screen,
            share_picture,
            check_update,
            install_update,
            cancel_update,
            open_releases,
            window::show_fitted,
            window::splash_release,
            window::set_fullscreen,
            window::toggle_maximized
        ])
        .run(tauri::generate_context!())
        .expect("error while running Vislo");
}
