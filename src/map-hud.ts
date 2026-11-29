import OBR, { buildImage } from "@owlbear-rodeo/sdk";

type ElementTheme = "blood" | "death" | "knowledge" | "energy";
type VisibilityMode = "gm-only" | "status";
export type HudSettings = {
  visibility: VisibilityMode;
  followMovement: boolean;
  followVisibility: boolean;
  deleteWithToken: boolean;
};
type Resource = { id: string; name: string; kind: string; current: number; maximum: number; value: string; enabled: boolean; isHealth?: boolean };
type Creature = { id: string; name: string; resources: Resource[]; element?: string; sheetPreset?: string };
type ResourceState = { current: number; maximum: number; value?: string; enabled?: boolean };
type SceneEncounter = { id: string; entries: Array<{ template: Creature; instances: Array<{ id: string; tokenId?: string; resourceState?: Record<string, ResourceState> }> }> };
type SceneData = { encounters?: SceneEncounter[] };
type Point = { x: number; y: number };
type Bounds = { min: Point; max: Point; width: number; height: number };
type SceneItemLike = {
  id: string;
  layer: string;
  attachedTo?: string;
  visible?: boolean;
  metadata: Record<string, unknown>;
  position: Point;
  width?: number;
  height?: number;
  image?: { width: number; height: number; mime: string; url: string };
};
type HudValue = { creature: Creature; resource: Resource; current: number; maximum: number; element: ElementTheme };
type LocalHudMeta = { tokenId?: string; version?: number; signature?: string };
type AttachmentBehaviorValue = "VISIBLE" | "SCALE" | "ROTATION" | "POSITION" | "DELETE" | "LOCKED" | "COPY";
type Loose = Record<string, any>;

const EXTENSION_ID = "com.blackcode1242.monster-codex";
const INSTANCE_KEY = EXTENSION_ID + "/instance";
const ENCOUNTER_KEY = EXTENSION_ID + "/encounters";
const HUD_KEY = EXTENSION_ID + "/map-hud";
const LOCAL_HUD_KEY = EXTENSION_ID + "/local-map-hud";
const SETTINGS_KEY = EXTENSION_ID + "/hud-settings";
const HUD_VERSION = 4;
const SVG_WIDTH = 1000;
const SVG_HEIGHT = 190;
const HEALTH_NAME = /^(pv|hp|vida|vitalidade|pontos?\s+de\s+vida|health)$/i;
const DEFAULT_SETTINGS: HudSettings = {
  visibility: "gm-only",
  followMovement: true,
  followVisibility: true,
  deleteWithToken: true
};

