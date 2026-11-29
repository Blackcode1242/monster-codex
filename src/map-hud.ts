import OBR, { buildShape, buildText } from "@owlbear-rodeo/sdk";

export type HudSettings = { visibility: "gm-only" | "status"; followMovement: boolean; followVisibility: boolean; deleteWithToken: boolean };
type HudMode = "full" | "status";
type AttachmentBehavior = "VISIBLE" | "SCALE" | "ROTATION" | "POSITION" | "DELETE" | "LOCKED" | "COPY";

type Element = "blood" | "death" | "knowledge" | "energy";
type Resource = { id: string; name: string; kind: string; current: number; maximum: number; value: string; enabled: boolean; isHealth?: boolean };
type Creature = { id: string; name: string; resources: Resource[]; element?: string; sheetPreset?: string };
type ResourceState = { current: number; maximum: number; value?: string; enabled?: boolean };
type SceneEncounter = { id: string; entries: Array<{ template: Creature; instances: Array<{ id: string; tokenId?: string; resourceState?: Record<string, ResourceState> }> }> };
type SceneData = { encounters?: SceneEncounter[] };
type HudValue = { creature: Creature; resource: Resource; current: number; maximum: number; element: Element };
type Point = { x: number; y: number };
type Bounds = { min: Point; max: Point; width: number; height?: number };
type SceneItemLike = {
  id: string;
  layer: string;
  attachedTo?: string;
  metadata: Record<string, unknown>;
  position: Point;
  width?: number;
  height?: number;
  text?: { plainText?: string };
  visible?: boolean;
};
type Loose = Record<string, any>;
type Slot = "plate" | "track" | "fill" | "sheen" | "gemL" | "gemR" | "name" | "pillBg" | "pill";
type Tone = "high" | "mid" | "low";
type Anchor = { dx: number; dy: number };
type ShapeKind = "RECTANGLE" | "CIRCLE" | "TRIANGLE" | "HEXAGON";

const EXTENSION_ID = "com.blackcode1242.monster-codex";
const INSTANCE_KEY = EXTENSION_ID + "/instance";
const ENCOUNTER_KEY = EXTENSION_ID + "/encounters";
const HUD_KEY = EXTENSION_ID + "/map-hud";
const LOCAL_HUD_KEY = EXTENSION_ID + "/local-map-hud";
const SETTINGS_KEY = EXTENSION_ID + "/hud-settings";
const HUD_VERSION = 5;
const DEFAULT_SETTINGS: HudSettings = { visibility: "gm-only", followMovement: true, followVisibility: true, deleteWithToken: true };
const HEALTH_NAME = /^(pv|hp|vida|vitalidade|pontos?\s+de\s+vida|health)$/i;
const SLOTS: Slot[] = ["plate", "track", "fill", "sheen", "gemL", "gemR", "name", "pillBg", "pill"];

/** Each element has its own plate, gem, fill colours (healthy → wounded → critical) and typeface. */
const PALETTE: Record<Element, { plate: string; edge: string; track: string; fill: Record<Tone, string>; gem: string; gemShape: ShapeKind; text: string; pill: Record<Tone, string>; font: string; accent: string }> = {
  blood:     { plate:"#2b0b10", edge:"#e0646b", track:"#13070a", fill:{ high:"#d0343e", mid:"#b02a34", low:"#82141d" }, gem:"#f0777c", gemShape:"CIRCLE",    text:"#fff0ec", pill:{ high:"#ffd9d4", mid:"#ffc6b0", low:"#ff9892" }, font:"Lora",       accent:"#ff9c9c" },
  death:     { plate:"#1a1620", edge:"#b9a9cd", track:"#0d0b10", fill:{ high:"#a898bd", mid:"#8a7a9f", low:"#605272" }, gem:"#d8cbe8", gemShape:"TRIANGLE",  text:"#f1ecf7", pill:{ high:"#e6dff0", mid:"#e0cfae", low:"#d9a1a1" }, font:"Lora",       accent:"#cdbfe0" },
  knowledge: { plate:"#2b2212", edge:"#e6c374", track:"#120e07", fill:{ high:"#e3b956", mid:"#c79c40", low:"#926f2a" }, gem:"#f6dc9c", gemShape:"RECTANGLE", text:"#fff4d6", pill:{ high:"#fbe7b0", mid:"#f6d08e", low:"#f2a98c" }, font:"Lora",       accent:"#f6dc9c" },
  energy:    { plate:"#190f2f", edge:"#b996ff", track:"#0b0716", fill:{ high:"#b58dff", mid:"#8f6be3", low:"#6a49bb" }, gem:"#62d6ff", gemShape:"HEXAGON",   text:"#f1e9ff", pill:{ high:"#dcd0ff", mid:"#c6d2ff", low:"#ffb0d6" }, font:"Roboto Mono", accent:"#62d6ff" }
};

