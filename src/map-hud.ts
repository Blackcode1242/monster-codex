import OBR, { buildLabel, buildShape } from "@owlbear-rodeo/sdk";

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
};
type Loose = Record<string, any>;
type Slot = "plate" | "track" | "fill" | "sheen" | "gemL" | "gemR" | "name" | "pill";
type Tone = "high" | "mid" | "low";
type Anchor = { dx: number; dy: number };
type ShapeKind = "RECTANGLE" | "CIRCLE" | "TRIANGLE" | "HEXAGON";

const EXTENSION_ID = "com.blackcode1242.monster-codex";
const INSTANCE_KEY = EXTENSION_ID + "/instance";
const ENCOUNTER_KEY = EXTENSION_ID + "/encounters";
const HUD_KEY = EXTENSION_ID + "/map-hud";
const HUD_VERSION = 2;
const HEALTH_NAME = /^(pv|hp|vida|vitalidade|pontos?\s+de\s+vida|health)$/i;
const SLOTS: Slot[] = ["plate", "track", "fill", "sheen", "gemL", "gemR", "name", "pill"];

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
const anchors: Partial<Record<string, Promise<Anchor>>> = {};

function asObject(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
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

/** Owlbear anchors some shapes at their top-left corner and others at their centre. Probe once instead of guessing. */
function anchorFor(kind: ShapeKind | "LABEL"): Promise<Anchor> {
  const cached = anchors[kind];
  if (cached) return cached;
  const fallback: Anchor = kind === "RECTANGLE" || kind === "LABEL" ? { dx: 0.5, dy: 0.5 } : { dx: 0, dy: 0 };
  const probe = (async (): Promise<Anchor> => {
    try {
      const item = kind === "LABEL"
        ? buildLabel().plainText(" ").width(100).height(100).position({ x: 0, y: 0 }).layer("ATTACHMENT").disableHit(true).visible(false).build()
        : buildShape().shapeType(kind).width(100).height(100).position({ x: 0, y: 0 }).layer("ATTACHMENT").disableHit(true).visible(false).build();
      await OBR.scene.items.addItems([item]);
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
  const barW = Math.max(64, Math.min(340, bounds.width * 0.9));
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
/** Optional styling that older SDK builds may not know. Only touches properties that already exist. */
function styleText(item: Loose, font: string, color: string, outline: string, strokeWidth: number, size: number, bold: boolean): void {
  const targets: Loose[] = [];
  if (item.text && typeof item.text === "object" && item.text.style && typeof item.text.style === "object") targets.push(item.text.style);
  if (item.style && typeof item.style === "object") targets.push(item.style);
  for (const style of targets) {
    if ("fontFamily" in style) style.fontFamily = font;
    if ("fontSize" in style) style.fontSize = size;
    if ("fontWeight" in style) style.fontWeight = bold ? 700 : 500;
    if ("textAlign" in style) style.textAlign = "CENTER";
    if ("textAlignVertical" in style) style.textAlignVertical = "MIDDLE";
    if ("strokeColor" in style) style.strokeColor = outline;
    if ("strokeWidth" in style) style.strokeWidth = strokeWidth;
    if ("strokeOpacity" in style) style.strokeOpacity = 1;
  }
  if (item.style && typeof item.style === "object" && "fillColor" in item.style) item.style.fillColor = color;
}
function detach(item: Loose): void {
  if (typeof item.disableAttachmentBehavior === "function") item.disableAttachmentBehavior(["ROTATION", "COPY"]);
}

async function createHudItems(token: SceneItemLike, value: HudValue, g: Geometry): Promise<void> {
  const palette = PALETTE[value.element];
  const percent = value.maximum > 0 ? Math.max(0, Math.min(1, value.current / value.maximum)) : 0;
  const tone = toneOf(percent);
  const [rect, label, gemShape] = await Promise.all([anchorFor("RECTANGLE"), anchorFor("LABEL"), anchorFor(palette.gemShape)]);
  const meta = (slot: Slot) => ({ [HUD_KEY]: { tokenId: token.id, slot, v: HUD_VERSION, sig: slot === "plate" ? layoutSignature(g, value.element, value.creature.name) : undefined, tone: slot === "fill" ? tone : undefined } });
  const common = <T extends { attachedTo(id: string): T; layer(layer: "ATTACHMENT"): T; disableHit(hit: boolean): T; metadata(data: Record<string, unknown>): T }>(builder: T, slot: Slot): T =>
    builder.attachedTo(token.id).layer("ATTACHMENT").disableHit(true).metadata(meta(slot));

  const plateW = g.barW + g.gem * 1.1, plateH = g.barH + 8;
  const fillW = Math.max(0.1, g.barW * percent);
  const leftEdge = g.barCenter.x - g.barW / 2;
  const sheenH = g.barH * 0.4;
  const gemOffset = g.barW / 2 + g.gem * 0.42;

  const items: Loose[] = [];
  items.push(loosen(common(buildShape().shapeType("RECTANGLE").width(plateW).height(plateH)
    .position(positionFor(rect, g.barCenter, plateW, plateH))
    .fillColor(palette.plate).fillOpacity(0.96).strokeColor(palette.edge).strokeOpacity(0.95).strokeWidth(1.5), "plate").build()));
  items.push(loosen(common(buildShape().shapeType("RECTANGLE").width(g.barW).height(g.barH)
    .position(positionFor(rect, g.barCenter, g.barW, g.barH))
    .fillColor(palette.track).fillOpacity(1).strokeColor("#000000").strokeOpacity(0.6).strokeWidth(1), "track").build()));
  items.push(loosen(common(buildShape().shapeType("RECTANGLE").width(fillW).height(g.barH)
    .position(positionFor(rect, { x: leftEdge + fillW / 2, y: g.barCenter.y }, fillW, g.barH))
    .fillColor(palette.fill[tone]).fillOpacity(1).strokeWidth(0).strokeOpacity(0), "fill").build()));
  items.push(loosen(common(buildShape().shapeType("RECTANGLE").width(fillW).height(sheenH)
    .position(positionFor(rect, { x: leftEdge + fillW / 2, y: g.barCenter.y - g.barH / 2 + sheenH / 2 }, fillW, sheenH))
    .fillColor("#ffffff").fillOpacity(0.18).strokeWidth(0).strokeOpacity(0), "sheen").build()));
  for (const side of [-1, 1]) {
    const gemW = palette.gemShape === "RECTANGLE" ? g.gem * 0.78 : g.gem, gemH = palette.gemShape === "TRIANGLE" ? g.gem * 0.9 : (palette.gemShape === "RECTANGLE" ? g.gem * 0.78 : g.gem);
    items.push(loosen(common(buildShape().shapeType(palette.gemShape).width(gemW).height(gemH)
      .position(positionFor(gemShape, { x: g.barCenter.x + side * gemOffset, y: g.barCenter.y }, gemW, gemH))
      .fillColor(palette.gem).fillOpacity(1).strokeColor(palette.plate).strokeOpacity(1).strokeWidth(2), side < 0 ? "gemL" : "gemR").build()));
  }
  const name = loosen(common(buildLabel().plainText(value.creature.name).width(g.barW).height(g.barH)
    .position(positionFor(label, g.barCenter, g.barW, g.barH)).fontSize(g.font).fontWeight(700)
    .fillColor(palette.text).fillOpacity(1).backgroundColor("#000000").backgroundOpacity(0).cornerRadius(0), "name").build());
  styleText(name, palette.font, palette.text, "#000000", 2.5, g.font, true);
  const pill = loosen(common(buildLabel().plainText(value.current + " / " + value.maximum).width(g.pillW).height(g.pillH)
    .position(positionFor(label, g.pillCenter, g.pillW, g.pillH)).fontSize(Math.max(8, g.font * 0.86)).fontWeight(700)
    .fillColor(palette.pill[tone]).fillOpacity(1).backgroundColor(palette.plate).backgroundOpacity(0.96).cornerRadius(g.pillH / 2), "pill").build());
  styleText(pill, palette.font, palette.pill[tone], palette.plate, 0, Math.max(8, g.font * 0.86), true);
  items.push(name, pill);
  for (const item of items) detach(item);
  await OBR.scene.items.addItems(items as never);
}

async function updateHudItems(token: SceneItemLike, bounds: Bounds, children: SceneItemLike[], value: HudValue): Promise<void> {
  const g = geometryFor(bounds);
  const palette = PALETTE[value.element];
  const bySlot = new Map<string, SceneItemLike>();
  children.forEach((item) => bySlot.set(slotOf(item), item));
  const complete = SLOTS.every((slot) => bySlot.has(slot)) && children.every((item) => hudMeta(item).v === HUD_VERSION);
  const plate = bySlot.get("plate");
  const rect = await anchorFor("RECTANGLE");
  const plateW = g.barW + g.gem * 1.1, plateH = g.barH + 8;
  const desired = positionFor(rect, g.barCenter, plateW, plateH);
  const stale = !complete || !plate
    || hudMeta(plate).sig !== layoutSignature(g, value.element, value.creature.name)
    || Math.abs(plate.position.x - desired.x) > 1.5 || Math.abs(plate.position.y - desired.y) > 1.5;
  if (stale) {
    if (children.length) await OBR.scene.items.deleteItems(children.map((item) => item.id));
    await createHudItems(token, value, g);
    return;
  }

  const percent = value.maximum > 0 ? Math.max(0, Math.min(1, value.current / value.maximum)) : 0;
  const tone = toneOf(percent);
  const fillW = Math.max(0.1, g.barW * percent);
  const leftEdge = g.barCenter.x - g.barW / 2;
  const sheenH = g.barH * 0.4;
  const nextPill = value.current + " / " + value.maximum;
  const fill = bySlot.get("fill")!, pill = bySlot.get("pill")!;
  const unchanged = Math.abs((fill.width || 0) - fillW) < 0.05 && hudMeta(fill).tone === tone && String(asObject(pill.text).plainText || "") === nextPill;
  if (unchanged) return;
  const fillPos = positionFor(rect, { x: leftEdge + fillW / 2, y: g.barCenter.y }, fillW, g.barH);
  const sheenPos = positionFor(rect, { x: leftEdge + fillW / 2, y: g.barCenter.y - g.barH / 2 + sheenH / 2 }, fillW, sheenH);
  const targets = [fill, bySlot.get("sheen")!, pill];
  await OBR.scene.items.updateItems(targets as never, (drafts) => {
    for (const draft of drafts) {
      const item = loosen(draft);
      const slot = slotOf(item as unknown as SceneItemLike);
      if (slot === "fill") {
        item.width = fillW; item.position = fillPos;
        if (item.style) item.style.fillColor = palette.fill[tone];
        item.metadata[HUD_KEY] = Object.assign({}, item.metadata[HUD_KEY], { tone });
      } else if (slot === "sheen") {
        item.width = fillW; item.position = sheenPos;
      } else if (slot === "pill") {
        if (item.text) item.text.plainText = nextPill;
        styleText(item, palette.font, palette.pill[tone], palette.plate, 0, Math.max(8, g.font * 0.86), true);
      }
    }
  });
}

async function syncOnce(): Promise<void> {
  if (!OBR.isReady || !(await OBR.scene.isReady())) return;
  const [items, metadata] = await Promise.all([OBR.scene.items.getItems(), OBR.scene.getMetadata()]);
  const sceneData = asObject(metadata[ENCOUNTER_KEY]) as SceneData;
  const all = items as unknown as SceneItemLike[];
  const tokens = all.filter((item) => item.layer === "CHARACTER");
  const tokenIds = new Set(tokens.map((token) => token.id));
  // Remove overlay pieces whose token is gone, or that were copied along with a duplicated token.
  const orphans = all.filter((item) => {
    const meta = hudMeta(item);
    return typeof meta.slot === "string" && (!tokenIds.has(String(meta.tokenId)) || item.attachedTo !== meta.tokenId);
  });
  if (orphans.length) await OBR.scene.items.deleteItems(orphans.map((item) => item.id));
  const orphanIds = new Set(orphans.map((item) => item.id));
  for (const token of tokens) {
    const children = all.filter((item) => !orphanIds.has(item.id) && item.attachedTo === token.id && hudMeta(item).tokenId === token.id && typeof hudMeta(item).slot === "string");
    const value = resolveHud(token, sceneData);
    if (!value) {
      if (children.length) await OBR.scene.items.deleteItems(children.map((item) => item.id));
      continue;
    }
    const bounds = await OBR.scene.items.getItemBounds([token.id]);
    await updateHudItems(token, bounds, children, value);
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
    console.warn("Monster Codex: map health overlay could not be synchronized.", error);
  } finally {
    syncing = false;
  }
}

export function setupMapHealthHud(): void {
  if (subscribed || !OBR.isReady) return;
  subscribed = true;
  void syncMapHealthHud();
  OBR.scene.items.onChange(() => { void syncMapHealthHud(); });
  OBR.scene.onMetadataChange(() => { void syncMapHealthHud(); });
  OBR.scene.onReadyChange((ready) => { if (ready) void syncMapHealthHud(); });
}