const PALETTE: Record<ElementTheme, {
  plate: string; plate2: string; edge: string; accent: string; ink: string;
  track: string; fill: string; glow: string; emblem: string; font: string;
  ornament: string;
}> = {
  blood: {
    plate: "#26090e", plate2: "#120609", edge: "#b94752", accent: "#f07880",
    ink: "#fff0ec", track: "#100407", fill: "#d0343e", glow: "#ef535f",
    emblem: "✹", font: "Georgia, serif",
    ornament: '<path d="M20 88 C42 60 40 33 69 22 M23 100 C50 79 55 58 78 51 M30 112 C51 103 60 91 77 88" fill="none" stroke="#ef535f" stroke-width="3" opacity=".48"/><circle cx="38" cy="50" r="4" fill="#ef535f" opacity=".7"/><circle cx="58" cy="82" r="3" fill="#ef535f" opacity=".7"/>'
  },
  death: {
    plate: "#19151f", plate2: "#0c0a10", edge: "#8f7da8", accent: "#d0c1e2",
    ink: "#f3edf8", track: "#09080d", fill: "#9684ae", glow: "#b9a9cf",
    emblem: "◒", font: "Georgia, serif",
    ornament: '<circle cx="49" cy="76" r="31" fill="none" stroke="#b9a9cf" stroke-width="2" opacity=".55"/><circle cx="49" cy="76" r="22" fill="none" stroke="#b9a9cf" stroke-width="1.5" stroke-dasharray="4 6" opacity=".55"/><path d="M49 38 V114 M11 76 H87" stroke="#b9a9cf" stroke-width="1.5" opacity=".35"/>'
  },
  knowledge: {
    plate: "#2a2111", plate2: "#151006", edge: "#c99e48", accent: "#f4d68e",
    ink: "#fff4d6", track: "#110d06", fill: "#dfb453", glow: "#f6dc9c",
    emblem: "◈", font: "Georgia, serif",
    ornament: '<path d="M49 33 82 76 49 119 16 76Z M49 46 71 76 49 106 27 76Z" fill="none" stroke="#e8c46e" stroke-width="2" opacity=".58"/><path d="M49 33 V119 M16 76 H82" stroke="#e8c46e" stroke-width="1.4" opacity=".35"/>'
  },
  energy: {
    plate: "#180e2c", plate2: "#0b0717", edge: "#9162df", accent: "#72dcff",
    ink: "#f1e9ff", track: "#090613", fill: "#a47bfa", glow: "#62d6ff",
    emblem: "ϟ", font: "Arial, sans-serif",
    ornament: '<path d="M61 27 30 78 H53 L37 126 79 66 H55Z" fill="none" stroke="#62d6ff" stroke-width="3" opacity=".65"/><path d="M18 46 31 46 M68 110 83 110" stroke="#b996ff" stroke-width="2" opacity=".55"/>'
  }
};

let syncing = false;
let syncAgain = false;
let subscribed = false;
let syncTimer: number | undefined;
let lastSyncError = "";
let syncOperation = "Inicialização";

function asObject(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
}
function describeUnknownError(error: unknown): string {
  const seen = new WeakSet<object>();
  const normalize = (value: unknown, depth = 0): unknown => {
    if (value === null || value === undefined) return value ?? null;
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return value;
    if (typeof value === "bigint") return String(value);
    if (typeof value === "function") return "[function]";
    if (typeof value !== "object") return String(value);
    if (seen.has(value)) return "[circular]";
    if (depth > 4) return "[nested object]";
    seen.add(value);
    if (value instanceof Error) {
      const result: Record<string, unknown> = {
        name: value.name,
        message: value.message
      };
      const cause = (value as Error & { cause?: unknown }).cause;
      if (cause !== undefined) result.cause = normalize(cause, depth + 1);
      for (const key of Object.getOwnPropertyNames(value)) {
        if (!(key in result)) {
          try { result[key] = normalize((value as unknown as Record<string, unknown>)[key], depth + 1); }
          catch { result[key] = "[unreadable]"; }
        }
      }
      return result;
    }
    if (Array.isArray(value)) return value.map((entry) => normalize(entry, depth + 1));
    const result: Record<string, unknown> = {};
    for (const key of Object.getOwnPropertyNames(value)) {
      try { result[key] = normalize((value as Record<string, unknown>)[key], depth + 1); }
      catch { result[key] = "[unreadable]"; }
    }
    if (Object.keys(result).length === 0) {
      result.type = Object.prototype.toString.call(value);
    }
    return result;
  };
  try {
    return JSON.stringify(normalize(error), null, 0) || String(error);
  } catch {
    return String(error);
  }
}

