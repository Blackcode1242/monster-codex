/** Small presentation helpers shared by the library, the sheets and the map popover. */

export type ElementName = "blood" | "death" | "knowledge" | "energy";

export function symbolFor(element?: string): string {
  return element === "blood" ? "✹" : element === "death" ? "◒" : element === "energy" ? "ϟ" : "◉";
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
