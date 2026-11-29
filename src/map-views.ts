import OBR from "@owlbear-rodeo/sdk";
import { syncMapHealthHud } from "./map-hud";

type Language = "pt" | "es" | "en";
type Resource = { id: string; name: string; kind: "bar" | "number" | "text" | "toggle"; current: number; maximum: number; value: string; enabled: boolean; isHealth?: boolean };
type Creature = { id: string; name: string; system: string; category: string; description: string; imageUrl?: string; element?: string; sheetPreset?: string; resources: Resource[]; attributes?: Array<{ id: string; label: string; value: string }>; abilities?: Array<{ id: string; name: string; description: string; mode?: string; resourceId?: string; cost?: number }>; phases?: Array<{ id: string; name: string; description: string }> };
type ResourceState = { current: number; maximum: number; value: string; enabled: boolean };
type EncounterInstance = { id: string; tokenId?: string; resourceState?: Record<string, ResourceState>; abilityUses?: Record<string, number>; phaseId?: string };
type EncounterEntry = { id: string; template: Creature; quantity: number; instances: EncounterInstance[] };
type Encounter = { id: string; name: string; status: "prepared" | "active" | "paused"; entries: EncounterEntry[] };
type SceneData = { schemaVersion: number; activeEncounterId: string | null; encounters: Encounter[] };
type LinkedToken = { item: Record<string, unknown>; creature: Creature; state: Record<string, ResourceState>; encounterId?: string; instanceId?: string; phaseId?: string };

const EXTENSION_ID = "com.blackcode1242.monster-codex";
const INSTANCE_KEY = EXTENSION_ID + "/instance";
const SCENE_KEY = EXTENSION_ID + "/encounters";
const BOARD_ACTION_ID = EXTENSION_ID + "/combat-board";
const BOARD_POPOVER_ID = EXTENSION_ID + "/combat-board-popover";

const copy: Record<Language, Record<string, string>> = {
  pt: {
    close:"Fechar", sheet:"Ficha completa", damage:"Dano / cura", apply:"Aplicar", current:"Vida atual", maximum:"Máximo",
    noHealth:"Nenhuma barra de vida definida nesta ficha.", notFound:"Não foi possível encontrar esta criatura vinculada.",
    noScene:"Abra uma cena do Owlbear para usar os controles do mapa.", gmOnly:"Os controles de combate são exclusivos do Mestre.",
    board:"Painel de combate", encounter:"Encontro ativo", noActive:"Nenhum encontro ativo",
    noActiveHelp:"Ative um encontro para controlar as criaturas no mapa.", instances:"Criaturas em jogo",
    unlinked:"Sem token no mapa", noInstances:"Este encontro ainda não possui instâncias.",
    saved:"Atualizado", failed:"Não foi possível salvar a alteração.", use:"Usar habilidade", uses:"Usos",
    resources:"Recursos", abilities:"Habilidades", passive:"Passiva", manual:"Uso manual", spend:"Consome recurso",
    insufficient:"Recurso insuficiente.", fullSheet:"Abrir ficha", phase:"Fase"
  },
  es: {
    close:"Cerrar", sheet:"Ficha completa", damage:"Daño / curación", apply:"Aplicar", current:"Vida actual", maximum:"Máximo",
    noHealth:"No hay una barra de vida definida en esta ficha.", notFound:"No se pudo encontrar esta criatura vinculada.",
    noScene:"Abre una escena de Owlbear para usar los controles del mapa.", gmOnly:"Los controles de combate son exclusivos del Director.",
    board:"Panel de combate", encounter:"Encuentro activo", noActive:"No hay encuentro activo",
    noActiveHelp:"Activa un encuentro para controlar las criaturas en el mapa.", instances:"Criaturas en juego",
    unlinked:"Sin token en el mapa", noInstances:"Este encuentro todavía no tiene instancias.",
    saved:"Actualizado", failed:"No se pudo guardar el cambio.", use:"Usar habilidad", uses:"Usos",
    resources:"Recursos", abilities:"Habilidades", passive:"Pasiva", manual:"Uso manual", spend:"Consume recurso",
    insufficient:"Recurso insuficiente.", fullSheet:"Abrir ficha", phase:"Fase"
  },
  en: {
    close:"Close", sheet:"Full sheet", damage:"Damage / healing", apply:"Apply", current:"Current HP", maximum:"Maximum",
    noHealth:"No health bar has been configured for this sheet.", notFound:"Could not find this linked creature.",
    noScene:"Open an Owlbear scene to use map controls.", gmOnly:"Combat controls are Game Master only.",
    board:"Combat board", encounter:"Active encounter", noActive:"No active encounter",
    noActiveHelp:"Activate an encounter to control creatures on the map.", instances:"Creatures in play",
    unlinked:"No token on map", noInstances:"This encounter has no instances yet.",
    saved:"Updated", failed:"Could not save the change.", use:"Use ability", uses:"Uses",
    resources:"Resources", abilities:"Abilities", passive:"Passive", manual:"Manual use", spend:"Spends resource",
    insufficient:"Not enough resource.", fullSheet:"Open full sheet", phase:"Phase"
  }
};

