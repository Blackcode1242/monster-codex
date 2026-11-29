import OBR, { buildLabel, buildShape } from "@owlbear-rodeo/sdk";

type Resource = { id: string; name: string; kind: string; current: number; maximum: number; value: string; enabled: boolean; isHealth?: boolean };
type Creature = { id: string; name: string; resources: Resource[] };
type ResourceState = { current: number; maximum: number; value?: string; enabled?: boolean };
type SceneEncounter = { id: string; entries: Array<{ template: Creature; instances: Array<{ id: string; tokenId?: string; resourceState?: Record<string, ResourceState> }> }> };
type SceneData = { encounters?: SceneEncounter[] };
type HudValue = { creature: Creature; resource: Resource; current: number; maximum: number };
type SceneItemLike = {
  id: string;
  layer: string;
  metadata: Record<string, unknown>;
  position: { x: number; y: number };
  width?: number;
  height?: number;
  text?: { plainText?: string };
};

const EXTENSION_ID = "com.blackcode1242.monster-codex";
const INSTANCE_KEY = EXTENSION_ID + "/instance";
const ENCOUNTER_KEY = EXTENSION_ID + "/encounters";
const HUD_KEY = EXTENSION_ID + "/map-hud";
const HEALTH_NAME = /^(pv|hp|vida|vitalidade|pontos?\s+de\s+vida|health)$/i;

let syncing = false;
let syncAgain = false;
let subscribed = false;

