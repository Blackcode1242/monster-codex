import OBR from "@owlbear-rodeo/sdk";
import { barMarkup as bar, clockMarkup, symbolFor, sheetAppearanceVariables } from "./ui";
import { normalizeDamageDefense, resolveDamage, damageTypeOptions, type DamageDefenseProfile } from "./rules";
import { executeAbility, applyCondition, removeCondition, normalizeActiveConditions, evaluateCalculatedValue, conditionIncomingDamageModifier, type ActiveCondition, type ConditionDefinition } from "./rules-engine";
import { rollDice, formatDiceRoll } from "./dice";

type Language = "pt" | "es" | "en";
type ResourceKind = "bar" | "number" | "text" | "toggle" | "list" | "clock" | "charges" | "countdown" | "dicePool" | "calculated" | "state";
type Resource = { id: string; name: string; kind: ResourceKind; current: number; maximum: number; value: string; enabled: boolean; isHealth?: boolean; formula?:string; options?:string[]; roundDecrement?:number; diceSides?:number };
type Ability = { id: string; name: string; description: string; mode?: "info" | "resource" | "roll" | "effect"; resourceId?: string; cost?: number; rollFormula?: string; rollOutput?:"sum"|"individual"; rollBonus?:number; effectTarget?:"resource"|"temporaryHp"|"damageReduction"|"condition"; effectResourceId?:string; effectOperation?:"add"|"set"|"toggle"; effectValue?:number; conditionId?:string; effectDurationRounds?:number; trigger?:"manual"|"roundStart"|"roundEnd"; target?:"self"|"selected"|"all"; actionType?:"action"|"bonus"|"reaction"|"free" };
type Creature = { id: string; name: string; system: string; category: string; description: string; imageUrl?: string; element?: string; sheetPreset?: string; appearance?: { symbol?: string; accentColor?: string; font?: string; border?: string; background?: string }; damageReduction?: { enabled?: boolean; value?: number }; damageDefense?: DamageDefenseProfile; resources: Resource[]; attributes?: Array<{ id: string; label: string; value: string }>; abilities: Ability[]; conditions:ConditionDefinition[] };
type ResourceState = { current: number; maximum: number; value: string; enabled: boolean };
type EncounterInstance = { id: string; tokenId?: string; resourceState?: Record<string, ResourceState>; abilityUses?: Record<string, number>; activeConditions?:ActiveCondition[]; temporaryHp?: number; damageReduction?: number };
type EncounterEntry = { id: string; template: Creature; quantity: number; instances: EncounterInstance[] };
type Encounter = { id: string; name: string; status: "prepared" | "active" | "paused"; round?:number; entries: EncounterEntry[] };
type SceneData = { schemaVersion: number; activeEncounterId: string | null; encounters: Encounter[] };
type LinkedToken = { item: Record<string, unknown>; creature: Creature; state: Record<string, ResourceState>; encounterId?: string; instanceId?: string; abilityUses: Record<string, number>; activeConditions:ActiveCondition[]; round:number; temporaryHp: number; damageReduction: number };
type Draft = { state: Record<string, ResourceState>; abilityUses: Record<string, number>; activeConditions:ActiveCondition[]; temporaryHp: number; damageReduction: number };

const EXTENSION_ID = "com.blackcode1242.monster-codex";
const INSTANCE_KEY = EXTENSION_ID + "/instance";
const SCENE_KEY = EXTENSION_ID + "/encounters";
const LEGACY_BOARD_ACTION_ID = EXTENSION_ID + "/combat-board";
const LEGACY_BOARD_POPOVER_ID = EXTENSION_ID + "/combat-board-popover";