function tr(language: Language, key: string): string { return copy[language][key] || copy.pt[key] || key; }
function obj(value: unknown): Record<string, unknown> { return typeof value === "object" && value !== null ? value as Record<string, unknown> : {}; }
function esc(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[char] || char);
}
function number(value: unknown, fallback = 0): number { const n = Number(value); return Number.isFinite(n) ? Math.max(0, n) : fallback; }
function clone<T>(value: T): T { return JSON.parse(JSON.stringify(value)) as T; }
function normalizeScene(raw: unknown): SceneData {
  const value = obj(raw);
  return {
    schemaVersion:1,
    activeEncounterId:typeof value.activeEncounterId === "string" ? value.activeEncounterId : null,
    encounters:Array.isArray(value.encounters) ? value.encounters as Encounter[] : []
  };
}
function healthResource(creature: Creature): Resource | null {
  const resources = Array.isArray(creature.resources) ? creature.resources : [];
  return resources.find((r) => r.isHealth && r.kind === "bar")
    || resources.find((r) => r.kind === "bar" && /^(pv|hp|vida|vitalidade|pontos?\s+de\s+vida|health)$/i.test(r.name.trim()))
    || resources.find((r) => r.kind === "bar")
    || null;
}
function initialState(resource: Resource): ResourceState {
  return { current:number(resource.current), maximum:number(resource.maximum), value:resource.value || "", enabled:Boolean(resource.enabled) };
}
function normalizeState(resource: Resource, raw: unknown): ResourceState {
  const state = obj(raw);
  return {
    current:number(state.current, number(resource.current)),
    maximum:number(state.maximum, number(resource.maximum)),
    value:typeof state.value === "string" ? state.value : resource.value || "",
    enabled:typeof state.enabled === "boolean" ? state.enabled : Boolean(resource.enabled)
  };
}
function percent(current: number, maximum: number): number { return maximum > 0 ? Math.max(0, Math.min(100, current / maximum * 100)) : 0; }
function healthColor(current: number, maximum: number): string { const p = percent(current, maximum); return p <= 25 ? "#b94a45" : p <= 55 ? "#c18b45" : "#72945d"; }
function urlFor(mode: string, itemId?: string): string {
  const url = new URL(window.location.href);
  url.search = ""; url.hash = "";
  url.searchParams.set("mode", mode);
  if (itemId) url.searchParams.set("itemId", itemId);
  return url.toString();
}
function openFullSheet(itemId: string): Promise<void> {
  return OBR.modal.open({ id:EXTENSION_ID + "/instance-sheet", url:urlFor("instance", itemId), width:580, height:760 });
}
function selectedLinkedToken(item: Record<string, unknown>): LinkedToken | null {
  const raw = obj(obj(item.metadata)[INSTANCE_KEY]);
  if (raw.encounterId || !raw.template || typeof raw.template !== "object") return null;
  return { item, creature:raw.template as Creature, state:obj(raw.resourceState) as Record<string, ResourceState>, phaseId:typeof raw.phaseId === "string" ? raw.phaseId : undefined };
}
async function getLinkedToken(itemId: string): Promise<LinkedToken | null> {
  const found = await OBR.scene.items.getItems([itemId]);
  const item = found[0] as unknown as Record<string, unknown> | undefined;
  if (!item) return null;
  const raw = obj(obj(item.metadata)[INSTANCE_KEY]);
  if (typeof raw.encounterId === "string" && typeof raw.instanceId === "string") {
    const metadata = await OBR.scene.getMetadata();
    const data = normalizeScene(metadata[SCENE_KEY]);
    const encounter = data.encounters.find((candidate) => candidate.id === raw.encounterId);
    for (const entry of encounter?.entries || []) {
      const instance = entry.instances.find((candidate) => candidate.id === raw.instanceId);
      if (instance) return { item, creature:entry.template, state:instance.resourceState || {}, encounterId:encounter!.id, instanceId:instance.id, phaseId:instance.phaseId };
    }
    return null;
  }
  return selectedLinkedToken(item);
}
async function adjustLinkedToken(itemId: string, delta: number): Promise<void> {
  const linked = await getLinkedToken(itemId);
  if (!linked) throw new Error("Linked creature was not found");
  const resource = healthResource(linked.creature);
  if (!resource) throw new Error("No health resource");
  if (linked.encounterId && linked.instanceId) {
    const metadata = await OBR.scene.getMetadata();
    const data = normalizeScene(metadata[SCENE_KEY]);
    const encounter = data.encounters.find((candidate) => candidate.id === linked.encounterId);
    if (!encounter) throw new Error("Encounter was not found");
    let target: EncounterInstance | null = null;
    for (const entry of encounter.entries) {
      const instance = entry.instances.find((candidate) => candidate.id === linked.instanceId);
      if (instance) { target = instance; break; }
    }
    if (!target) throw new Error("Encounter instance was not found");
    const state = normalizeState(resource, target.resourceState?.[resource.id]);
    state.current = Math.max(0, Math.min(state.maximum || Number.MAX_SAFE_INTEGER, state.current + delta));
    target.resourceState = target.resourceState || {};
    target.resourceState[resource.id] = state;
    await OBR.scene.setMetadata({ [SCENE_KEY]:data });
  } else {
    const found = await OBR.scene.items.getItems([itemId]);
    const token = found[0];
    if (!token) throw new Error("Token was not found");
    await OBR.scene.items.updateItems([token], (drafts) => {
      for (const draft of drafts) {
        const raw = obj(draft.metadata[INSTANCE_KEY]);
        const state = normalizeState(resource, obj(raw.resourceState)[resource.id]);
        state.current = Math.max(0, Math.min(state.maximum || Number.MAX_SAFE_INTEGER, state.current + delta));
        const nextState = Object.assign({}, obj(raw.resourceState), { [resource.id]:state });
        draft.metadata[INSTANCE_KEY] = Object.assign({}, raw, { resourceState:nextState });
      }
    });
  }
  await syncMapHealthHud();
}