function asObject(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
}
function numeric(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : fallback;
}
function findHealth(creature: Creature, states: Record<string, ResourceState> = {}): HudValue | null {
  const resources = Array.isArray(creature.resources) ? creature.resources : [];
  const resource = resources.find((item) => item.isHealth && item.kind === "bar")
    || resources.find((item) => item.kind === "bar" && HEALTH_NAME.test(item.name.trim()))
    || resources.find((item) => item.kind === "bar");
  if (!resource) return null;
  const state = states[resource.id] || {};
  return {
    creature,
    resource,
    current: Math.min(numeric(state.current, numeric(resource.current)), numeric(state.maximum, numeric(resource.maximum))) ,
    maximum: numeric(state.maximum, numeric(resource.maximum))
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
  const templateData = asObject(token.metadata[INSTANCE_KEY]).template;
  if (!templateData || typeof templateData !== "object") return null;
  const template = templateData as Creature;
  const state = asObject(asObject(token.metadata[INSTANCE_KEY]).resourceState) as Record<string, ResourceState>;
  return findHealth(template, state);
}
function hudChildren(tokenId: string, items: SceneItemLike[]): SceneItemLike[] {
  return items.filter((item) => {
    const metadata = asObject(item.metadata[HUD_KEY]);
    return metadata.tokenId === tokenId && typeof metadata.slot === "string";
  });
}
function slotOf(item: SceneItemLike): string {
  return String(asObject(item.metadata[HUD_KEY]).slot || "");
}
function healthColor(percent: number): string {
  return percent <= 0.25 ? "#b44e48" : percent <= 0.55 ? "#c18a45" : "#72935b";
}
function labelText(value: HudValue): string {
  return value.creature.name + "   " + value.current + " / " + value.maximum;
}

async function createHudItems(token: SceneItemLike, bounds: { min: { x: number; y: number }; max: { x: number; y: number }; width: number }): Promise<void> {
  const width = Math.max(20, Math.min(150, bounds.width * 0.78));
  const height = Math.max(2.5, Math.min(7, width * 0.055));
  const centerX = bounds.min.x + bounds.width / 2;
  const barY = bounds.max.y + height + 17;
  const labelY = bounds.max.y + 8;
  const common = (slot: string) => ({ [HUD_KEY]: { tokenId: token.id, slot } });
  const background = buildShape()
    .shapeType("RECTANGLE").width(width).height(height)
    .position({ x: centerX, y: barY })
    .fillColor("#17130f").fillOpacity(0.94)
    .strokeColor("#8d754e").strokeOpacity(0.85).strokeWidth(1)
    .attachedTo(token.id).layer("ATTACHMENT").disableHit(true)
    .metadata(common("background")).build();
  const fill = buildShape()
    .shapeType("RECTANGLE").width(width).height(height)
    .position({ x: bounds.min.x + (bounds.width - width) / 2, y: barY })
    .fillColor("#72935b").fillOpacity(1)
    .strokeColor("#17130f").strokeOpacity(0).strokeWidth(0)
    .attachedTo(token.id).layer("ATTACHMENT").disableHit(true)
    .metadata(common("fill")).build();
  const label = buildLabel()
    .plainText("...")
    .width(170).height(20).fontSize(10).fontWeight(700)
    .fillColor("#f1e6d2").fillOpacity(1)
    .backgroundColor("#17130f").backgroundOpacity(0.93).cornerRadius(4)
    .position({ x: centerX, y: labelY })
    .attachedTo(token.id).layer("ATTACHMENT").disableHit(true)
    .metadata(common("label")).build();
  await OBR.scene.items.addItems([background, fill, label]);
}

async function updateHudItems(token: SceneItemLike, bounds: { min: { x: number; y: number }; max: { x: number; y: number }; width: number }, children: SceneItemLike[], value: HudValue): Promise<void> {
  const percent = value.maximum > 0 ? Math.max(0, Math.min(1, value.current / value.maximum)) : 0;
  const bg = children.find((item) => slotOf(item) === "background");
  const fill = children.find((item) => slotOf(item) === "fill");
  const label = children.find((item) => slotOf(item) === "label");
  if (!bg || !fill || !label) {
    const ids = children.map((item) => item.id);
    if (ids.length) await OBR.scene.items.deleteItems(ids);
    await createHudItems(token, bounds);
    return;
  }
  const barWidth = Math.max(20, Math.min(150, bounds.width * 0.78));
  const barHeight = Math.max(2.5, Math.min(7, barWidth * 0.055));
  const centerX = bounds.min.x + bounds.width / 2;
  const barY = bounds.max.y + barHeight + 17;
  const fillWidth = Math.max(0.05, barWidth * percent);
  const fillX = centerX - barWidth / 2 + fillWidth / 2;
  const color = healthColor(percent);
  const nextText = labelText(value);
  const needsUpdate =
    bg.width !== barWidth || bg.height !== barHeight || bg.position.y !== barY ||
    fill.width !== fillWidth || fill.height !== barHeight || fill.position.x !== fillX ||
    String(asObject(label.text).plainText || "") !== nextText ||
    String(asObject(asObject(fill.metadata[HUD_KEY])).color || "") !== color;
  if (!needsUpdate) return;
  await OBR.scene.items.updateItems([bg, fill, label] as never, (drafts) => {
    for (const draft of drafts) {
      const item = draft as unknown as SceneItemLike & { style?: { fillColor?: string }; text?: { plainText?: string } };
      const slot = slotOf(item);
      if (slot === "background") {
        item.width = barWidth; item.height = barHeight;
        item.position = { x: centerX, y: barY };
      } else if (slot === "fill") {
        item.width = fillWidth; item.height = barHeight;
        item.position = { x: fillX, y: barY };
        if (item.style) item.style.fillColor = color;
        item.metadata[HUD_KEY] = { tokenId: token.id, slot: "fill", color };
      } else if (slot === "label" && item.text) {
        item.text.plainText = nextText;
      }
    }
  });
}

async function syncOnce(): Promise<void> {
  if (!OBR.isReady || !(await OBR.scene.isReady())) return;
  const [items, metadata] = await Promise.all([OBR.scene.items.getItems(), OBR.scene.getMetadata()]);
  const sceneData = asObject(metadata[ENCOUNTER_KEY]) as SceneData;
  const tokens = (items as unknown as SceneItemLike[]).filter((item) => item.layer === "CHARACTER");
  for (const token of tokens) {
    const attachments = await OBR.scene.items.getItemAttachments([token.id]) as unknown as SceneItemLike[];
    const children = hudChildren(token.id, attachments);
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