const copy: Record<Language, Record<string, string>> = {
  pt: {
    close:"Fechar", damage:"Dano / cura", apply:"Aplicar", noHealth:"Nenhuma barra de vida definida nesta ficha.", damageReduction:"Redução fixa", damageType:"Tipo de dano", resistances:"Resistências", vulnerabilities:"Vulnerabilidades", immunities:"Imunidades",
    linkTitle:"Vincular criatura a este token", chooseCreature:"Escolha uma ficha da biblioteca", linkToken:"Vincular ficha", noLibrary:"Sua biblioteca está vazia. Cadastre uma criatura antes de vincular.", linkSuccess:"Ficha vinculada ao token.",
    notFound:"Não foi possível encontrar esta criatura vinculada.", noScene:"Abra uma cena do Owlbear para usar os controles do mapa.",
    gmOnly:"Os controles de combate são exclusivos do Mestre.", failed:"Não foi possível salvar a alteração.",
    resources:"Recursos", abilities:"Habilidades", passive:"Passiva", manual:"Manual", spend:"Consome recurso",
    insufficient:"Recurso insuficiente.", fullSheet:"Ficha completa", use:"Usar", uses:"usos",
    blood:"Sangue", death:"Morte", knowledge:"Conhecimento", energy:"Energia", custom:"Customizável", on:"Ligado", off:"Desligado",
    hint:"− dano · + cura", vitality:"Vitalidade", noText:"escreva aqui…", temporaryHp:"Vida temporária", setTemporaryHp:"Definir"
  },
  es: {
    close:"Cerrar", damage:"Daño / curación", apply:"Aplicar", noHealth:"No hay una barra de vida definida en esta ficha.", damageReduction:"Reducción fija", damageType:"Tipo de daño", resistances:"Resistencias", vulnerabilities:"Vulnerabilidades", immunities:"Inmunidades",
    linkTitle:"Vincular criatura a este token", chooseCreature:"Elige una ficha de la biblioteca", linkToken:"Vincular ficha", noLibrary:"Tu biblioteca está vacía. Registra una criatura antes de vincularla.", linkSuccess:"Ficha vinculada al token.",
    notFound:"No se pudo encontrar esta criatura vinculada.", noScene:"Abre una escena de Owlbear para usar los controles del mapa.",
    gmOnly:"Los controles de combate son exclusivos del Director.", failed:"No se pudo guardar el cambio.",
    resources:"Recursos", abilities:"Habilidades", passive:"Pasiva", manual:"Manual", spend:"Consume recurso",
    insufficient:"Recurso insuficiente.", fullSheet:"Ficha completa", use:"Usar", uses:"usos",
    blood:"Sangre", death:"Muerte", knowledge:"Conocimiento", energy:"Energía", custom:"Personalizable", on:"Activado", off:"Desactivado",
    hint:"− daño · + curación", vitality:"Vitalidad", noText:"escribe aquí…", temporaryHp:"Vida temporal", setTemporaryHp:"Definir"
  },
  en: {
    close:"Close", damage:"Damage / healing", apply:"Apply", noHealth:"No health bar has been configured for this sheet.", damageReduction:"Flat reduction", damageType:"Damage type", resistances:"Resistances", vulnerabilities:"Vulnerabilities", immunities:"Immunities",
    linkTitle:"Link a creature to this token", chooseCreature:"Choose a sheet from your library", linkToken:"Link sheet", noLibrary:"Your library is empty. Create a creature before linking it.", linkSuccess:"Sheet linked to token.",
    notFound:"Could not find this linked creature.", noScene:"Open an Owlbear scene to use map controls.",
    gmOnly:"Combat controls are Game Master only.", failed:"Could not save the change.",
    resources:"Resources", abilities:"Abilities", passive:"Passive", manual:"Manual", spend:"Spends resource",
    insufficient:"Not enough resource.", fullSheet:"Full sheet", use:"Use", uses:"uses",
    blood:"Blood", death:"Death", knowledge:"Knowledge", energy:"Energy", custom:"Customizable", on:"On", off:"Off",
    hint:"− damage · + healing", vitality:"Vitality", noText:"type here…", temporaryHp:"Temporary HP", setTemporaryHp:"Set"
  }
};

function tr(language: Language, key: string): string { return copy[language][key] || copy.pt[key] || key; }
function obj(value: unknown): Record<string, unknown> { return typeof value === "object" && value !== null ? value as Record<string, unknown> : {}; }
function esc(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[char] || char);
}
function number(value: unknown, fallback = 0): number { const n = Number(value); return Number.isFinite(n) ? Math.max(0, n) : fallback; }
function normalizeScene(raw: unknown): SceneData {
  const value = obj(raw);
  return {
    schemaVersion:1,
    activeEncounterId:typeof value.activeEncounterId === "string" ? value.activeEncounterId : null,
    encounters:Array.isArray(value.encounters) ? value.encounters as Encounter[] : []
  };
}
function normalizeCreature(raw: unknown): Creature {
  const value = obj(raw);
  const phases = Array.isArray(value.phases) ? value.phases.map(obj) : [];
  const unique = <T extends { id:string }>(items:T[]):T[] => Array.from(new Map(items.map((item) => [item.id,item])).values());
  return Object.assign({}, value, {
    attributes:unique((Array.isArray(value.attributes) ? value.attributes : []).concat(phases.flatMap((phase) => Array.isArray(phase.attributes) ? phase.attributes : [])) as Array<{id:string;label:string;value:string}>),
    resources:unique((Array.isArray(value.resources) ? value.resources : []).concat(phases.flatMap((phase) => Array.isArray(phase.resources) ? phase.resources : [])) as Resource[]),
    abilities:unique((Array.isArray(value.abilities) ? value.abilities : []).concat(phases.flatMap((phase) => Array.isArray(phase.abilities) ? phase.abilities : [])) as Ability[]),
    conditions:Array.isArray(value.conditions) ? value.conditions : []
  }) as unknown as Creature;
}
function healthResource(creature: Creature): Resource | null {
  const resources = Array.isArray(creature.resources) ? creature.resources : [];
  return resources.find((r) => r.isHealth && r.kind === "bar")
    || resources.find((r) => r.kind === "bar" && /^(pv|hp|vida|vitalidade|pontos?\s+de\s+vida|health)$/i.test(r.name.trim()))
    || resources.find((r) => r.kind === "bar")
    || null;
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
function usesOf(raw: unknown): Record<string, number> {
  const source = obj(raw); const result: Record<string, number> = {};
  Object.keys(source).forEach((key) => { result[key] = number(source[key]); });
  return result;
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
      if (instance && encounter) return {
        item, creature:normalizeCreature(entry.template), state:instance.resourceState || {},
        encounterId:encounter.id, instanceId:instance.id, abilityUses:usesOf(instance.abilityUses),
        activeConditions:normalizeActiveConditions(instance.activeConditions), round:Math.max(1, encounter.round || 1),
        temporaryHp:number(instance.temporaryHp), damageReduction:number(instance.damageReduction ?? (entry.template.damageReduction?.enabled ? entry.template.damageReduction.value : 0))
      };
    }
    return null;
  }
  if (!raw.template || typeof raw.template !== "object") return null;
  const creature = normalizeCreature(raw.template);
  return {
    item, creature, state:obj(raw.resourceState) as Record<string, ResourceState>,
    abilityUses:usesOf(raw.abilityUses), activeConditions:normalizeActiveConditions(raw.activeConditions), round:1,
    temporaryHp:number(raw.temporaryHp), damageReduction:number(raw.damageReduction ?? (creature.damageReduction?.enabled ? creature.damageReduction.value : 0))
  };
}