function elementalTheme(creature: Creature): string {
  if (creature.element === "blood" || creature.element === "death" || creature.element === "knowledge" || creature.element === "energy") return creature.element;
  if (creature.sheetPreset === "field") return "blood";
  if (creature.sheetPreset === "minimal") return "death";
  return "knowledge";
}
function portrait(creature: Creature, className = "map-creature-portrait"): string {
  const theme = elementalTheme(creature);
  return creature.imageUrl
    ? '<img class="' + className + '" src="' + esc(creature.imageUrl) + '" alt=""/>'
    : '<div class="' + className + ' element-portrait element-' + theme + '">' + symbolFor(theme) + '</div>';
}
function symbolFor(element?: string): string {
  return element === "blood" ? "✹" : element === "death" ? "◒" : element === "energy" ? "ϟ" : "◉";
}
function renderHealth(resource: Resource, state: ResourceState): string {
  const value = normalizeState(resource, state);
  const width = percent(value.current, value.maximum);
  return '<div class="map-hp"><div class="map-hp-track"><span style="width:' + width + '%;background:' + healthColor(value.current, value.maximum) + '"></span></div><strong>' + value.current + '<small> / ' + value.maximum + '</small></strong></div>';
}

export async function renderMapTokenPopover(itemId: string, language: Language, app: HTMLDivElement): Promise<void> {
  if (!OBR.isReady || !(await OBR.scene.isReady())) { app.innerHTML = '<main class="map-popover"><p>' + tr(language, "noScene") + '</p></main>'; return; }
  if (await OBR.player.getRole() !== "GM") { app.innerHTML = '<main class="map-popover"><p>' + tr(language, "gmOnly") + '</p></main>'; return; }
  const linked = await getLinkedToken(itemId);
  if (!linked) { app.innerHTML = '<main class="map-popover"><p>' + tr(language, "notFound") + '</p></main>'; return; }
  const resource = healthResource(linked.creature);
  const state = resource ? normalizeState(resource, linked.state[resource.id]) : null;
  const phase = linked.creature.phases?.find((item) => item.id === linked.phaseId) || linked.creature.phases?.[0];
  const tokenTheme = elementalTheme(linked.creature);
  const abilities = (linked.creature.abilities || []).slice(0, 4);
  app.innerHTML = '<main class="map-popover element-' + tokenTheme + '" data-element="' + tokenTheme + '"><header class="map-popover-header">' + portrait(linked.creature) + '<div class="map-popover-title"><h1>' + esc(linked.creature.name) + '</h1><p>' + esc([linked.creature.system, linked.creature.category].filter(Boolean).join(" · ")) + '</p></div><button id="map-close" title="' + tr(language, "close") + '">×</button></header>' +
    (resource && state ? '<section class="map-popover-health"><div class="map-popover-health-title"><span>' + esc(resource.name) + '</span><strong><b id="map-current">' + state.current + '</b> / ' + state.maximum + '</strong></div>' + renderHealth(resource, state) + '<div class="map-quick-adjust"><button type="button" data-delta="-1">−1</button><input id="map-adjust" type="number" step="1" placeholder="-5" aria-label="' + tr(language, "damage") + '"/><button type="button" id="map-apply-adjust">' + tr(language, "apply") + '</button><button type="button" data-delta="1">+1</button></div><p class="map-adjust-hint">Use um valor negativo para dano e positivo para cura. Enter aplica.</p></section>' : '<p class="map-no-health">' + tr(language, "noHealth") + '</p>') +
    (phase ? '<div class="map-phase"><span>' + tr(language, "phase") + '</span><strong>' + esc(phase.name) + '</strong></div>' : '') +
    (abilities.length ? '<section class="map-quick-abilities"><h2>' + tr(language, "abilities") + '</h2>' + abilities.map((ability) => '<article><strong>' + esc(ability.name) + '</strong><span>' + esc(ability.description || "") + '</span></article>').join("") + '</section>' : '') +
    '<footer><button type="button" class="map-sheet-button" id="map-full-sheet">' + tr(language, "fullSheet") + '</button></footer></main>';

  async function apply(value: number): Promise<void> {
    if (!Number.isFinite(value) || value === 0 || !resource) return;
    try {
      await adjustLinkedToken(itemId, value);
      const refreshed = await getLinkedToken(itemId);
      const freshState = refreshed ? normalizeState(resource, refreshed.state[resource.id]) : null;
      if (freshState) {
        const current = document.querySelector<HTMLElement>("#map-current");
        if (current) current.textContent = String(freshState.current);
        const health = document.querySelector<HTMLElement>(".map-popover-health");
        if (health) {
          const track = health.querySelector<HTMLElement>(".map-hp-track span");
          if (track) { track.style.width = percent(freshState.current, freshState.maximum) + "%"; track.style.background = healthColor(freshState.current, freshState.maximum); }
          const summary = health.querySelector<HTMLElement>(".map-hp strong");
          if (summary) summary.innerHTML = freshState.current + '<small> / ' + freshState.maximum + '</small>';
        }
      }
      const input = document.querySelector<HTMLInputElement>("#map-adjust");
      if (input) { input.value = ""; input.focus(); }
    } catch (error) {
      console.error("Monster Codex: quick health adjustment failed.", error);
      alert(tr(language, "failed"));
    }
  }
  document.querySelector("#map-close")?.addEventListener("click", () => { void OBR.popover.close(EXTENSION_ID + "/token-popover/" + itemId); });
  document.querySelector("#map-full-sheet")?.addEventListener("click", () => { void openFullSheet(itemId); });
  document.querySelectorAll<HTMLButtonElement>("[data-delta]").forEach((button) => {
    button.addEventListener("click", () => { void apply(Number(button.dataset.delta)); });
  });
  const adjust = document.querySelector<HTMLInputElement>("#map-adjust");
  const applyButton = document.querySelector("#map-apply-adjust");
  applyButton?.addEventListener("click", () => { if (adjust) void apply(Number(adjust.value)); });
  adjust?.addEventListener("keydown", (event) => {
    if (event.key === "Enter") { event.preventDefault(); void apply(Number(adjust.value)); }
  });
}