let syncing = false;
let syncAgain = false;
let subscribed = false;
let syncTimer: number | undefined;
const anchors: Partial<Record<string, Promise<Anchor>>> = {};

function asObject(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
}

function normalizeSettings(raw: unknown): HudSettings {
  const value = asObject(raw);
  return {
    visibility: value.visibility === "status" ? "status" : "gm-only",
    followMovement: typeof value.followMovement === "boolean" ? value.followMovement : DEFAULT_SETTINGS.followMovement,
    followVisibility: typeof value.followVisibility === "boolean" ? value.followVisibility : DEFAULT_SETTINGS.followVisibility,
    deleteWithToken: typeof value.deleteWithToken === "boolean" ? value.deleteWithToken : DEFAULT_SETTINGS.deleteWithToken
  };
}
export async function getMapHealthHudSettings(): Promise<HudSettings> {
  if (!OBR.isReady) return { ...DEFAULT_SETTINGS };
  try {
    const metadata = await OBR.room.getMetadata();
    return normalizeSettings(metadata[SETTINGS_KEY]);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}
export async function saveMapHealthHudSettings(settings: HudSettings): Promise<void> {
  if (!OBR.isReady) throw new Error("Owlbear is not ready");
  if (await OBR.player.getRole() !== "GM") throw new Error("Only the GM can change HUD settings");
  await OBR.room.setMetadata({ [SETTINGS_KEY]: normalizeSettings(settings) });
}
function localMeta(item: SceneItemLike): Record<string, unknown> { return asObject(item.metadata[LOCAL_HUD_KEY]); }
function localSlotOf(item: SceneItemLike): string { return String(localMeta(item).slot || ""); }
function stateLabel(value: HudValue, lang: "pt" | "es" | "en"): string {
  const percentage = value.maximum > 0 ? value.current / value.maximum : value.current > 0 ? 1 : 0;
  const state = value.current <= 0 || percentage <= 0.25 ? "critical" : percentage <= 0.55 ? "wounded" : "healthy";
  const labels = {
    pt: { healthy: "ILESO", wounded: "FERIDO", critical: "CRÍTICO" },
    es: { healthy: "ILESO", wounded: "HERIDO", critical: "CRÍTICO" },
    en: { healthy: "UNHARMED", wounded: "WOUNDED", critical: "CRITICAL" }
  };
  return labels[lang][state];
}
function currentLanguage(): "pt" | "es" | "en" {
  try {
    const stored = localStorage.getItem("monster-codex:language:v1");
    return stored === "es" || stored === "en" ? stored : "pt";
  } catch {
    return "pt";
  }
}

function numeric(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : fallback;
}
function elementOf(creature: Creature): Element {
  const value = creature.element;
  if (value === "blood" || value === "death" || value === "knowledge" || value === "energy") return value;
  if (creature.sheetPreset === "field") return "blood";
  if (creature.sheetPreset === "minimal") return "death";
  return "knowledge";
}
function findHealth(creature: Creature, states: Record<string, ResourceState> = {}): HudValue | null {
  const resources = Array.isArray(creature.resources) ? creature.resources : [];
  const resource = resources.find((item) => item.isHealth && item.kind === "bar")
    || resources.find((item) => item.kind === "bar" && HEALTH_NAME.test(item.name.trim()))
    || resources.find((item) => item.kind === "bar");
  if (!resource) return null;
  const state = states[resource.id] || { current: numeric(resource.current), maximum: numeric(resource.maximum) };
  const maximum = numeric(state.maximum, numeric(resource.maximum));
  return { creature, resource, current: Math.min(numeric(state.current, numeric(resource.current)), maximum), maximum, element: elementOf(creature) };
}
function resolveHud(token: SceneItemLike, sceneData: SceneData): HudValue | null {
  const linked = asObject(token.metadata[INSTANCE_KEY]);
  if (typeof linked.encounterId === "string" && typeof linked.instanceId === "string") {
    const encounter = (sceneData.encounters || []).find((item) => item.id === linked.encounterId);
    for (const entry of encounter?.entries || []) {
      const instance = entry.instances.find((item) => item.id === linked.instanceId);
      if (instance) return findHealth(entry.template, instance.resourceState || {});
    }
    return null;
  }
  const templateData = linked.template;
  if (!templateData || typeof templateData !== "object") return null;
  return findHealth(templateData as Creature, asObject(linked.resourceState) as Record<string, ResourceState>);
}

function hudMeta(item: SceneItemLike): Record<string, unknown> { return asObject(item.metadata[HUD_KEY]); }
function slotOf(item: SceneItemLike): string { return String(hudMeta(item).slot || ""); }
function toneOf(percent: number): Tone { return percent <= 0.25 ? "low" : percent <= 0.55 ? "mid" : "high"; }

/** Owlbear anchors some items at their top-left corner and others at their centre. Probe once instead of guessing. */
function anchorFor(kind: ShapeKind | "TEXT"): Promise<Anchor> {
  const cached = anchors[kind];
  if (cached) return cached;
  const fallback: Anchor = kind === "RECTANGLE" || kind === "TEXT" ? { dx: 0.5, dy: 0.5 } : { dx: 0, dy: 0 };
  const probe = (async (): Promise<Anchor> => {
    try {
      const item = kind === "TEXT"
        ? makeText(" ", 100, 100, { x: 0, y: 0 }, { dx: 0, dy: 0 }, { size: 12, color: "#ffffff", bold: false, font: "Roboto" }, "probe", "", false)
        : loosen(buildShape().shapeType(kind).width(100).height(100).position({ x: 0, y: 0 }).layer("ATTACHMENT").disableHit(true).visible(false).build());
      await OBR.scene.items.addItems([item] as never);
      try {
        const box = await OBR.scene.items.getItemBounds([item.id]);
        const dx = (box.min.x + box.max.x) / 2 / 100;
        const dy = (box.min.y + box.max.y) / 2 / 100;
        if (Number.isFinite(dx) && Number.isFinite(dy)) return { dx: Math.round(dx * 20) / 20, dy: Math.round(dy * 20) / 20 };
        return fallback;
      } finally { await OBR.scene.items.deleteItems([item.id]); }
    } catch { return fallback; }
  })();
  anchors[kind] = probe;
  return probe;
}
function positionFor(anchor: Anchor, center: Point, width: number, height: number): Point {
  return { x: center.x - anchor.dx * width, y: center.y - anchor.dy * height };
}

type Geometry = { barW: number; barH: number; center: Point; barCenter: Point; pillCenter: Point; pillW: number; pillH: number; gem: number; font: number };
function geometryFor(bounds: Bounds): Geometry {
  const barW = Math.max(64, Math.min(340, bounds.width * 0.76));
  const barH = Math.max(14, Math.min(30, barW * 0.125));
  const centerX = bounds.min.x + bounds.width / 2;
  const barCenterY = bounds.max.y + 10 + barH / 2 + 4;
  return {
    barW, barH, center: { x: centerX, y: bounds.max.y },
    barCenter: { x: centerX, y: barCenterY },
    pillW: Math.max(54, Math.min(120, barW * 0.46)), pillH: Math.max(12, barH * 0.82),
    pillCenter: { x: centerX, y: barCenterY + barH / 2 + 4 + Math.max(12, barH * 0.82) / 2 },
    gem: barH * 1.18, font: Math.max(8, Math.min(18, barH * 0.56))
  };
}
function layoutSignature(g: Geometry, element: Element, name: string): string {
  return [HUD_VERSION, element, name, Math.round(g.barW), Math.round(g.barH)].join("|");
}

function loosen<T>(item: T): Loose { return item as unknown as Loose; }
type TextLook = { size: number; color: string; bold: boolean; font: string; outline?: string; strokeWidth?: number };
/** Text items live in map space, so they scale with the zoom exactly like the bar does (labels would not). */
function makeText(content: string, w: number, h: number, center: Point, anchor: Anchor, look: TextLook, slot: string, tokenId: string, attach = true): Loose {
  const b = buildText() as Loose;
  const call = (name: string, ...args: unknown[]) => { if (typeof b[name] === "function") b[name](...args); };
  call("textType", "PLAIN"); call("plainText", content); call("width", w); call("height", h);
  call("position", positionFor(anchor, center, w, h)); call("layer", "ATTACHMENT"); call("disableHit", true);
  if (attach) {
    call("attachedTo", tokenId);
    call("metadata", { [LOCAL_HUD_KEY]: { tokenId, slot, v: HUD_VERSION } });
  } else call("visible", false);
  const item = b.build() as Loose;
  if (item.text && typeof item.text === "object") {
    if ("width" in item.text) item.text.width = w;
    if ("height" in item.text) item.text.height = h;
    const style = item.text.style;
    if (style && typeof style === "object") {
      if ("fontFamily" in style) style.fontFamily = look.font;
      if ("fontSize" in style) style.fontSize = look.size;
      if ("fontWeight" in style) style.fontWeight = look.bold ? 700 : 500;
      if ("textAlign" in style) style.textAlign = "CENTER";
      if ("textAlignVertical" in style) style.textAlignVertical = "MIDDLE";
      if ("padding" in style) style.padding = 0;
      if ("lineHeight" in style) style.lineHeight = 1;
      if ("fillColor" in style) style.fillColor = look.color;
      if ("fillOpacity" in style) style.fillOpacity = 1;
      if ("strokeColor" in style && look.outline) style.strokeColor = look.outline;
      if ("strokeWidth" in style && look.outline) style.strokeWidth = look.strokeWidth ?? 2;
      if ("strokeOpacity" in style && look.outline) style.strokeOpacity = 1;
    }
  }
  return item;
}

function disabledAttachmentBehaviors(settings: HudSettings): AttachmentBehavior[] {
  const disabled: AttachmentBehavior[] = ["SCALE", "ROTATION", "COPY"];
  if (!settings.followMovement) disabled.push("POSITION");
  if (!settings.followVisibility) disabled.push("VISIBLE");
  if (!settings.deleteWithToken) disabled.push("DELETE");
  return disabled;
}
function configureLocalItems(items: Loose[], token: SceneItemLike, settings: HudSettings): void {
  const disabled = disabledAttachmentBehaviors(settings);
  for (const item of items) {
    // Owlbear stores attachment behavior on the built Item, not on its builder.
    item.disableAttachmentBehavior = disabled;
    item.visible = settings.followVisibility ? token.visible !== false : true;
  }
}

async function createHudItems(token: SceneItemLike, value: HudValue, g: Geometry, mode: HudMode, settings: HudSettings): Promise<void> {
  const palette = PALETTE[value.element];
  const percent = value.maximum > 0 ? Math.max(0, Math.min(1, value.current / value.maximum)) : 0;
  const tone = toneOf(percent);
  const [rect, text, gemShape] = await Promise.all([anchorFor("RECTANGLE"), anchorFor("TEXT"), anchorFor(palette.gemShape)]);
  const meta = (slot: Slot) => ({ [LOCAL_HUD_KEY]: { tokenId: token.id, slot, v: HUD_VERSION, sig: slot === "plate" ? stateSignature(g, value, mode, settings) : undefined } });
  const common = <T extends { attachedTo(id: string): T; layer(layer: "ATTACHMENT"): T; disableHit(hit: boolean): T; metadata(data: Record<string, unknown>): T }>(builder: T, slot: Slot): T =>
    builder.attachedTo(token.id).layer("ATTACHMENT").disableHit(true).metadata(meta(slot));

  const plateW = g.barW + g.gem * 1.95, plateH = g.barH + 8;
  const fillW = Math.max(0.1, g.barW * percent);
  const leftEdge = g.barCenter.x - g.barW / 2;
  const sheenH = g.barH * 0.4;
  const gemOffset = g.barW / 2 + g.gem * 0.42;

  const items: Loose[] = [];
  items.push(loosen(common(buildShape().shapeType("RECTANGLE").width(plateW).height(plateH)
    .position(positionFor(rect, g.barCenter, plateW, plateH))
    .fillColor(palette.plate).fillOpacity(0.96).strokeColor(palette.edge).strokeOpacity(0.95).strokeWidth(1.5), "plate").build()));
  if (mode === "full") {
    items.push(loosen(common(buildShape().shapeType("RECTANGLE").width(g.barW).height(g.barH)
      .position(positionFor(rect, g.barCenter, g.barW, g.barH))
      .fillColor(palette.track).fillOpacity(1).strokeColor("#000000").strokeOpacity(0.6).strokeWidth(1), "track").build()));
    items.push(loosen(common(buildShape().shapeType("RECTANGLE").width(fillW).height(g.barH)
      .position(positionFor(rect, { x: leftEdge + fillW / 2, y: g.barCenter.y }, fillW, g.barH))
      .fillColor(palette.fill[tone]).fillOpacity(1).strokeWidth(0).strokeOpacity(0), "fill").build()));
    items.push(loosen(common(buildShape().shapeType("RECTANGLE").width(fillW).height(sheenH)
      .position(positionFor(rect, { x: leftEdge + fillW / 2, y: g.barCenter.y - g.barH / 2 + sheenH / 2 }, fillW, sheenH))
      .fillColor("#ffffff").fillOpacity(0.18).strokeWidth(0).strokeOpacity(0), "sheen").build()));
  }
  for (const side of [-1, 1]) {
    const gemW = palette.gemShape === "RECTANGLE" ? g.gem * 0.78 : g.gem, gemH = palette.gemShape === "TRIANGLE" ? g.gem * 0.9 : (palette.gemShape === "RECTANGLE" ? g.gem * 0.78 : g.gem);
    items.push(loosen(common(buildShape().shapeType(palette.gemShape).width(gemW).height(gemH)
      .position(positionFor(gemShape, { x: g.barCenter.x + side * gemOffset, y: g.barCenter.y }, gemW, gemH))
      .fillColor(palette.gem).fillOpacity(1).strokeColor(palette.plate).strokeOpacity(1).strokeWidth(2), side < 0 ? "gemL" : "gemR").build()));
  }
  items.push(loosen(common(buildShape().shapeType("RECTANGLE").width(g.pillW).height(g.pillH)
    .position(positionFor(rect, g.pillCenter, g.pillW, g.pillH))
    .fillColor(palette.plate).fillOpacity(0.96).strokeColor(palette.edge).strokeOpacity(0.7).strokeWidth(1), "pillBg").build()));
  // name: shrinks to fit the bar so long names never spill out
  const name = value.creature.name;
  const nameSize = Math.max(5, Math.min(g.font, (g.barW - g.gem * 0.6) / (Math.max(4, name.length) * 0.6)));
  const nameItem = makeText(name, g.barW, g.barH, g.barCenter, text, { size: nameSize, color: palette.text, bold: true, font: palette.font, outline: "#000000", strokeWidth: 2.5 }, "name", token.id);
  const pillSize = Math.max(6, Math.min(g.font * 0.9, g.pillH * 0.72));
  const pillText = mode === "full" ? value.current + " / " + value.maximum : stateLabel(value, currentLanguage());
  const pillItem = makeText(pillText, g.pillW, g.pillH, g.pillCenter, text, { size: mode === "full" ? pillSize : Math.min(pillSize, 10), color: palette.pill[tone], bold: true, font: palette.font }, "pill", token.id);
  items.push(nameItem, pillItem);
  configureLocalItems(items, token, settings);
  await OBR.scene.local.addItems(items as never);
}

function stateSignature(g: Geometry, value: HudValue, mode: HudMode, settings: HudSettings): string {
  const state = mode === "full" ? value.current + "|" + value.maximum : stateLabel(value, currentLanguage());
  return layoutSignature(g, value.element, value.creature.name) + "|" + mode + "|" + state + "|" +
    (settings.followMovement ? "1" : "0") + (settings.followVisibility ? "1" : "0") + (settings.deleteWithToken ? "1" : "0");
}

async function updateHudItems(token: SceneItemLike, bounds: Bounds, children: SceneItemLike[], value: HudValue, mode: HudMode, settings: HudSettings): Promise<void> {
  const g = geometryFor(bounds);
  const bySlot = new Map<string, SceneItemLike>();
  children.forEach((item) => bySlot.set(slotOf(item), item));
  const requiredSlots = mode === "full" ? SLOTS : ["plate", "gemL", "gemR", "pillBg", "name", "pill"];
  const complete = requiredSlots.every((slot) => bySlot.has(slot)) && children.every((item) => localMeta(item).v === HUD_VERSION);
  const plate = bySlot.get("plate");
  const rect = await anchorFor("RECTANGLE");
  const plateW = g.barW + g.gem * 1.95, plateH = g.barH + 8;
  const desired = positionFor(rect, g.barCenter, plateW, plateH);
  const stale = !complete || !plate || localMeta(plate).sig !== stateSignature(g, value, mode, settings);
  if (!stale) return;
  // Rebuilding is cheap and avoids half-updated bars: geometry never depends on old item state.
  if (children.length) await OBR.scene.local.deleteItems(children.map((item) => item.id));
  await createHudItems(token, value, g, mode, settings);
}

async function syncOnce(): Promise<void> {
  if (!OBR.isReady || !(await OBR.scene.isReady())) return;
  const [sceneItemsRaw, sceneMetadata, roomMetadata, localItemsRaw, role] = await Promise.all([
    OBR.scene.items.getItems(),
    OBR.scene.getMetadata(),
    OBR.room.getMetadata(),
    OBR.scene.local.getItems(),
    OBR.player.getRole()
  ]);
  const sceneItems = sceneItemsRaw as unknown as SceneItemLike[];
  const localItems = localItemsRaw as unknown as SceneItemLike[];
  const sceneData = asObject(sceneMetadata[ENCOUNTER_KEY]) as SceneData;
  const settings = normalizeSettings(roomMetadata[SETTINGS_KEY]);
  const isGM = role === "GM";
  const canShow = isGM || settings.visibility === "status";
  const mode: HudMode = isGM ? "full" : "status";

  // Remove the former shared 0.5.x/0.6.1 HUD once, on the GM client.
  if (isGM) {
    const legacyShared = sceneItems.filter((item) => typeof hudMeta(item).slot === "string");
    if (legacyShared.length) await OBR.scene.items.deleteItems(legacyShared.map((item) => item.id));
  }

  const tokens = sceneItems.filter((item) => item.layer === "CHARACTER");
  const tokenById = new Map(tokens.map((token) => [token.id, token]));
  const byToken = new Map<string, SceneItemLike[]>();
  for (const item of localItems) {
    const tokenId = localMeta(item).tokenId;
    if (typeof tokenId !== "string") continue;
    const group = byToken.get(tokenId) || [];
    group.push(item);
    byToken.set(tokenId, group);
  }

  const removeIds: string[] = [];
  for (const [tokenId, group] of byToken) {
    const token = tokenById.get(tokenId);
    if (!token) {
      if (settings.deleteWithToken) removeIds.push(...group.map((item) => item.id));
      continue;
    }
    if (!canShow || !resolveHud(token, sceneData)) removeIds.push(...group.map((item) => item.id));
  }
  if (removeIds.length) await OBR.scene.local.deleteItems(Array.from(new Set(removeIds)));

  if (!canShow) return;

  // Read again after cleanup so a newly-created HUD cannot collide with stale image HUD items.
  const remainingRaw = await OBR.scene.local.getItems();
  const remaining = remainingRaw as unknown as SceneItemLike[];
  const remainingByToken = new Map<string, SceneItemLike[]>();
  for (const item of remaining) {
    const tokenId = localMeta(item).tokenId;
    if (typeof tokenId !== "string") continue;
    const group = remainingByToken.get(tokenId) || [];
    group.push(item);
    remainingByToken.set(tokenId, group);
  }

  for (const token of tokens) {
    const value = resolveHud(token, sceneData);
    if (!value) continue;
    const children = remainingByToken.get(token.id) || [];
    const bounds = await OBR.scene.items.getItemBounds([token.id]);
    await updateHudItems(token, bounds, children, value, mode, settings);
  }
}

export async function syncMapHealthHud(): Promise<void> {
  if (syncing) { syncAgain = true; return; }
  syncing = true;
  try {
    do {
      syncAgain = false;
      await syncOnce();
    } while (syncAgain);
  } catch (error) {
    const details = error instanceof Error
      ? (error.name + ": " + error.message)
      : (() => { try { return JSON.stringify(error); } catch { return String(error); } })();
    console.error("Monster Codex: local layered HUD could not be synchronized.", error);
    void OBR.notification.show("Monster Codex HUD · " + details.slice(0, 600), "ERROR").catch(() => undefined);
  } finally {
    syncing = false;
  }
}
function scheduleSync(): void {
  if (syncTimer !== undefined) window.clearTimeout(syncTimer);
  syncTimer = window.setTimeout(() => {
    syncTimer = undefined;
    void syncMapHealthHud();
  }, 120);
}

export function setupMapHealthHud(): void {
  if (subscribed || !OBR.isReady) return;
  subscribed = true;
  void syncMapHealthHud();
  OBR.scene.items.onChange(scheduleSync);
  OBR.scene.local.onChange(scheduleSync);
  OBR.scene.onMetadataChange(scheduleSync);
  OBR.room.onMetadataChange(scheduleSync);
  OBR.scene.onReadyChange((ready) => { if (ready) scheduleSync(); });
}