/** Applies a change to the linked creature, wherever its state lives (encounter instance or the token itself). */
async function mutateLinked(itemId: string, change: (draft: Draft, creature: Creature, round:number) => void): Promise<void> {
  const linked = await getLinkedToken(itemId);
  if (!linked) throw new Error("Linked creature was not found");
  if (linked.encounterId && linked.instanceId) {
    const metadata = await OBR.scene.getMetadata();
    const data = normalizeScene(metadata[SCENE_KEY]);
    const encounter = data.encounters.find((candidate) => candidate.id === linked.encounterId);
    if (!encounter) throw new Error("Encounter was not found");
    let target: EncounterInstance | null = null;
    let template: Creature = linked.creature;
    for (const entry of encounter.entries) {
      const instance = entry.instances.find((candidate) => candidate.id === linked.instanceId);
      if (instance) { target = instance; template = normalizeCreature(entry.template); break; }
    }
    if (!target) throw new Error("Encounter instance was not found");
    const draft: Draft = {
      state:Object.assign({}, target.resourceState || {}), abilityUses:usesOf(target.abilityUses),
      activeConditions:normalizeActiveConditions(target.activeConditions), temporaryHp:number(target.temporaryHp),
      damageReduction:number(target.damageReduction ?? (template.damageReduction?.enabled ? template.damageReduction.value : 0))
    };
    change(draft, template, Math.max(1, encounter.round || 1));
    target.resourceState = draft.state;
    target.abilityUses = draft.abilityUses;
    target.activeConditions = draft.activeConditions;
    target.temporaryHp = draft.temporaryHp;
    target.damageReduction = draft.damageReduction;
    await OBR.scene.setMetadata({ [SCENE_KEY]:data });
  } else {
    const found = await OBR.scene.items.getItems([itemId]);
    const token = found[0];
    if (!token) throw new Error("Token was not found");
    await OBR.scene.items.updateItems([token], (drafts) => {
      for (const target of drafts) {
        const raw = obj(target.metadata[INSTANCE_KEY]);
        const template = normalizeCreature(raw.template || linked.creature);
        const draft: Draft = {
          state:Object.assign({}, obj(raw.resourceState)) as Record<string, ResourceState>,
          abilityUses:usesOf(raw.abilityUses), activeConditions:normalizeActiveConditions(raw.activeConditions),
          temporaryHp:number(raw.temporaryHp), damageReduction:number(raw.damageReduction ?? (template.damageReduction?.enabled ? template.damageReduction.value : 0))
        };
        change(draft, template, 1);
        target.metadata[INSTANCE_KEY] = Object.assign({}, raw, {
          resourceState:draft.state, abilityUses:draft.abilityUses, activeConditions:draft.activeConditions,
          temporaryHp:draft.temporaryHp, damageReduction:draft.damageReduction
        });
      }
    });
  }
}

