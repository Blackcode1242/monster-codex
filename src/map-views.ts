import OBR from "@owlbear-rodeo/sdk";
import { barMarkup, symbolFor, sheetAppearanceVariables } from "./ui";
import { normalizeDamageDefense, resolveDamage, damageTypeOptions, type DamageDefenseProfile } from "./rules";

type Language = "pt" | "es" | "en";
type Resource = { id: string; name: string; kind: string; current: number; maximum: number; value: string; enabled: boolean; isHealth?: boolean };
type Creature = {
  id: string; name: string; system?: string; category?: string; description?: string; imageUrl?: string;
  element?: string; sheetPreset?: string; resources: Resource[];
  appearance?: { symbol?: string; accentColor?: string; font?: string; border?: string; background?: string };
  damageReduction?: { enabled?: boolean; value?: number }; damageDefense?: DamageDefenseProfile;
};
type ResourceState = { current: number; maximum: number; value: string; enabled: boolean };
type LinkedRecord = {
  itemId: string; creature: Creature; state: Record<string, ResourceState>;
  temporaryHp: number; damageReduction: number; encounterId?: string; instanceId?: string;
};
type SceneData = { activeEncounterId?: string | null; encounters?: Array<{ id: string; entries: Array<{ template: Creature; instances: Array<{ id: string; tokenId?: string; resourceState?: Record<string, ResourceState>; temporaryHp?: number; damageReduction?: number }> }> }> };

const EXTENSION_ID = "com.blackcode1242.monster-codex";
const INSTANCE_KEY = EXTENSION_ID + "/instance";
const SCENE_KEY = EXTENSION_ID + "/encounters";

const copy: Record<Language, Record<string, string>> = {
  pt: {
    close:"Fechar", damage:"Dano / cura", apply:"Aplicar", noHealth:"Nenhuma barra de PV foi definida nesta ficha.",
    linkTitle:"Vincular criatura a este token", chooseCreature:"Escolha uma ficha da biblioteca", linkToken:"Vincular ficha",
    noLibrary:"A biblioteca está vazia. Cadastre uma criatura antes de vincular.", linkSuccess:"Ficha vinculada ao token.",
    notFound:"Não foi possível encontrar esta criatura vinculada.", noScene:"Abra uma cena do Owlbear para usar os controles do mapa.",
    gmOnly:"O Controle Rápido está disponível apenas para o Mestre.", failed:"Não foi possível salvar a alteração.",
    fullSheet:"Ficha completa", hint:"− dano · + cura", damageType:"Tipo de dano", masterOnly:"Somente o Mestre pode acessar as fichas e a biblioteca.",
    blood:"Sangue", death:"Morte", knowledge:"Conhecimento", energy:"Energia", custom:"Personalizável"
  },
  es: {
    close:"Cerrar", damage:"Daño / curación", apply:"Aplicar", noHealth:"Esta ficha no tiene una barra de PV.",
    linkTitle:"Vincular criatura a este token", chooseCreature:"Elige una ficha de la biblioteca", linkToken:"Vincular ficha",
    noLibrary:"La biblioteca está vacía. Registra una criatura antes de vincular.", linkSuccess:"Ficha vinculada al token.",
    notFound:"No se pudo encontrar esta criatura vinculada.", noScene:"Abre una escena de Owlbear para usar los controles del mapa.",
    gmOnly:"El Control Rápido está disponible solo para el Director.", failed:"No se pudo guardar el cambio.",
    fullSheet:"Ficha completa", hint:"− daño · + curación", damageType:"Tipo de daño", masterOnly:"Solo el Director puede acceder a las fichas y la biblioteca.",
    blood:"Sangre", death:"Muerte", knowledge:"Conocimiento", energy:"Energía", custom:"Personalizable"
  },
  en: {
    close:"Close", damage:"Damage / healing", apply:"Apply", noHealth:"No HP bar is configured for this sheet.",
    linkTitle:"Link creature to this token", chooseCreature:"Choose a sheet from the library", linkToken:"Link sheet",
    noLibrary:"The library is empty. Create a creature before linking.", linkSuccess:"Sheet linked to token.",
    notFound:"Could not find this linked creature.", noScene:"Open an Owlbear scene to use map controls.",
    gmOnly:"Quick Control is available to the Game Master only.", failed:"Could not save the change.",
    fullSheet:"Full sheet", hint:"− damage · + healing", damageType:"Damage type", masterOnly:"Only the Game Master can access sheets and the library.",
    blood:"Blood", death:"Death", knowledge:"Knowledge", energy:"Energy", custom:"Customizable"
  }
};

