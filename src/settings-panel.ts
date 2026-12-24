import { registerAssociations, type Settings, setSettings } from "./api";
import { AUTO, LOCALES, t } from "./i18n";
import { secondsToMs } from "./seconds-input";

const CHECKS: [string, keyof Settings][] = [
  ["#s-max", "open_maximized"],
  ["#s-fs", "fullscreen_on_start"],
  ["#s-autohide", "autohide_controls"],
  ["#s-sharp", "sharp_downscale"],
  ["#s-preview", "embedded_preview"],
  ["#s-3d", "filmstrip_3d"],
  ["#s-hover", "hover_preview"],
  ["#s-shuffle", "slideshow_shuffle"],
  ["#s-keep", "keep_ready"],
  ["#s-login", "start_with_windows"],
  ["#s-updates", "check_updates"],
];

const GROUPS_KEY = "vislo.groups";

/** Format groups ticked for default-app registration; remembered per viewer, all ticked by default. */
function bindGroups(panel: HTMLElement): () => string[] {
  const boxes = [...panel.querySelectorAll<HTMLInputElement>("input[data-group]")];
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(GROUPS_KEY) ?? "null");
    if (Array.isArray(saved)) for (const b of boxes) b.checked = saved.includes(b.dataset.group);
  } catch {
    /* storage unavailable: keep the defaults */
  }
  const chosen = () => boxes.filter((b) => b.checked).map((b) => b.dataset.group!);
  for (const b of boxes) {
    b.addEventListener("change", (e) => {
      e.stopPropagation(); // these are not settings.json fields
      try {
        localStorage.setItem(GROUPS_KEY, JSON.stringify(chosen()));
      } catch {
        /* remembering is a convenience only */
      }
    });
  }
  return chosen;
}

/** Binds the settings panel: every change is validated and saved by the backend, then applied. */
export function bindSettingsPanel(
  panel: HTMLElement,
  initial: Settings,
  apply: (s: Settings) => void,
  notify: (text: string, ok?: boolean) => void,
  latest?: () => Settings,
): void {
  let current = initial;
  const el = <T extends HTMLElement>(sel: string) => panel.querySelector<T>(sel)!;

  const lang = el<HTMLSelectElement>("#s-lang");
  for (const l of LOCALES) lang.append(new Option(l.name, l.code)); // endonyms: never translated, so always findable
  lang.value = AUTO;

  const render = () => {
    el<HTMLSelectElement>("#s-wheel").value = current.wheel;
    el<HTMLSelectElement>("#s-bg").value = current.background;
    el<HTMLSelectElement>("#s-lang").value = current.language;
    el<HTMLInputElement>("#s-display").value = String(current.slideshow_display_ms / 1000);
    el<HTMLInputElement>("#s-fade").value = String(current.slideshow_fade_ms / 1000);
    for (const [sel, key] of CHECKS) el<HTMLInputElement>(sel).checked = current[key] as boolean;
    el<HTMLInputElement>("#s-login").disabled = !current.keep_ready; // the backend drops it without the tray mode
  };

  const collect = (): Settings => {
    const next: Settings = { ...(latest?.() ?? current) }; // the gallery saves its own fields: start from the newest copy
    next.wheel = el<HTMLSelectElement>("#s-wheel").value as Settings["wheel"];
    next.background = el<HTMLSelectElement>("#s-bg").value as Settings["background"];
    next.language = el<HTMLSelectElement>("#s-lang").value;
    next.slideshow_display_ms = secondsToMs(
      el<HTMLInputElement>("#s-display").value,
      current.slideshow_display_ms,
      0.5,
      60,
    );
    next.slideshow_fade_ms = secondsToMs(el<HTMLInputElement>("#s-fade").value, current.slideshow_fade_ms, 0, 5);
    for (const [sel, key] of CHECKS) (next[key] as boolean) = el<HTMLInputElement>(sel).checked;
    return next;
  };

  panel.addEventListener("change", async () => {
    try {
      current = await setSettings(collect());
      render(); // shows the backend's clamped values
      apply(current);
    } catch (err) {
      render(); // nothing was saved: the controls must not claim otherwise
      notify(String(err));
    }
  });

  const chosenGroups = bindGroups(panel);
  panel.querySelector("#btn-assoc-panel")?.addEventListener("click", async () => {
    const groups = chosenGroups();
    if (groups.length === 0) return notify(t("msg.tickFormat"));
    try {
      await registerAssociations(groups);
      notify(t("msg.registered"), true);
    } catch (err) {
      notify(String(err));
    }
  });
  render();
}