function elementalTheme(creature: Creature): "blood" | "death" | "knowledge" | "energy" | "custom" {
  if (creature.element === "blood" || creature.element === "death" || creature.element === "knowledge" || creature.element === "energy" || creature.element === "custom") return creature.element;
  if (creature.sheetPreset === "field") return "blood";
  if (creature.sheetPreset === "minimal") return "death";
  return "knowledge";
}
function portrait(creature: Creature): string {
  const theme = elementalTheme(creature);
  const glyph = theme === "custom" ? (creature.appearance?.symbol || "✧") : symbolFor(theme);
  const inner = creature.imageUrl
    ? '<img src="' + esc(creature.imageUrl) + '" alt=""/>'
    : '<span class="mc-portrait-glyph">' + esc(glyph) + '</span>';
  return '<div class="mc-portrait">' + inner + '<i class="mc-portrait-gem">' + esc(glyph) + '</i></div>';
}
function resourceRow(
  language: Language,
  resource: Resource,
  state: ResourceState,
  resources: Resource[],
  states: Record<string, ResourceState>,
  attributes: Array<{id:string;label:string;value:string}>
): string {
  const id = esc(resource.id);
  if (resource.kind === "bar") {
    return '<div class="mc-res"><button type="button" class="mc-step" data-act="step" data-res="' + id + '" data-step="-1" aria-label="−1">−</button>' + bar(resource.name, state.current, state.maximum, true) + '<button type="button" class="mc-step" data-act="step" data-res="' + id + '" data-step="1" aria-label="+1">+</button></div>';
  }
  if (resource.kind === "clock") {
    return '<div class="mc-res"><button type="button" class="mc-step" data-act="step" data-res="' + id + '" data-step="-1" aria-label="−1">−</button>' + clockMarkup(resource.name, state.current, state.maximum, true) + '<button type="button" class="mc-step" data-act="step" data-res="' + id + '" data-step="1" aria-label="+1">+</button></div>';
  }
  if (resource.kind === "charges" || resource.kind === "countdown" || resource.kind === "dicePool") {
    return '<div class="mc-res is-number"><span class="mc-res-name">' + esc(resource.name) + (resource.kind === "dicePool" ? ' · d' + (resource.diceSides || 6) : "") + '</span><div class="mc-res-control"><button type="button" class="mc-step" data-act="step" data-res="' + id + '" data-step="-1">−</button><strong>' + state.current + ' / ' + state.maximum + '</strong><button type="button" class="mc-step" data-act="step" data-res="' + id + '" data-step="1">+</button>' + (resource.kind === "dicePool" ? '<button type="button" class="mc-use" data-act="roll-pool" data-res="' + id + '">🎲</button>' : "") + '</div><output data-pool-output="' + id + '"></output></div>';
  }
  if (resource.kind === "number") {
    return '<div class="mc-res is-number"><span class="mc-res-name">' + esc(resource.name) + '</span><div class="mc-res-control"><button type="button" class="mc-step" data-act="step" data-res="' + id + '" data-step="-1">−</button><strong>' + esc(state.value || "0") + '</strong><button type="button" class="mc-step" data-act="step" data-res="' + id + '" data-step="1">+</button></div></div>';
  }
  if (resource.kind === "toggle") {
    return '<div class="mc-res is-toggle"><span class="mc-res-name">' + esc(resource.name) + '</span><button type="button" class="mc-switch' + (state.enabled ? " is-on" : "") + '" data-act="toggle" data-res="' + id + '" role="switch" aria-checked="' + (state.enabled ? "true" : "false") + '"><i></i><span>' + tr(language, state.enabled ? "on" : "off") + '</span></button></div>';
  }
  if (resource.kind === "state") {
    return '<div class="mc-res is-state"><span class="mc-res-name">' + esc(resource.name) + '</span><select data-res-select="' + id + '">' + (resource.options || []).map((option) => '<option value="' + esc(option) + '" ' + (state.value === option ? "selected" : "") + '>' + esc(option) + '</option>').join("") + '</select></div>';
  }
  if (resource.kind === "calculated") {
    const value = evaluateCalculatedValue(resource.formula || "", resources, states, attributes);
    return '<div class="mc-res is-calculated"><span class="mc-res-name">' + esc(resource.name) + '</span><strong>' + (value === null ? "—" : String(value)) + '</strong></div>';
  }
  if (resource.kind === "list") return '<div class="mc-res is-text"><span class="mc-res-name">' + esc(resource.name) + '</span><textarea rows="3" data-res-text="' + id + '" placeholder="' + tr(language, "noText") + '">' + esc(state.value) + '</textarea></div>';
  return '<div class="mc-res is-text"><span class="mc-res-name">' + esc(resource.name) + '</span><input type="text" data-res-text="' + id + '" value="' + esc(state.value) + '" placeholder="' + tr(language, "noText") + '"/></div>';
}

function abilityRow(language: Language, ability: Ability, linked: LinkedToken, resources: Resource[]): string {
  const uses = linked.abilityUses[ability.id] || 0;
  const trigger = ability.trigger || "manual";
  let badge = trigger === "roundStart" ? tr(language, "roundStart") : trigger === "roundEnd" ? tr(language, "roundEnd") : tr(language, "manual");
  if (ability.resourceId) {
    const resource = resources.find((item) => item.id === ability.resourceId);
    badge += resource ? " · " + number(ability.cost) + " " + esc(resource.name) : "";
  }
  const action = ability.mode && ability.mode !== "info" && trigger === "manual"
    ? '<button type="button" class="mc-use" data-act="use" data-ability="' + esc(ability.id) + '">' + tr(language, "use") + (uses ? ' · ' + uses : "") + '</button>'
    : "";
  return '<details class="mc-ability"><summary><span class="mc-ability-name">' + esc(ability.name) + '</span><em>' + badge + '</em></summary>' +
    (ability.description ? '<p>' + esc(ability.description) + '</p>' : "") + action + '<output class="mc-action-output" data-action-output="' + esc(ability.id) + '"></output></details>';
}