function tr(language: Language, key: string): string { return copy[language][key] || copy.pt[key] || key; }
function obj(value: unknown): Record<string, unknown> { return typeof value === "object" && value !== null ? value as Record<string, unknown> : {}; }
function esc(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[char] || char);
}
function number(value: unknown, fallback = 0): number { const parsed = Number(value); return Number.isFinite(parsed) ? Math.max(0, parsed) : fallback; }
function urlFor(mode: string, itemId?: string): string {
  const url = new URL(window.location.href); url.search = ""; url.hash = "";
  url.searchParams.set("mode", mode); if (itemId) url.searchParams.set("itemId", itemId);
  return url.toString();
}
function openFullSheet(itemId: string): Promise<void> {
  return OBR.modal.open({ id:EXTENSION_ID + "/instance-sheet", url:urlFor("instance", itemId), width:580, height:760 });
}
function normalizeCreature(raw: unknown): Creature {
  const source = obj(raw);
  const phases = Array.isArray(source.phases) ? source.phases.map(obj) : [];
  const resources = [...(Array.isArray(source.resources) ? source.resources as Resource[] : []), ...phases.flatMap((phase) => Array.isArray(phase.resources) ? phase.resources as Resource[] : [])];
  const unique = Array.from(new Map(resources.filter((resource) => resource && typeof resource.id === "string").map((resource) => [resource.id, resource])).values());
  const normalized = Object.assign({}, source, { resources:unique }) as Record<string, unknown>;
  delete normalized.conditions;
  return normalized as unknown as Creature;
}
function healthResource(creature: Creature): Resource | null {
  const resources = Array.isArray(creature.resources) ? creature.resources : [];
  return resources.find((resource) => resource.isHealth && resource.kind === "bar")
    || resources.find((resource) => resource.kind === "bar" && /^(pv|hp|vida|vitalidade|pontos?\\s+de\\s+vida|health)$/i.test(resource.name.trim()))
    || resources.find((resource) => resource.kind === "bar") || null;
}
function normalizeState(resource: Resource, raw: unknown): ResourceState {
  const state = obj(raw);
  const maximum = number(state.maximum, number(resource.maximum));
  return {
    current:Math.min(number(state.current, number(resource.current)), maximum || Number.MAX_SAFE_INTEGER),
    maximum, value:typeof state.value === "string" ? state.value : resource.value || "",
    enabled:typeof state.enabled === "boolean" ? state.enabled : Boolean(resource.enabled)
  };
}
async function readLinkedToken(itemId: string): Promise<LinkedRecord | null> {
  const found = await OBR.scene.items.getItems([itemId]);
  const item = found[0];
  if (!item) return null;
  const binding = obj(item.metadata[INSTANCE_KEY]);
  if (typeof binding.encounterId === "string" && typeof binding.instanceId === "string") {
    const metadata = await OBR.scene.getMetadata();
    const data = obj(metadata[SCENE_KEY]) as SceneData;
    const encounter = (data.encounters || []).find((candidate) => candidate.id === binding.encounterId);
    for (const entry of encounter?.entries || []) {
      const instance = entry.instances.find((candidate) => candidate.id === binding.instanceId);
      if (instance) return {
        itemId, creature:normalizeCreature(entry.template), state:instance.resourceState || {},
        encounterId:binding.encounterId, instanceId:binding.instanceId,
        temporaryHp:number(instance.temporaryHp),
        damageReduction:number(instance.damageReduction ?? (entry.template.damageReduction?.enabled ? entry.template.damageReduction.value : 0))
      };
    }
    return null;
  }
  if (!binding.template || typeof binding.template !== "object") return null;
  const creature = normalizeCreature(binding.template);
  return {
    itemId, creature, state:obj(binding.resourceState) as Record<string, ResourceState>,
    temporaryHp:number(binding.temporaryHp),
    damageReduction:number(binding.damageReduction ?? (creature.damageReduction?.enabled ? creature.damageReduction.value : 0))
  };
}
async function writeLinkedState(linked: LinkedRecord): Promise<void> {
  if (linked.encounterId && linked.instanceId) {
    const metadata = await OBR.scene.getMetadata();
    const data = obj(metadata[SCENE_KEY]) as SceneData;
    const encounter = (data.encounters || []).find((candidate) => candidate.id === linked.encounterId);
    let matched = false;
    for (const entry of encounter?.entries || []) {
      const instance = entry.instances.find((candidate) => candidate.id === linked.instanceId);
      if (instance) {
        instance.resourceState = linked.state;
        instance.temporaryHp = linked.temporaryHp;
        instance.damageReduction = linked.damageReduction;
        matched = true;
        break;
      }
    }
    if (!matched) throw new Error("Encounter instance was not found");
    await OBR.scene.setMetadata({ [SCENE_KEY]:data });
    return;
  }
  const found = await OBR.scene.items.getItems([linked.itemId]);
  const token = found[0];
  if (!token) throw new Error("Token was not found");
  await OBR.scene.items.updateItems([token], (drafts) => {
    drafts.forEach((draft) => {
      const binding = obj(draft.metadata[INSTANCE_KEY]);
      if (!binding.template) throw new Error("Creature link is missing");
      const nextBinding = Object.assign({}, binding, {
        resourceState:linked.state, temporaryHp:linked.temporaryHp, damageReduction:linked.damageReduction
      });
      delete nextBinding.activeConditions;
      draft.metadata[INSTANCE_KEY] = nextBinding;
    });
  });
}
function elementTheme(creature: Creature): "blood" | "death" | "knowledge" | "energy" | "custom" {
  if (creature.element === "blood" || creature.element === "death" || creature.element === "knowledge" || creature.element === "energy" || creature.element === "custom") return creature.element;
  if (creature.sheetPreset === "field") return "blood";
  if (creature.sheetPreset === "minimal") return "death";
  return "knowledge";
}
function portrait(creature: Creature): string {
  const theme = elementTheme(creature);
  const glyph = theme === "custom" ? (creature.appearance?.symbol || "✧") : symbolFor(theme);
  const inner = creature.imageUrl ? '<img src="' + esc(creature.imageUrl) + '" alt=""/>' : '<span class="mc-portrait-glyph">' + esc(glyph) + '</span>';
  return '<div class="mc-portrait">' + inner + '<i class="mc-portrait-gem">' + esc(glyph) + '</i></div>';
}
function initialResourceState(creature: Creature): Record<string, ResourceState> {
  const state: Record<string, ResourceState> = {};
  (creature.resources || []).forEach((resource) => { state[resource.id] = { current:resource.current, maximum:resource.maximum, value:resource.value || "", enabled:Boolean(resource.enabled) }; });
  return state;
}

