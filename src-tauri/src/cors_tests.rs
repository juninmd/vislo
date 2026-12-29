//! CORS headers on the `/o` route: the webview may read its own pictures into a canvas for AVIF/SVG copy.

use crate::original::{respond, MAX_BYTES};
use crate::paths::Allowed;
use crate::pool::Pool;
use crate::scheme::{allowed_origin, serve, Route, Services};
use std::path::PathBuf;
use tauri::http::StatusCode;

fn sample(tag: &str, bytes: &[u8]) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("vislo-cors-{tag}-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let file = dir.join("a.png");
    std::fs::write(&file, bytes).unwrap();
    file
}

fn services(allowed_dir: &std::path::Path) -> Services {
    let svc = Services {
        allowed: Allowed::default(),
        pool: Pool::new(1, 4),
        cache_dir: std::env::temp_dir(),
    };
    svc.allowed.allow_dir(&dunce::canonicalize(allowed_dir).unwrap());
    svc
}

#[test]
fn original_200_and_206_echo_allowlisted_origins() {
    let file = sample("acao", &[3u8; 100]);
    for origin in ["http://tauri.localhost", "tauri://localhost", "http://localhost:1420"] {
        let ok = respond(&file, None, MAX_BYTES, Some(origin));
        assert_eq!(ok.status(), StatusCode::OK);
        assert_eq!(ok.headers()["Access-Control-Allow-Origin"], origin);
        assert!(ok.headers().get("Access-Control-Allow-Credentials").is_none());
        let part = respond(&file, Some("bytes=0-9"), MAX_BYTES, Some(origin));
        assert_eq!(part.status(), StatusCode::PARTIAL_CONTENT);
        assert_eq!(part.headers()["Access-Control-Allow-Origin"], origin);
    }
    for origin in [None, Some("http://evil.example"), Some("*")] {
        assert!(respond(&file, None, MAX_BYTES, origin)
            .headers()
            .get("Access-Control-Allow-Origin")
            .is_none());
    }
    let _ = std::fs::remove_dir_all(file.parent().unwrap());
}

#[test]
fn original_errors_carry_allowed_origin() {
    let file = sample("acao-err", &[5u8; 100]);
    let origin = Some("http://tauri.localhost");
    let r = respond(&file, None, 10, origin);
    assert_eq!(r.status(), StatusCode::PAYLOAD_TOO_LARGE);
    assert_eq!(r.headers()["Access-Control-Allow-Origin"], "http://tauri.localhost");
    let r = respond(&file, Some("bytes=200-300"), MAX_BYTES, origin);
    assert_eq!(r.status(), StatusCode::RANGE_NOT_SATISFIABLE);
    assert_eq!(r.headers()["Access-Control-Allow-Origin"], "http://tauri.localhost");
    let gone = file.with_file_name("gone.png");
    let r = respond(&gone, None, MAX_BYTES, origin);
    assert_eq!(r.status(), StatusCode::NOT_FOUND);
    assert_eq!(r.headers()["Access-Control-Allow-Origin"], "http://tauri.localhost");
    let r = respond(&file, None, 10, Some("http://evil.example"));
    assert!(r.headers().get("Access-Control-Allow-Origin").is_none());
    let _ = std::fs::remove_dir_all(file.parent().unwrap());
}

#[test]
fn svgz_original_carries_allowed_origin() {
    use flate2::{write::GzEncoder, Compression};
    use std::io::Write;
    let dir = std::env::temp_dir().join(format!("vislo-svgz-acao-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let file = dir.join("a.svgz");
    let svg = b"<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 5 5\"></svg>";
    let mut gz = GzEncoder::new(Vec::new(), Compression::default());
    gz.write_all(svg).unwrap();
    std::fs::write(&file, gz.finish().unwrap()).unwrap();
    let r = respond(&file, None, MAX_BYTES, Some("http://localhost:1420"));
    assert_eq!(r.status(), StatusCode::OK);
    assert_eq!(r.headers()["Access-Control-Allow-Origin"], "http://localhost:1420");
    assert!(respond(&file, None, MAX_BYTES, None)
        .headers()
        .get("Access-Control-Allow-Origin")
        .is_none());
    let _ = std::fs::remove_dir_all(dir);
}

#[test]
fn other_routes_never_carry_acao() {
    let file = sample("no-acao", b"not an image");
    let svc = services(file.parent().unwrap());
    let path = file.to_string_lossy().into_owned();
    let origin = Some("http://tauri.localhost");
    for route in [
        Route::Thumb { path: path.clone(), size: 256 },
        Route::Convert { path: path.clone() },
    ] {
        let r = serve(&svc, route, None, origin);
        assert!(r.headers().get("Access-Control-Allow-Origin").is_none());
    }
    let _ = std::fs::remove_dir_all(file.parent().unwrap());
}

#[test]
fn origin_allowlist_only_echoes_known_origins() {
    assert_eq!(allowed_origin(Some("http://tauri.localhost")), Some("http://tauri.localhost"));
    assert_eq!(allowed_origin(Some("tauri://localhost")), Some("tauri://localhost"));
    assert_eq!(allowed_origin(Some("http://localhost:1420")), Some("http://localhost:1420"));
    assert_eq!(allowed_origin(Some("http://evil.example")), None);
    assert_eq!(allowed_origin(Some("*")), None);
    assert_eq!(allowed_origin(None), None);
}

#[test]
fn forbidden_original_carries_allowed_origin_only() {
    let svc = Services {
        allowed: Allowed::default(),
        pool: Pool::new(1, 4),
        cache_dir: std::env::temp_dir(),
    };
    let route = || Route::Original {
        path: "Z:\\nowhere\\x.png".into(),
    };
    let ok = serve(&svc, route(), None, Some("http://localhost:1420"));
    assert_eq!(ok.status(), StatusCode::FORBIDDEN);
    assert_eq!(ok.headers()["Access-Control-Allow-Origin"], "http://localhost:1420");
    let missing = serve(&svc, route(), None, None);
    assert!(missing.headers().get("Access-Control-Allow-Origin").is_none());
    let denied = serve(&svc, route(), None, Some("http://evil.example"));
    assert!(denied.headers().get("Access-Control-Allow-Origin").is_none());
}

#[test]
fn unopened_folders_are_forbidden_without_acao_on_convert() {
    let svc = Services {
        allowed: Allowed::default(),
        pool: Pool::new(1, 4),
        cache_dir: std::env::temp_dir(),
    };
    let r = serve(
        &svc,
        Route::Convert { path: "Z:\\nowhere\\x.tif".into() },
        None,
        Some("http://tauri.localhost"),
    );
    assert_eq!(r.status(), StatusCode::FORBIDDEN);
    assert!(r.headers().get("Access-Control-Allow-Origin").is_none());
}