function conditionBlock(language:Language, linked:LinkedToken):string {
  const available = linked.creature.conditions || [];
  const active = linked.activeConditions || [];
  const chips = active.map((condition) =>
    '<span class="condition-chip"><i>' + esc(condition.icon) + '</i>' + esc(condition.name) +
    (condition.stacks > 1 ? ' ×' + condition.stacks : "") +
    (condition.remainingRounds !== null ? ' · ' + condition.remainingRounds + ' ' + tr(language, "roundsShort") : "") +
    '<button type="button" data-act="remove-condition" data-condition="' + esc(condition.id) + '" aria-label="' + tr(language, "removeCondition") + '">×</button></span>'
  ).join("");
  const select = available.length
    ? '<div class="mc-condition-add"><select id="mc-condition-choice">' + available.map((condition) => '<option value="' + esc(condition.id) + '">' + esc(condition.icon + " " + condition.name) + '</option>').join("") + '</select><button type="button" class="mc-use" data-act="apply-condition">' + tr(language, "applyCondition") + '</button></div>'
    : "";
  return '<section class="mc-rule-section"><h3>' + tr(language, "activeConditions") + '</h3>' +
    (chips ? '<div class="condition-chip-list">' + chips + '</div>' : '<p class="mc-message">' + tr(language, "noActiveConditions") + '</p>') + select + '<output id="mc-condition-feedback"></output></section>';
}

function newInstanceId(): string { return crypto.randomUUID ? crypto.randomUUID() : "mc-" + Date.now() + Math.random().toString(36).slice(2); }
function initialResourceState(creature: Creature): Record<string, ResourceState> {
  const state: Record<string, ResourceState> = {};
  (creature.resources || []).forEach((resource) => {
    state[resource.id] = { current:resource.current, maximum:resource.maximum, value:resource.value || "", enabled:Boolean(resource.enabled) };
  });
  return state;
}