export async function renderMapTokenPopover(itemId: string, language: Language, app: HTMLDivElement, library: Creature[] = []): Promise<void> {
  if (!OBR.isReady || !(await OBR.scene.isReady())) {
    app.innerHTML = '<main class="mc-card"><p class="mc-message">' + tr(language, "noScene") + '</p></main>'; return;
  }
  if (await OBR.player.getRole() !== "GM") {
    app.innerHTML = '<main class="mc-card"><p class="mc-message">' + tr(language, "gmOnly") + '</p></main>'; return;
  }

  async function paint(): Promise<void> {
    const linked = await readLinkedToken(itemId);
    if (!linked) {
      const found = await OBR.scene.items.getItems([itemId]);
      const token = found[0];
      if (!token || token.layer !== "CHARACTER") {
        app.innerHTML = '<main class="mc-card"><p class="mc-message">' + tr(language, "notFound") + '</p></main>'; return;
      }
      const options = library.map((creature) => '<option value="' + esc(creature.id) + '">' + esc(creature.name) + (creature.system ? ' · ' + esc(creature.system) : '') + '</option>').join("");
      app.innerHTML = '<main class="mc-card mc-link-card"><header class="mc-head"><div class="mc-title"><span class="mc-element-tag">MONSTER CODEX</span><h1 class="mc-name">' + esc(token.name || "Token") + '</h1><p>' + tr(language, "linkTitle") + '</p></div></header>' +
        (library.length
          ? '<label class="mc-link-field"><span>' + tr(language, "chooseCreature") + '</span><select id="mc-creature-choice"><option value="">—</option>' + options + '</select></label><button type="button" class="mc-link-button" data-act="link">' + tr(language, "linkToken") + '</button>'
          : '<p class="mc-message">' + tr(language, "noLibrary") + '</p>') + '</main>';
      return;
    }

    const creature = linked.creature;
    const theme = elementTheme(creature);
    const health = healthResource(creature);
    const healthState = health ? normalizeState(health, linked.state[health.id]) : null;
    const vitals = health && healthState
      ? '<section class="mc-vitals"><div class="mc-health-display">' + barMarkup(health.name, healthState.current, healthState.maximum) + '</div>' +
        '<div class="mc-adjust"><div class="mc-chips mc-chips-hurt">' +
        [-10, -5, -1].map((value) => '<button type="button" data-act="delta" data-delta="' + value + '">' + String(value).replace("-", "−") + '</button>').join("") +
        '</div><input id="mc-adjust" type="number" step="1" placeholder="±" aria-label="' + tr(language, "damage") + '"/><div class="mc-chips mc-chips-heal">' +
        [1, 5, 10].map((value) => '<button type="button" data-act="delta" data-delta="' + value + '">+' + value + '</button>').join("") +
        '</div></div><label class="mc-damage-type-control"><span>' + tr(language, "damageType") + '</span><select id="mc-damage-type">' + damageTypeOptions(language) + '</select></label>' +
        '<p class="mc-hint"><span>' + tr(language, "hint") + '</span><button type="button" class="mc-apply" data-act="apply">' + tr(language, "apply") + ' ⏎</button></p></section>'
      : '<p class="mc-message">' + tr(language, "noHealth") + '</p>';

    const subtitle = [creature.system, creature.category].filter(Boolean).join(" · ");
    const appearance = theme === "custom" ? ' style="' + sheetAppearanceVariables(creature.appearance, true) + '" data-sheet-background="' + esc(creature.appearance?.background || "dark") + '"' : "";
    app.innerHTML = '<main class="mc-card element-' + theme + (theme === "custom" ? ' sheet-customized' : '') + '"' + appearance + ' data-element="' + theme + '"><div class="mc-frame">' +
      '<header class="mc-head">' + portrait(creature) + '<div class="mc-title"><span class="mc-element-tag">' + (theme === "custom" ? esc(creature.appearance?.symbol || "✧") : symbolFor(theme)) + ' ' + tr(language, theme) + '</span><h1 class="mc-name">' + esc(creature.name) + '</h1>' + (subtitle ? '<p>' + esc(subtitle) + '</p>' : "") + '</div></header>' +
      '<div class="mc-ornament"><span></span><i>' + esc(creature.appearance?.symbol || symbolFor(theme)) + '</i><span></span></div>' +
      vitals + '<footer class="mc-foot"><button type="button" class="mc-sheet-button" data-act="sheet">' + tr(language, "fullSheet") + ' ↗</button></footer></div></main>';
  }

  async function adjustHealth(delta: number): Promise<void> {
    if (!Number.isFinite(delta) || delta === 0) return;
    const linked = await readLinkedToken(itemId);
    if (!linked) throw new Error("Linked creature was not found");
    const resource = healthResource(linked.creature);
    if (!resource) return;
    const state = normalizeState(resource, linked.state[resource.id]);
    if (delta < 0) {
      const damageType = app.querySelector<HTMLSelectElement>("#mc-damage-type")?.value || "physical";
      const result = resolveDamage({
        amount:Math.abs(delta), damageType, defenses:normalizeDamageDefense(linked.creature.damageDefense),
        flatReduction:linked.damageReduction, temporaryHp:linked.temporaryHp, currentHp:state.current
      });
      linked.temporaryHp = result.remainingTemporaryHp;
      state.current = result.remainingHp;
    } else {
      state.current = Math.min(state.maximum || Number.MAX_SAFE_INTEGER, state.current + delta);
    }
    linked.state[resource.id] = state;
    await writeLinkedState(linked);
    await paint();
    app.querySelector<HTMLInputElement>("#mc-adjust")?.focus();
  }

  app.onclick = (event) => {
    const target = (event.target as HTMLElement).closest<HTMLElement>("[data-act]");
    if (!target) return;
    const action = target.dataset.act;
    if (action === "link") {
      const creatureId = app.querySelector<HTMLSelectElement>("#mc-creature-choice")?.value || "";
      const creature = library.find((entry) => entry.id === creatureId);
      if (!creature) return;
      void (async () => {
        try {
          const found = await OBR.scene.items.getItems([itemId]);
          const token = found[0];
          if (!token) throw new Error("Token not found");
          const existing = obj(token.metadata[INSTANCE_KEY]);
          if (Object.keys(existing).length && !confirm("Este token já possui uma ficha vinculada. Substituir?")) return;
          const linked = {
            schemaVersion:1, instanceId:crypto.randomUUID ? crypto.randomUUID() : "mc-" + Date.now(),
            template:JSON.parse(JSON.stringify(creature)) as Creature, resourceState:initialResourceState(creature),
            abilityUses:{}, temporaryHp:0,
            damageReduction:number(creature.damageReduction?.enabled ? creature.damageReduction.value : 0)
          };
          await OBR.scene.items.updateItems([token], (drafts) => { drafts.forEach((draft) => { draft.metadata[INSTANCE_KEY] = linked; }); });
          await OBR.notification.show(tr(language, "linkSuccess"), "SUCCESS");
          await paint();
        } catch (error) {
          console.error("Monster Codex: token linking failed.", error);
          await OBR.notification.show(tr(language, "failed"), "ERROR");
        }
      })();
      return;
    }
    if (action === "sheet") { void openFullSheet(itemId); return; }
    if (action === "delta") {
      void adjustHealth(Number(target.dataset.delta)).catch((error) => { console.error(error); alert(tr(language, "failed")); });
      return;
    }
    if (action === "apply") {
      const value = Number(app.querySelector<HTMLInputElement>("#mc-adjust")?.value || 0);
      void adjustHealth(value).catch((error) => { console.error(error); alert(tr(language, "failed")); });
    }
  };
  app.onkeydown = (event) => {
    const input = event.target as HTMLInputElement;
    if (input?.id === "mc-adjust" && event.key === "Enter") {
      event.preventDefault();
      void adjustHealth(Number(input.value)).catch((error) => { console.error(error); alert(tr(language, "failed")); });
    }
  };

  await paint();
}

/** Remove the former collective combat panel from older installations. */
export async function removeLegacyCombatPanel(): Promise<void> {
  if (!OBR.isReady) return;
  const legacyActionId = EXTENSION_ID + "/combat-board";
  const legacyPopoverId = EXTENSION_ID + "/combat-board-popover";
  try { await OBR.tool.removeAction(legacyActionId); } catch { /* action may not exist */ }
  try { await OBR.popover.close(legacyPopoverId); } catch { /* popover may not be open */ }
}