async function saveEncounterAdjustment(encounterId: string, instanceId: string, delta: number): Promise<void> {
  const metadata = await OBR.scene.getMetadata();
  const data = normalizeScene(metadata[SCENE_KEY]);
  const encounter = data.encounters.find((item) => item.id === encounterId);
  if (!encounter) throw new Error("Encounter not found");
  for (const entry of encounter.entries) {
    const instance = entry.instances.find((item) => item.id === instanceId);
    if (!instance) continue;
    const resource = healthResource(entry.template);
    if (!resource) throw new Error("Health resource missing");
    const state = normalizeState(resource, instance.resourceState?.[resource.id]);
    state.current = Math.max(0, Math.min(state.maximum || Number.MAX_SAFE_INTEGER, state.current + delta));
    instance.resourceState = instance.resourceState || {};
    instance.resourceState[resource.id] = state;
    await OBR.scene.setMetadata({ [SCENE_KEY]:data });
    await syncMapHealthHud();
    return;
  }
  throw new Error("Instance not found");
}

export async function renderMapCombatBoard(language: Language, app: HTMLDivElement): Promise<void> {
  if (!OBR.isReady || !(await OBR.scene.isReady())) { app.innerHTML = '<main class="map-board"><p>' + tr(language, "noScene") + '</p></main>'; return; }
  if (await OBR.player.getRole() !== "GM") { app.innerHTML = '<main class="map-board"><p>' + tr(language, "gmOnly") + '</p></main>'; return; }
  let data = normalizeScene(await OBR.scene.getMetadata().then((metadata) => metadata[SCENE_KEY]));
  const encounter = data.encounters.find((item) => item.id === data.activeEncounterId && item.status === "active");
  if (!encounter) {
    app.innerHTML = '<main class="map-board"><header><h1>' + tr(language, "board") + '</h1><button id="board-close">×</button></header><div class="map-board-empty"><h2>' + tr(language, "noActive") + '</h2><p>' + tr(language, "noActiveHelp") + '</p></div></main>';
    document.querySelector("#board-close")?.addEventListener("click", () => { void OBR.popover.close(BOARD_POPOVER_ID); });
    return;
  }
  const rows = encounter.entries.flatMap((entry) => entry.instances.map((instance, index) => ({ entry, instance, index })));
  const markup = rows.length ? rows.map(({ entry, instance, index }) => {
    const resource = healthResource(entry.template);
    const state = resource ? normalizeState(resource, instance.resourceState?.[resource.id]) : null;
    const connected = Boolean(instance.tokenId);
    return '<article class="map-board-card element-' + elementalTheme(entry.template) + '" data-element="' + elementalTheme(entry.template) + '">' +
      '<div class="map-board-card-header">' + portrait(entry.template) + '<div><strong>' + esc(entry.template.name) + '</strong><small>' + tr(language, "instances") + ' ' + (index + 1) + (connected ? "" : ' · ' + tr(language, "unlinked")) + '</small></div></div>' +
      (resource && state ? '<div class="map-board-hp"><div><span>' + esc(resource.name) + '</span><strong>' + state.current + ' / ' + state.maximum + '</strong></div><div class="map-hp-track"><span style="width:' + percent(state.current, state.maximum) + '%;background:' + healthColor(state.current, state.maximum) + '"></span></div></div><div class="map-board-adjust"><button data-board-delta="-1" data-instance="' + esc(instance.id) + '">−1</button><input type="number" data-board-adjust="' + esc(instance.id) + '" placeholder="-5"/><button data-board-apply="' + esc(instance.id) + '">' + tr(language, "apply") + '</button><button data-board-delta="1" data-instance="' + esc(instance.id) + '">+1</button></div>' : '<p class="map-no-health">' + tr(language, "noHealth") + '</p>') +
      '<button type="button" class="map-board-sheet" data-open-token="' + esc(instance.tokenId || "") + '" ' + (!instance.tokenId ? "disabled" : "") + '>' + tr(language, "fullSheet") + '</button></article>';
  }).join("") : '<div class="map-board-empty"><p>' + tr(language, "noInstances") + '</p></div>';
  app.innerHTML = '<main class="map-board"><header class="map-board-header"><div><h1>' + tr(language, "board") + '</h1><p>' + esc(encounter.name) + '</p></div><button id="board-close" title="' + tr(language, "close") + '">×</button></header><div class="map-board-list"><div class="map-board-section-title">' + tr(language, "instances") + '<span>' + rows.length + '</span></div>' + markup + '</div></main>';

  document.querySelector("#board-close")?.addEventListener("click", () => { void OBR.popover.close(BOARD_POPOVER_ID); });
  document.querySelectorAll<HTMLButtonElement>("[data-board-delta]").forEach((button) => {
    button.addEventListener("click", () => {
      const instanceId = button.dataset.instance || "";
      const delta = Number(button.dataset.boardDelta);
      void saveEncounterAdjustment(encounter.id, instanceId, delta).then(() => renderMapCombatBoard(language, app)).catch(() => alert(tr(language, "failed")));
    });
  });
  document.querySelectorAll<HTMLButtonElement>("[data-board-apply]").forEach((button) => {
    button.addEventListener("click", () => {
      const instanceId = button.dataset.boardApply || "";
      const input = document.querySelector<HTMLInputElement>('[data-board-adjust="' + CSS.escape(instanceId) + '"]');
      void saveEncounterAdjustment(encounter.id, instanceId, Number(input?.value || 0)).then(() => renderMapCombatBoard(language, app)).catch(() => alert(tr(language, "failed")));
    });
  });
  document.querySelectorAll<HTMLInputElement>("[data-board-adjust]").forEach((input) => {
    input.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      const instanceId = input.dataset.boardAdjust || "";
      void saveEncounterAdjustment(encounter.id, instanceId, Number(input.value)).then(() => renderMapCombatBoard(language, app)).catch(() => alert(tr(language, "failed")));
    });
  });
  document.querySelectorAll<HTMLButtonElement>("[data-open-token]").forEach((button) => {
    button.addEventListener("click", () => { const tokenId = button.dataset.openToken || ""; if (tokenId) void openFullSheet(tokenId); });
  });
}

export async function setupMapCombatAction(language: Language): Promise<void> {
  if (!OBR.isReady) return;
  try {
    await OBR.tool.removeAction(BOARD_ACTION_ID).catch(() => undefined);
    await OBR.tool.createAction({
      id:BOARD_ACTION_ID,
      icons:[{ icon:new URL("monster-codex-mark.svg", window.location.href).toString(), label:tr(language, "board"), filter:{ roles:["GM"] } }],
      onClick:async function (_context, elementId) {
        await OBR.popover.open({
          id:BOARD_POPOVER_ID,
          url:urlFor("map-board"),
          width:390,
          height:650,
          anchorElementId:elementId,
          anchorOrigin:{ horizontal:"RIGHT", vertical:"TOP" },
          transformOrigin:{ horizontal:"LEFT", vertical:"TOP" },
          hidePaper:true
        });
      }
    });
  } catch (error) {
    console.warn("Monster Codex: combat board action could not be created.", error);
  }
}
