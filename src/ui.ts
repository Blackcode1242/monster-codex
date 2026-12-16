/** Small presentation helpers shared by the library, the sheets and the map popover. */

export type ElementName = "blood" | "death" | "knowledge" | "energy" | "custom";

export function symbolFor(element?: string): string {
  return element === "blood" ? "✹" : element === "death" ? "◒" : element === "energy" ? "ϟ" : element === "custom" ? "✧" : "◉";
}


export type SheetAppearanceSettings = {
  symbol?: string;
  accentColor?: string;
  font?: string;
  border?: string;
  background?: string;
};

/** CSS variables shared by custom creature sheets, encounter views and token quick controls. */
export function sheetAppearanceVariables(appearance: SheetAppearanceSettings | undefined, custom = false): string {
  const requestedColor = appearance?.accentColor || "";
  const color = /^#[0-9a-f]{6}$/i.test(requestedColor) ? requestedColor : "#dcb96b";
  const fonts: Record<string, string> = {
    cinzel:"Cinzel, Georgia, serif",
    serif:"Georgia, Palatino Linotype, serif",
    sans:"Inter, Arial, sans-serif",
    fantasy:"Papyrus, fantasy",
    mono:"ui-monospace, monospace"
  };
  const font = fonts[appearance?.font || "cinzel"] || fonts.cinzel;
  const base = "--sheet-accent:" + color + ";--sheet-font:" + font;
  if (!custom) return base;
  const parchment = appearance?.background === "parchment";
  return base +
    ";--element:" + color +
    ";--element-2:color-mix(in srgb, " + color + " 72%, #211a13)" +
    ";--element-3:color-mix(in srgb, " + color + " 24%, #100d0b)" +
    ";--element-dark:color-mix(in srgb, " + color + " 20%, #100d0b)" +
    ";--element-glow:color-mix(in srgb, " + color + " 38%, transparent)" +
    ";--element-paper:" + (parchment ? "#e8dcc2" : "color-mix(in srgb, " + color + " 12%, #17120f)") +
    ";--element-ink:" + (parchment ? "#2e271d" : "#fbf3e4") +
    ";--accent:" + color +
    ";--f-element:" + font +
    ";--element-size:1" +
    ";--element-tracking:.035em";
}

function escapeText(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[char] || char);
}

export function percentOf(current: number, maximum: number): number {
  return maximum > 0 ? Math.max(0, Math.min(100, current / maximum * 100)) : 0;
}

/** Elemental resource bar. The look (texture, glow, end caps) comes from the surrounding .element-* class. */
export function barMarkup(label: string, current: number, maximum: number, mini = false): string {
  const p = percentOf(current, maximum);
  const tone = p <= 25 ? "low" : p <= 55 ? "mid" : "high";
  return '<div class="mc-bar' + (mini ? " is-mini" : "") + ' tone-' + tone + '" style="--pct:' + p.toFixed(1) + '%">' +
    '<div class="mc-bar-track"><span class="mc-bar-fill"></span><span class="mc-bar-sheen"></span><span class="mc-bar-ticks"></span></div>' +
    '<div class="mc-bar-text"><b>' + escapeText(label) + '</b><i>' + current + '<small> / ' + maximum + '</small></i></div></div>';
}

/** Segmented clock resource for charges, countdowns and progress tracks. */
export function clockMarkup(label: string, current: number, maximum: number, mini = false): string {
  const total = Math.max(0, Math.min(12, Math.floor(maximum)));
  const filled = Math.max(0, Math.min(total, Math.floor(current)));
  const segments = Array.from({ length: total }, (_, index) => '<i class="' + (index < filled ? "is-filled" : "") + '"></i>').join("");
  return '<div class="mc-clock' + (mini ? " is-mini" : "") + '"><div class="mc-clock-head"><b>' + escapeText(label) + '</b><span>' + current + ' / ' + maximum + '</span></div><div class="mc-clock-track" style="--clock-segments:' + Math.max(1, total) + '">' + (segments || '<i></i>') + '</div></div>';
}
