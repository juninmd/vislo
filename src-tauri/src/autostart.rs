//! "Start ready when I sign in": a per-user Run entry that launches Vislo parked in the tray.

pub const VALUE: &str = "Vislo";

/// The Run-key command: quoted exe plus the flag that keeps the window hidden.
pub fn command(exe: &str) -> String {
    format!("\"{exe}\" --background")
}

#[cfg(windows)]
mod imp {
    use super::*;
    use winreg::{enums::HKEY_CURRENT_USER, RegKey};

    pub const RUN_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";

    pub fn apply_in(key: &str, exe: &str, enabled: bool) -> Result<(), String> {
        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        if enabled {
            let (run, _) = hkcu.create_subkey(key).map_err(|e| e.to_string())?;
            run.set_value(VALUE, &command(exe))
                .map_err(|e| e.to_string())
        } else if let Ok(run) = hkcu.open_subkey_with_flags(key, winreg::enums::KEY_SET_VALUE) {
            match run.delete_value(VALUE) {
                Err(e) if e.kind() != std::io::ErrorKind::NotFound => Err(e.to_string()),
                _ => Ok(()),
            }
        } else {
            Ok(())
        }
    }

    pub fn apply(enabled: bool) -> Result<(), String> {
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        apply_in(RUN_KEY, &exe.to_string_lossy(), enabled)
    }

    #[cfg(test)]
    pub fn read_in(key: &str) -> Option<String> {
        RegKey::predef(HKEY_CURRENT_USER)
            .open_subkey(key)
            .ok()?
            .get_value(VALUE)
            .ok()
    }
}

#[cfg(not(windows))]
mod imp {
    pub fn apply(_enabled: bool) -> Result<(), String> {
        Ok(())
    }
}

pub use imp::apply;

/// Writes the Run entry for `start`, then saves; if the save fails the entry goes back to
/// `was`, so a failed save never leaves the login entry out of step with the stored choice.
pub fn with_entry_for<T>(
    was: bool,
    start: bool,
    apply: impl Fn(bool) -> Result<(), String>,
    save: impl FnOnce() -> Result<T, String>,
) -> Result<T, String> {
    if start == was {
        return save();
    }
    apply(start)?;
    save().map_err(|e| match apply(was) {
        Ok(()) => e,
        Err(r) => format!("{e}; the login entry could not be reverted: {r}"),
    })
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;

    #[test]
    fn enabling_writes_and_disabling_removes_the_run_value() {
        let key = format!(r"Software\VisloTestRun-{}", std::process::id());
        imp::apply_in(&key, r"C:\x\vislo.exe", true).unwrap();
        assert_eq!(
            imp::read_in(&key).as_deref(),
            Some(r#""C:\x\vislo.exe" --background"#)
        );
        imp::apply_in(&key, r"C:\x\vislo.exe", false).unwrap();
        assert_eq!(imp::read_in(&key), None);
        imp::apply_in(&key, r"C:\x\vislo.exe", false).unwrap(); // idempotent
        let _ = winreg::RegKey::predef(winreg::enums::HKEY_CURRENT_USER).delete_subkey_all(&key);
    }
}

#[cfg(test)]
mod order_tests {
    use super::*;
    use std::cell::RefCell;

    fn fake_apply(
        log: &RefCell<Vec<bool>>,
        fail_on: Option<bool>,
    ) -> impl Fn(bool) -> Result<(), String> + '_ {
        move |on| {
            log.borrow_mut().push(on);
            if Some(on) == fail_on {
                Err("registry locked".into())
            } else {
                Ok(())
            }
        }
    }

    #[test]
    fn a_failed_save_reverts_the_entry_so_it_matches_the_stored_choice() {
        let log = RefCell::new(Vec::new());
        let r: Result<(), String> = with_entry_for(false, true, fake_apply(&log, None), || {
            Err("disk full".into())
        });
        assert_eq!(r.unwrap_err(), "disk full");
        assert_eq!(*log.borrow(), vec![true, false]);
    }

    #[test]
    fn a_successful_save_keeps_the_new_entry() {
        let log = RefCell::new(Vec::new());
        let r = with_entry_for(false, true, fake_apply(&log, None), || Ok(7));
        assert_eq!(r, Ok(7));
        assert_eq!(*log.borrow(), vec![true]);
    }

    #[test]
    fn an_unchanged_choice_touches_no_entry_and_still_saves() {
        let log = RefCell::new(Vec::new());
        let r = with_entry_for(true, true, fake_apply(&log, None), || Ok(()));
        assert_eq!(r, Ok(()));
        assert!(log.borrow().is_empty());
    }

    #[test]
    fn a_blocked_entry_stops_before_the_save() {
        let log = RefCell::new(Vec::new());
        let saved = RefCell::new(false);
        let r = with_entry_for(false, true, fake_apply(&log, Some(true)), || {
            *saved.borrow_mut() = true;
            Ok(())
        });
        assert!(r.is_err());
        assert!(
            !*saved.borrow(),
            "nothing is saved while the entry is blocked"
        );
    }

    #[test]
    fn a_failed_revert_is_reported_with_the_save_error() {
        let log = RefCell::new(Vec::new());
        let r: Result<(), String> =
            with_entry_for(false, true, fake_apply(&log, Some(false)), || {
                Err("disk full".into())
            });
        let e = r.unwrap_err();
        assert!(
            e.contains("disk full") && e.contains("registry locked"),
            "{e}"
        );
    }
}