function numeric(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : fallback;
}
function xml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;"
  })[char] || char);
}
function elementOf(creature: Creature): ElementTheme {
  if (creature.element === "blood" || creature.element === "death" || creature.element === "knowledge" || creature.element === "energy") return creature.element;
  if (creature.sheetPreset === "field") return "blood";
  if (creature.sheetPreset === "minimal") return "death";
  return "knowledge";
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
function findHealth(creature: Creature, states: Record<string, ResourceState> = {}): HudValue | null {
  const resources = Array.isArray(creature.resources) ? creature.resources : [];
  const resource = resources.find((item) => item.isHealth && item.kind === "bar")
    || resources.find((item) => item.kind === "bar" && HEALTH_NAME.test(item.name.trim()))
    || resources.find((item) => item.kind === "bar");
  if (!resource) return null;
  const state = states[resource.id] || { current: numeric(resource.current), maximum: numeric(resource.maximum) };
  const maximum = numeric(state.maximum, numeric(resource.maximum));
  return {
    creature, resource,
    current: Math.min(numeric(state.current, numeric(resource.current)), maximum),
    maximum, element: elementOf(creature)
  };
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
function localMeta(item: SceneItemLike): LocalHudMeta {
  return asObject(item.metadata[LOCAL_HUD_KEY]) as LocalHudMeta;
}
function legacyMeta(item: SceneItemLike): Record<string, unknown> {
  return asObject(item.metadata[HUD_KEY]);
}
function language(): "pt" | "es" | "en" {
  try {
    const stored = localStorage.getItem("monster-codex:language:v1");
    return stored === "es" || stored === "en" ? stored : "pt";
  } catch {
    return "pt";
  }
}
function elementLabel(element: ElementTheme, lang: "pt" | "es" | "en"): string {
  const labels = {
    pt: { blood: "SANGUE", death: "MORTE", knowledge: "CONHECIMENTO", energy: "ENERGIA" },
    es: { blood: "SANGRE", death: "MUERTE", knowledge: "CONOCIMIENTO", energy: "ENERGÍA" },
    en: { blood: "BLOOD", death: "DEATH", knowledge: "KNOWLEDGE", energy: "ENERGY" }
  };
  return labels[lang][element];
}
function stateLabel(current: number, maximum: number, lang: "pt" | "es" | "en"): string {
  const percentage = maximum > 0 ? current / maximum : current > 0 ? 1 : 0;
  const state = current <= 0 || percentage <= 0.25 ? "critical" : percentage <= 0.55 ? "wounded" : "healthy";
  const labels = {
    pt: { healthy: "ILESO", wounded: "FERIDO", critical: "CRÍTICO" },
    es: { healthy: "ILESO", wounded: "HERIDO", critical: "CRÍTICO" },
    en: { healthy: "UNHARMED", wounded: "WOUNDED", critical: "CRITICAL" }
  };
  return labels[lang][state];
}
function imageSvg(value: HudValue, mode: "full" | "status", lang: "pt" | "es" | "en"): string {
  const palette = PALETTE[value.element];
  const percentage = value.maximum > 0 ? Math.max(0, Math.min(1, value.current / value.maximum)) : 0;
  const name = xml(value.creature.name);
  const theme = elementLabel(value.element, lang);
  const fontSize = Math.max(27, Math.min(43, 650 / Math.max(12, value.creature.name.length * 0.62)));
  const status = stateLabel(value.current, value.maximum, lang);
  const resourceName = xml(value.resource.name);
  const bar = mode === "full"
    ? '<rect x="142" y="122" width="610" height="20" rx="10" fill="' + palette.track + '" stroke="' + palette.edge + '" stroke-opacity=".48" stroke-width="2"/>' +
      '<rect x="145" y="125" width="' + Math.max(0, 604 * percentage).toFixed(1) + '" height="14" rx="7" fill="' + palette.fill + '"/>' +
      '<path d="M150 127 H' + (150 + 594 * percentage).toFixed(1) + '" stroke="#ffffff" stroke-opacity=".22" stroke-width="3" stroke-linecap="round"/>' +
      '<text x="785" y="111" fill="' + palette.accent + '" font-family="' + palette.font + '" font-size="19" font-weight="700" letter-spacing="3" text-anchor="middle">' + resourceName + '</text>' +
      '<text x="875" y="105" fill="' + palette.ink + '" font-family="' + palette.font + '" font-size="39" font-weight="700" text-anchor="middle">' + value.current + '<tspan font-size="23" opacity=".7"> / ' + value.maximum + '</tspan></text>'
    : '<path d="M145 125 H742" stroke="' + palette.edge + '" stroke-opacity=".3" stroke-width="2" stroke-dasharray="5 9"/>' +
      '<text x="810" y="79" fill="' + palette.accent + '" font-family="' + palette.font + '" font-size="17" font-weight="700" letter-spacing="3" text-anchor="middle">' + (lang === "en" ? "CONDITION" : lang === "es" ? "ESTADO" : "ESTADO") + '</text>' +
      '<text x="810" y="119" fill="' + palette.ink + '" font-family="' + palette.font + '" font-size="33" font-weight="700" letter-spacing="2" text-anchor="middle">' + status + '</text>';
  const emblem = value.element === "energy"
    ? '<path d="M75 25 47 77 H68 L55 126 99 62 H76Z" fill="none" stroke="' + palette.accent + '" stroke-width="4" stroke-linejoin="round"/>'
    : value.element === "knowledge"
      ? '<path d="M73 22 115 76 73 130 31 76Z M73 39 101 76 73 113 45 76Z" fill="none" stroke="' + palette.accent + '" stroke-width="2.5"/><circle cx="73" cy="76" r="6" fill="' + palette.accent + '"/>'
      : value.element === "death"
        ? '<circle cx="73" cy="76" r="42" fill="none" stroke="' + palette.accent + '" stroke-width="2.5"/><circle cx="73" cy="76" r="29" fill="none" stroke="' + palette.accent + '" stroke-width="2" stroke-dasharray="4 6"/><path d="M73 32 V120 M29 76 H117" stroke="' + palette.accent + '" stroke-width="1.6" opacity=".5"/>'
        : '<path d="M26 76 C42 48 56 35 73 35 C90 35 104 48 120 76 C104 104 90 117 73 117 C56 117 42 104 26 76Z" fill="none" stroke="' + palette.accent + '" stroke-width="2.5"/><path d="M42 76 C52 61 62 54 73 54 C84 54 94 61 104 76 C94 91 84 98 73 98 C62 98 52 91 42 76Z" fill="none" stroke="' + palette.accent + '" stroke-width="2" opacity=".55"/>';
  return '<svg xmlns="http://www.w3.org/2000/svg" width="' + SVG_WIDTH + '" height="' + SVG_HEIGHT + '" viewBox="0 0 ' + SVG_WIDTH + ' ' + SVG_HEIGHT + '">' +
    '<defs><linearGradient id="plate" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + palette.plate + '"/><stop offset="1" stop-color="' + palette.plate2 + '"/></linearGradient>' +
    '<linearGradient id="edge" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="' + palette.edge + '" stop-opacity=".35"/><stop offset=".5" stop-color="' + palette.accent + '"/><stop offset="1" stop-color="' + palette.edge + '" stop-opacity=".35"/></linearGradient>' +
    '<filter id="shadow" x="-20%" y="-30%" width="140%" height="160%"><feGaussianBlur stdDeviation="8"/></filter></defs>' +
    '<rect x="10" y="12" width="980" height="166" rx="29" fill="' + palette.glow + '" opacity=".18" filter="url(#shadow)"/>' +
    '<rect x="13" y="13" width="974" height="164" rx="25" fill="url(#plate)" stroke="' + palette.edge + '" stroke-width="3"/>' +
    '<rect x="20" y="20" width="960" height="150" rx="20" fill="none" stroke="url(#edge)" stroke-width="1.5"/>' +
    '<path d="M128 28 V162 M862 28 V162" stroke="' + palette.edge + '" stroke-opacity=".5" stroke-width="2"/>' +
    '<path d="M34 35 H100 M34 35 V55 M966 35 H900 M966 35 V55 M34 155 H100 M34 155 V135 M966 155 H900 M966 155 V135" fill="none" stroke="' + palette.accent + '" stroke-width="2.5" opacity=".65"/>' +
    '<g opacity=".48">' + palette.ornament + '</g><g opacity=".92">' + emblem + '</g>' +
    '<text x="155" y="52" fill="' + palette.accent + '" font-family="Arial, sans-serif" font-size="16" font-weight="700" letter-spacing="4">' + theme + ' · MONSTER CODEX</text>' +
    '<text x="151" y="101" fill="' + palette.ink + '" font-family="' + palette.font + '" font-size="' + fontSize.toFixed(1) + '" font-weight="700">' + name + '</text>' +
    bar +
    '<path d="M886 35 l8 8 -8 8 -8 -8Z" fill="none" stroke="' + palette.accent + '" stroke-width="2" opacity=".7"/>' +
    '<path d="M886 139 l8 8 -8 8 -8 -8Z" fill="none" stroke="' + palette.accent + '" stroke-width="2" opacity=".7"/>' +
    '</svg>';
}
async function rasterizeSvg(svg: string): Promise<{ width: number; height: number; mime: string; url: string }> {
  const objectUrl = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const image = new Image();
    image.decoding = "async";
    image.src = objectUrl;
    if (typeof image.decode === "function") {
      await image.decode();
    } else {
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error("Não foi possível rasterizar a composição SVG do HUD."));
      });
    }
    const canvas = document.createElement("canvas");
    canvas.width = SVG_WIDTH;
    canvas.height = SVG_HEIGHT;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("O navegador não disponibilizou Canvas 2D para gerar o HUD.");
    context.drawImage(image, 0, 0, SVG_WIDTH, SVG_HEIGHT);
    const url = canvas.toDataURL("image/png");
    if (!url.startsWith("data:image/png")) throw new Error("O navegador não conseguiu gerar a imagem PNG do HUD.");
    return { width: SVG_WIDTH, height: SVG_HEIGHT, mime: "image/png", url };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