export async function renderMapTokenPopover(itemId: string, language: Language, app: HTMLDivElement, library: Creature[] = []): Promise<void> {
  if (!OBR.isReady || !(await OBR.scene.isReady())) { app.innerHTML = '<main class="mc-card"><p class="mc-message">' + tr(language, "noScene") + '</p></main>'; return; }
  if (await OBR.player.getRole() !== "GM") { app.innerHTML = '<main class="mc-card"><p class="mc-message">' + tr(language, "gmOnly") + '</p></main>'; return; }

  let flash = "";
  let openAbilities = new Set<string>();

  async function paint(): Promise<void> {
    const linked = await getLinkedToken(itemId);
    if (!linked) {
      const found = await OBR.scene.items.getItems([itemId]);
      const token = found[0] as unknown as Record<string, unknown> | undefined;
      if (!token || token.layer !== "CHARACTER") {
        app.innerHTML = '<main class="mc-card"><p class="mc-message">' + tr(language, "notFound") + '</p></main>';
        return;
      }
      const options = library.map((creature) => '<option value="' + esc(creature.id) + '">' + esc(creature.name) + (creature.system ? ' · ' + esc(creature.system) : '') + '</option>').join("");
      app.innerHTML = '<main class="mc-card mc-link-card"><header class="mc-head"><div class="mc-title"><span class="mc-element-tag">MONSTER CODEX</span><h1 class="mc-name">' + esc(String(token.name || "Token")) + '</h1><p>' + tr(language, "linkTitle") + '</p></div></header>' +
        (library.length
          ? '<label class="mc-link-field"><span>' + tr(language, "chooseCreature") + '</span><select id="mc-creature-choice"><option value="">—</option>' + options + '</select></label><button type="button" class="mc-link-button" data-act="link">' + tr(language, "linkToken") + '</button>'
          : '<p class="mc-message">' + tr(language, "noLibrary") + '</p>') + '</main>';
      return;
    }
    const creature = linked.creature;
    const theme = elementalTheme(creature);
    const resources = creature.resources || [];
    const attributes = creature.attributes || [];
    const abilities = creature.abilities || [];
    const health = healthResource(creature);
    const healthState = health ? normalizeState(health, linked.state[health.id]) : null;
    const temporaryHp = number(linked.temporaryHp);
    const damageReduction = number(linked.damageReduction);
    const others = resources.filter((item) => !health || item.id !== health.id);
    const subtitle = [creature.system, creature.category].filter(Boolean).join(" · ");

    const vitals = health && healthState
      ? '<section class="mc-vitals' + (flash ? " is-" + flash : "") + '">' + bar(health.name, healthState.current, healthState.maximum) +
        '<div class="mc-temp-hp"><div class="mc-temp-hp-label"><span>' + tr(language, "temporaryHp") + '</span><strong>+' + temporaryHp + '</strong></div><div class="mc-temp-hp-controls"><input id="mc-temporary-hp" type="number" min="0" step="1" value="' + temporaryHp + '" aria-label="' + tr(language, "temporaryHp") + '"/><button type="button" data-act="set-temp">' + tr(language, "setTemporaryHp") + '</button></div></div>' +
        '<div class="mc-damage-reduction"><span>' + tr(language, "damageReduction") + '</span><strong>' + damageReduction + '</strong></div>' +
        ((creature.damageDefense && (creature.damageDefense.resistances?.length || creature.damageDefense.vulnerabilities?.length || creature.damageDefense.immunities?.length))
          ? '<div class="mc-defense-summary">' + (creature.damageDefense.resistances?.length ? '<span><b>' + tr(language, "resistances") + ':</b> ' + esc(creature.damageDefense.resistances.join(", ")) + '</span>' : '') + (creature.damageDefense.vulnerabilities?.length ? '<span><b>' + tr(language, "vulnerabilities") + ':</b> ' + esc(creature.damageDefense.vulnerabilities.join(", ")) + '</span>' : '') + (creature.damageDefense.immunities?.length ? '<span><b>' + tr(language, "immunities") + ':</b> ' + esc(creature.damageDefense.immunities.join(", ")) + '</span>' : '') + '</div>' : '') +
        '<div class="mc-adjust"><div class="mc-chips mc-chips-hurt">' +
        [-10, -5, -1].map((v) => '<button type="button" data-act="delta" data-delta="' + v + '">' + String(v).replace("-", "−") + '</button>').join("") +
        '</div><input id="mc-adjust" type="number" step="1" placeholder="±" aria-label="' + tr(language, "damage") + '"/><div class="mc-chips mc-chips-heal">' +
        [1, 5, 10].map((v) => '<button type="button" data-act="delta" data-delta="' + v + '">+' + v + '</button>').join("") +
        '</div></div><div class="mc-damage-type-control"><label><span>' + tr(language, "damageType") + '</span><select id="mc-damage-type">' + damageTypeOptions(language) + '</select></label></div><p class="mc-hint"><span>' + tr(language, "hint") + '</span><button type="button" class="mc-apply" data-act="apply">' + tr(language, "apply") + ' ⏎</button></p></section>'
      : '<p class="mc-message">' + tr(language, "noHealth") + '</p>';

    const resourceBlock = others.length
      ? '<section class="mc-rule-section"><h3>' + tr(language, "resources") + '</h3><div class="mc-resource-list">' + others.map((resource) => resourceRow(language, resource, normalizeState(resource, linked.state[resource.id]), resources, linked.state, attributes || [])).join("") + '</div></section>'
      : "";
    const abilityBlock = abilities.length
      ? '<section class="mc-rule-section"><h3>' + tr(language, "abilities") + '</h3><div class="mc-ability-list">' + abilities.map((ability) => abilityRow(language, ability, linked, resources)).join("") + '</div></section>'
      : "";
    const conditions = conditionBlock(language, linked);

    app.innerHTML = '<main class="mc-card element-' + theme + (theme === "custom" ? ' sheet-customized' : '') + '"' + (theme === "custom" ? ' style="' + sheetAppearanceVariables(creature.appearance, true) + '" data-sheet-background="' + esc(creature.appearance?.background || "dark") + '"' : "") + ' data-element="' + theme + '"><div class="mc-frame"><i class="mc-corner tl"></i><i class="mc-corner tr"></i><i class="mc-corner bl"></i><i class="mc-corner br"></i>' +
      '<header class="mc-head">' + portrait(creature) + '<div class="mc-title"><span class="mc-element-tag">' + (theme === "custom" ? esc(creature.appearance?.symbol || "✧") : symbolFor(theme)) + ' ' + tr(language, theme) + '</span><h1 class="mc-name">' + esc(creature.name) + '</h1>' + (subtitle ? '<p>' + esc(subtitle) + '</p>' : "") + '</div></header>' +
      '<div class="mc-ornament"><span></span><i>' + (creature.appearance?.symbol || symbolFor(theme)) + '</i><span></span></div>' + vitals + resourceBlock + conditions + abilityBlock +
      '<footer class="mc-foot"><button type="button" class="mc-sheet-button" data-act="sheet">' + tr(language, "fullSheet") + ' ↗</button></footer></div></main>';
    app.querySelectorAll<HTMLDetailsElement>(".mc-ability").forEach((element, index) => {
      const key = String(abilities[index]?.id || index);
      if (openAbilities.has(key)) element.open = true;
      element.addEventListener("toggle", () => { if (element.open) openAbilities.add(key); else openAbilities.delete(key); });
    });
    flash = "";
  }

  async function run(change: (draft: Draft, creature: Creature, round:number) => void, kind = ""): Promise<void> {
    try { await mutateLinked(itemId, change); flash = kind; await paint(); }
    catch (error) { console.error("Monster Codex: quick change failed.", error); alert(tr(language, "failed")); }
  }
  function adjustHealth(delta: number, applyReduction = false, damageType = ""): Promise<void> {
    if (!Number.isFinite(delta) || delta === 0) return Promise.resolve();
    return run((draft, creature) => {
      const resource = healthResource(creature); if (!resource) return;
      const state = normalizeState(resource, draft.state[resource.id]);
      if (delta < 0) {
        const rawDamage = Math.abs(delta);
        if (applyReduction) {
          const result = resolveDamage({
            amount:Math.max(0, rawDamage - conditionIncomingDamageModifier({ activeConditions:draft.activeConditions })), damageType, defenses:normalizeDamageDefense(creature.damageDefense),
            flatReduction:number(draft.damageReduction), temporaryHp:number(draft.temporaryHp), currentHp:state.current
          });
          draft.temporaryHp = result.remainingTemporaryHp;
          state.current = result.remainingHp;
        } else {
          const adjustedDamage = Math.max(0, rawDamage - conditionIncomingDamageModifier({ activeConditions:draft.activeConditions }));
          const absorbed = Math.min(number(draft.temporaryHp), adjustedDamage);
          draft.temporaryHp = Math.max(0, number(draft.temporaryHp) - absorbed);
          state.current = Math.max(0, state.current - (adjustedDamage - absorbed));
        }
      } else {
        state.current = Math.max(0, Math.min(state.maximum || Number.MAX_SAFE_INTEGER, state.current + delta));
      }
      draft.state[resource.id] = state;
    }, delta < 0 ? "hit" : "heal").then(() => {
      const input = app.querySelector<HTMLInputElement>("#mc-adjust"); input?.focus();
    });
  }

  app.onclick = (event) => {
    const target = (event.target as HTMLElement).closest<HTMLElement>("[data-act]");
    if (!target) return;
    const act = target.dataset.act;
    if (act === "link") {
      const choice = app.querySelector<HTMLSelectElement>("#mc-creature-choice")?.value || "";
      const creature = library.find((item) => item.id === choice);
      if (!creature) return;
      void (async () => {
        try {
          const found = await OBR.scene.items.getItems([itemId]);
          const token = found[0];
          if (!token) throw new Error("Token not found");
          if (obj(token.metadata)[INSTANCE_KEY] !== undefined && !confirm("Este token já possui uma ficha vinculada. Substituir?")) return;
          const linked = {
            schemaVersion:1,
            instanceId:newInstanceId(),
            template:JSON.parse(JSON.stringify(creature)) as Creature,
            resourceState:initialResourceState(creature),
            abilityUses:{}, activeConditions:[],
            temporaryHp:0,
            damageReduction:number(creature.damageReduction?.enabled ? creature.damageReduction.value : 0)
          };
          await OBR.scene.items.updateItems([token], (drafts) => {
            for (const draft of drafts) draft.metadata[INSTANCE_KEY] = linked;
          });
          await OBR.notification.show(tr(language, "linkSuccess"), "SUCCESS");
          await paint();
        } catch (error) {
          console.error("Monster Codex: token linking failed.", error);
          await OBR.notification.show(tr(language, "failed"), "ERROR");
        }
      })();
      return;
    }
    if (act === "sheet") { void openFullSheet(itemId); return; }
    if (act === "delta") { void adjustHealth(Number(target.dataset.delta)); return; }
    if (act === "apply") { const input = app.querySelector<HTMLInputElement>("#mc-adjust"); const damageType = app.querySelector<HTMLSelectElement>("#mc-damage-type")?.value || ""; void adjustHealth(Number(input?.value || 0), true, damageType); return; }
    if (act === "set-temp") {
      const input = app.querySelector<HTMLInputElement>("#mc-temporary-hp");
      const value = number(input?.value);
      void run((draft) => { draft.temporaryHp = value; });
      return;
    }
    if (act === "apply-condition") {
      const conditionId = app.querySelector<HTMLSelectElement>("#mc-condition-choice")?.value || "";
      let feedback = "";
      void run((draft, creature, round) => {
        const condition = (creature.conditions || []).find((item) => item.id === conditionId);
        if (!condition) return;
        const runtime = { resourceState:draft.state, abilityUses:draft.abilityUses, activeConditions:draft.activeConditions, temporaryHp:draft.temporaryHp, damageReduction:draft.damageReduction };
        feedback = applyCondition(runtime, condition, round).message;
        draft.state = runtime.resourceState; draft.activeConditions = runtime.activeConditions;
      }).then(() => {
        const output = app.querySelector<HTMLOutputElement>("#mc-condition-feedback");
        if (output) output.textContent = feedback;
      });
      return;
    }
    if (act === "remove-condition") {
      const conditionId = target.dataset.condition || "";
      void run((draft) => {
        const runtime = { resourceState:draft.state, abilityUses:draft.abilityUses, activeConditions:draft.activeConditions, temporaryHp:draft.temporaryHp, damageReduction:draft.damageReduction };
        removeCondition(runtime, conditionId);
        draft.state = runtime.resourceState; draft.activeConditions = runtime.activeConditions;
      });
      return;
    }
    if (act === "roll-pool") {
      const resourceId = target.dataset.res || "";
      let result = "";
      void run((draft, creature) => {
        const resource = creature.resources.find((item) => item.id === resourceId);
        if (!resource || resource.kind !== "dicePool") return;
        const state = normalizeState(resource, draft.state[resourceId]);
        if (state.current < 1) { result = tr(language, "dicePoolEmpty"); return; }
        const roll = rollDice("1d" + (resource.diceSides || 6));
        state.current -= 1;
        draft.state[resourceId] = state;
        result = formatDiceRoll(roll, "sum");
      }, "action").then(() => {
        const output = app.querySelector<HTMLOutputElement>('[data-pool-output="' + resourceId + '"]');
        if (output) output.textContent = result;
      });
      return;
    }
    if (act === "toggle") {
      const resourceId = target.dataset.res || "";
      void run((draft, creature) => {
        const resource = creature.resources.find((item) => item.id === resourceId); if (!resource) return;
        const state = normalizeState(resource, draft.state[resourceId]); state.enabled = !state.enabled; draft.state[resourceId] = state;
      });
      return;
    }
    if (act === "step") {
      const resourceId = target.dataset.res || ""; const step = Number(target.dataset.step) || 0;
      void run((draft, creature) => {
        const resource = creature.resources.find((item) => item.id === resourceId); if (!resource) return;
        const state = normalizeState(resource, draft.state[resourceId]);
        if (["bar","clock","charges","countdown","dicePool"].includes(resource.kind)) state.current = Math.max(0, Math.min(state.maximum || Number.MAX_SAFE_INTEGER, state.current + step));
        else state.value = String(Math.max(0, number(state.value) + step));
        draft.state[resourceId] = state;
      });
      return;
    }
    if (act === "use") {
      const abilityId = target.dataset.ability || "";
      let feedback = "";
      void run((draft, creature, round) => {
        const ability = (creature.abilities || []).find((item) => item.id === abilityId); if (!ability) return;
        const runtime = { resourceState:draft.state, abilityUses:draft.abilityUses, activeConditions:draft.activeConditions, temporaryHp:draft.temporaryHp, damageReduction:draft.damageReduction };
        const result = executeAbility(ability, creature, runtime, round);
        feedback = result.message;
        draft.state = runtime.resourceState;
        draft.abilityUses = runtime.abilityUses;
        draft.activeConditions = runtime.activeConditions;
        draft.temporaryHp = number(runtime.temporaryHp);
        draft.damageReduction = number(runtime.damageReduction);
        if (result.roll && !feedback.includes(formatDiceRoll(result.roll, ability.rollOutput || "sum"))) feedback += " · " + formatDiceRoll(result.roll, ability.rollOutput || "sum");
      }, "action").then(() => {
        const output = app.querySelector<HTMLOutputElement>('[data-action-output="' + abilityId + '"]');
        if (output) output.textContent = feedback;
      });
    }
  };
  app.onkeydown = (event) => {
    const input = event.target as HTMLInputElement;
    if (input && input.id === "mc-adjust" && event.key === "Enter") { event.preventDefault(); const damageType = app.querySelector<HTMLSelectElement>("#mc-damage-type")?.value || ""; void adjustHealth(Number(input.value), true, damageType); }
    if (input && input.id === "mc-temporary-hp" && event.key === "Enter") { event.preventDefault(); app.querySelector<HTMLElement>("[data-act='set-temp']")?.click(); }
  };
  app.onchange = (event) => {
    const input = event.target as HTMLInputElement | HTMLSelectElement;
    const resourceId = input?.dataset?.resText || input?.dataset?.resSelect;
    if (!resourceId) return;
    void run((draft, creature) => {
      const resource = creature.resources.find((item) => item.id === resourceId); if (!resource) return;
      const state = normalizeState(resource, draft.state[resourceId]); state.value = input.value; draft.state[resourceId] = state;
    });
  };

  await paint();
}

/** Older builds registered a collective combat panel. It was removed in 0.6; this cleans up any leftovers. */
export async function removeLegacyCombatPanel(): Promise<void> {
  if (!OBR.isReady) return;
  try { await OBR.tool.removeAction(LEGACY_BOARD_ACTION_ID); } catch { /* action was never registered */ }
  try { await OBR.popover.close(LEGACY_BOARD_POPOVER_ID); } catch { /* popover was not open */ }
}