function signature(value: HudValue, mode: "full" | "status", lang: "pt" | "es" | "en", width: number, settings: HudSettings): string {
  const healthState = mode === "full" ? value.current + "/" + value.maximum : stateLabel(value.current, value.maximum, lang);
  return [
    HUD_VERSION, mode, lang, value.creature.name, value.element, healthState,
    Math.round(width), settings.followMovement ? 1 : 0, settings.followVisibility ? 1 : 0,
    settings.deleteWithToken ? 1 : 0
  ].join("|");
}
function disabledAttachmentBehaviors(settings: HudSettings): AttachmentBehaviorValue[] {
  const disabled: AttachmentBehaviorValue[] = ["SCALE", "ROTATION", "COPY"];
  if (!settings.followMovement) disabled.push("POSITION");
  if (!settings.followVisibility) disabled.push("VISIBLE");
  if (!settings.deleteWithToken) disabled.push("DELETE");
  return disabled;
}
function metadataFor(tokenId: string, sig: string): Record<string, unknown> {
  return { [LOCAL_HUD_KEY]: { tokenId, version: HUD_VERSION, signature: sig } };
}
async function imageGeometry(bounds: Bounds): Promise<{ width: number; height: number; center: Point; dpi: number }> {
  const width = Math.max(132, Math.min(430, bounds.width * 1.42));
  const height = width * SVG_HEIGHT / SVG_WIDTH;
  const center = {
    x: bounds.min.x + bounds.width / 2,
    y: bounds.min.y - Math.max(7, bounds.width * 0.07) - height / 2
  };
  let sceneDpi = 100;
  try {
    const result = await OBR.scene.grid.getDpi();
    if (Number.isFinite(result) && result > 0) sceneDpi = result;
  } catch { /* retain a safe fallback */ }
  return { width, height, center, dpi: SVG_WIDTH * sceneDpi / width };
}
async function buildLocalHud(token: SceneItemLike, value: HudValue, mode: "full" | "status", lang: "pt" | "es" | "en", settings: HudSettings, geometry: { width: number; height: number; center: Point; dpi: number }): Promise<void> {
  const sig = signature(value, mode, lang, geometry.width, settings);
  const imageContent = await rasterizeSvg(imageSvg(value, mode, lang));
  const item = buildImage(
    imageContent,
    { dpi: geometry.dpi, offset: { x: SVG_WIDTH / 2, y: SVG_HEIGHT / 2 } }
  )
    .name("Monster Codex HUD · " + value.creature.name)
    .position(geometry.center)
    .layer("ATTACHMENT")
    .attachedTo(token.id)
    .disableHit(true)
    .disableAutoZIndex(true)
    .locked(true)
    .visible(settings.followVisibility ? token.visible !== false : true)
    .metadata(metadataFor(token.id, sig))
    .build();
  // Attachment behavior is an Item property, not an ImageBuilder method.
  (item as unknown as { disableAttachmentBehavior: AttachmentBehaviorValue[] }).disableAttachmentBehavior = disabledAttachmentBehaviors(settings);
  await OBR.scene.local.addItems([item]);
}
async function updateLocalHud(existing: SceneItemLike, token: SceneItemLike, value: HudValue, mode: "full" | "status", lang: "pt" | "es" | "en", settings: HudSettings, geometry: { width: number; height: number; center: Point; dpi: number }): Promise<void> {
  const sig = signature(value, mode, lang, geometry.width, settings);
  const oldMeta = localMeta(existing);
  const desiredVisible = settings.followVisibility ? token.visible !== false : true;
  if (oldMeta.signature === sig && oldMeta.version === HUD_VERSION && existing.attachedTo === token.id && existing.visible === desiredVisible) return;
  const behavior = disabledAttachmentBehaviors(settings);
  const nextImage = await rasterizeSvg(imageSvg(value, mode, lang));
  await OBR.scene.local.updateItems([existing as never], (drafts) => {
    for (const draft of drafts) {
      const item = draft as unknown as Loose;
      item.image = nextImage;
      item.grid = { dpi: geometry.dpi, offset: { x: SVG_WIDTH / 2, y: SVG_HEIGHT / 2 } };
      if (settings.followMovement) item.position = geometry.center;
      item.attachedTo = token.id;
      item.layer = "ATTACHMENT";
      item.visible = desiredVisible;
      item.locked = true;
      item.disableHit = true;
      item.disableAutoZIndex = true;
      item.disableAttachmentBehavior = behavior;
      item.metadata[LOCAL_HUD_KEY] = { tokenId: token.id, version: HUD_VERSION, signature: sig };
    }
  });
}
async function syncOnce(): Promise<void> {
  syncOperation = "Verificando se a cena está pronta";
  if (!OBR.isReady || !(await OBR.scene.isReady())) return;
  syncOperation = "Lendo tokens, metadados, itens locais e papel do jogador";
  const [itemsRaw, sceneMetadata, roomMetadata, localRaw, role] = await Promise.all([
    OBR.scene.items.getItems(),
    OBR.scene.getMetadata(),
    OBR.room.getMetadata(),
    OBR.scene.local.getItems(),
    OBR.player.getRole()
  ]);
  const items = itemsRaw as unknown as SceneItemLike[];
  const localItems = localRaw as unknown as SceneItemLike[];
  const sceneData = asObject(sceneMetadata[ENCOUNTER_KEY]) as SceneData;
  const settings = normalizeSettings(roomMetadata[SETTINGS_KEY]);
  const canShow = role === "GM" || settings.visibility === "status";
  const lang = language();

  // Clean up the old shared multi-object HUD from 0.5.x / 0.6.0 / 0.6.1.
  if (role === "GM") {
    const legacy = items.filter((item) => typeof legacyMeta(item).slot === "string");
    if (legacy.length) await OBR.scene.items.deleteItems(legacy.map((item) => item.id));
  }

  const tokens = items.filter((item) => item.layer === "CHARACTER");
  const tokenById = new Map(tokens.map((item) => [item.id, item]));
  const localHudItems = localItems.filter((item) => typeof localMeta(item).tokenId === "string");
  const byToken = new Map<string, SceneItemLike[]>();
  for (const item of localHudItems) {
    const id = String(localMeta(item).tokenId);
    const group = byToken.get(id) || [];
    group.push(item);
    byToken.set(id, group);
  }

  // Remove stale local HUDs and duplicates before creating or updating anything.
  const removeIds: string[] = [];
  for (const [tokenId, group] of byToken) {
    const token = tokenById.get(tokenId);
    if (!token) {
      if (settings.deleteWithToken) removeIds.push(...group.map((item) => item.id));
      continue;
    }
    const value = resolveHud(token, sceneData);
    if (!canShow || !value) {
      removeIds.push(...group.map((item) => item.id));
      continue;
    }
    if (group.length > 1) removeIds.push(...group.slice(1).map((item) => item.id));
  }
  if (removeIds.length) {
    syncOperation = "Removendo HUDs antigos ou duplicados";
    await OBR.scene.local.deleteItems(Array.from(new Set(removeIds)));
  }

  if (!canShow) return;
  syncOperation = "Consultando HUDs locais existentes";
  const remainingRaw = await OBR.scene.local.getItems();
  const remaining = remainingRaw as unknown as SceneItemLike[];
  const remainingByToken = new Map<string, SceneItemLike>();
  for (const item of remaining) {
    const id = localMeta(item).tokenId;
    if (typeof id === "string" && !remainingByToken.has(id)) remainingByToken.set(id, item);
  }

  for (const token of tokens) {
    const value = resolveHud(token, sceneData);
    if (!value) continue;
    const tokenName = String((token as unknown as { name?: string }).name || token.id);
    const mode = role === "GM" ? "full" : "status";
    syncOperation = "Calculando posição do HUD para " + tokenName;
    const boundsRaw = await OBR.scene.items.getItemBounds([token.id]);
    const bounds = boundsRaw as Bounds;
    const geometry = await imageGeometry(bounds);
    const existing = remainingByToken.get(token.id);
    if (existing) {
      syncOperation = "Atualizando imagem do HUD para " + tokenName;
      await updateLocalHud(existing, token, value, mode, lang, settings, geometry);
    } else {
      syncOperation = "Gerando PNG e criando HUD local para " + tokenName;
      await buildLocalHud(token, value, mode, lang, settings, geometry);
    }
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
    lastSyncError = "";
    syncOperation = "Aguardando mudanças";
  } catch (error) {
    const details = describeUnknownError(error);
    const message = syncOperation + " — " + details;
    console.error("Monster Codex: local map health HUD could not be synchronized.", {
      operation: syncOperation,
      error,
      details
    });
    if (message !== lastSyncError) {
      lastSyncError = message;
      const notificationText = "Monster Codex HUD · " + message.slice(0, 650);
      void OBR.notification.show(notificationText, "ERROR").catch((notificationError) => {
        console.error("Monster Codex: could not show HUD error notification.", notificationError);
      });
    }
  } finally {
    syncing = false;
  }
}
function scheduleSync(): void {
  if (syncTimer !== undefined) window.clearTimeout(syncTimer);
  syncTimer = window.setTimeout(() => {
    syncTimer = undefined;
    void syncMapHealthHud();
  }, 90);
}
export function setupMapHealthHud(): void {
  if (subscribed || !OBR.isReady) return;
  subscribed = true;
  void syncMapHealthHud();
  OBR.scene.items.onChange(scheduleSync);
  // Local items are per-user. Reconcile after local adds/deletes to eliminate racing duplicates
  // when the background page and the action popover are both active.
  OBR.scene.local.onChange(scheduleSync);
  OBR.scene.onMetadataChange(scheduleSync);
  OBR.room.onMetadataChange(scheduleSync);
  OBR.scene.onReadyChange((ready) => { if (ready) scheduleSync(); });
}
