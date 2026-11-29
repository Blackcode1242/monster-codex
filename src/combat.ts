import OBR from "@owlbear-rodeo/sdk";

type Language = "pt" | "es" | "en";
type ResourceKind = "bar" | "number" | "text" | "toggle";
type Resource = { id: string; name: string; kind: ResourceKind; current: number; maximum: number; value: string; enabled: boolean };
type Ability = { id: string; name: string; description: string; mode?: "info" | "manual" | "resource"; resourceId?: string; cost?: number };
type Phase = { id: string; name: string; description: string };
type Creature = { id: string; name: string; system: string; category: string; description: string; attributes: Array<{ id: string; label: string; value: string }>; resources: Resource[]; abilities: Ability[]; phases?: Phase[]; sheetPreset?: string };
type ResourceState = { current: number; maximum: number; value: string; enabled: boolean };
type Instance = { id: string; tokenId?: string; resourceState: Record<string, ResourceState>; abilityUses?: Record<string, number>; phaseId?: string };
type Entry = { id: string; template: Creature; instances: Instance[] };
type Encounter = { id: string; name: string; status: string; entries: Entry[] };
type SceneData = { schemaVersion: number; activeEncounterId: string | null; encounters: Encounter[] };

const EXTENSION_ID = "com.blackcode1242.monster-codex";
const SCENE_KEY = EXTENSION_ID + "/encounters";

const words: Record<Language, Record<string, string>> = {
  pt: {
    title:"Painel de combate", back:"← Voltar", active:"Encontro ativo", noActive:"Nenhum encontro ativo",
    noActiveHelp:"Ative um encontro na seção Encontros para administrar suas criaturas aqui.",
    noScene:"Abra uma cena do Owlbear para utilizar o painel de combate.", gmOnly:"Somente o Mestre pode controlar o combate.",
    expand:"Expandir", collapse:"Recolher", instance:"Instância", token:"Token", unlinked:"Sem token",
    resources:"Recursos", attributes:"Atributos", abilities:"Habilidades", phase:"Fase atual", noPhase:"Sem fases configuradas",
    current:"Atual", maximum:"Máximo", on:"Ligado", off:"Desligado", save:"Salvar alterações",
    saved:"Alterações salvas.", saveError:"Não foi possível salvar as alterações.",
    passive:"Passiva", manual:"Uso manual", resourceCost:"Consome recurso", use:"Usar", register:"Registrar uso",
    uses:"Usos registrados", insufficient:"Recurso insuficiente para usar esta habilidade.",
    noResources:"Nenhum recurso configurado.", noAbilities:"Nenhuma habilidade configurada.",
    noInstances:"Este encontro ainda não possui instâncias.", openEncounters:"Abrir encontros"
  },
  es: {
    title:"Panel de combate", back:"← Volver", active:"Encuentro activo", noActive:"No hay encuentro activo",
    noActiveHelp:"Activa un encuentro en la sección Encuentros para administrar aquí tus criaturas.",
    noScene:"Abre una escena de Owlbear para utilizar el panel de combate.", gmOnly:"Solo el Director puede controlar el combate.",
    expand:"Expandir", collapse:"Contraer", instance:"Instancia", token:"Token", unlinked:"Sin token",
    resources:"Recursos", attributes:"Atributos", abilities:"Habilidades", phase:"Fase actual", noPhase:"No hay fases configuradas",
    current:"Actual", maximum:"Máximo", on:"Activado", off:"Desactivado", save:"Guardar cambios",
    saved:"Cambios guardados.", saveError:"No se pudieron guardar los cambios.",
    passive:"Pasiva", manual:"Uso manual", resourceCost:"Consume recurso", use:"Usar", register:"Registrar uso",
    uses:"Usos registrados", insufficient:"Recurso insuficiente para usar esta habilidad.",
    noResources:"No hay recursos configurados.", noAbilities:"No hay habilidades configuradas.",
    noInstances:"Este encuentro todavía no tiene instancias.", openEncounters:"Abrir encuentros"
  },
  en: {
    title:"Combat panel", back:"← Back", active:"Active encounter", noActive:"No active encounter",
    noActiveHelp:"Activate an encounter in the Encounters section to manage its creatures here.",
    noScene:"Open an Owlbear scene to use the combat panel.", gmOnly:"Only the Game Master can control combat.",
    expand:"Expand", collapse:"Collapse", instance:"Instance", token:"Token", unlinked:"No token",
    resources:"Resources", attributes:"Attributes", abilities:"Abilities", phase:"Current phase", noPhase:"No phases configured",
    current:"Current", maximum:"Maximum", on:"On", off:"Off", save:"Save changes",
    saved:"Changes saved.", saveError:"Could not save changes.",
    passive:"Passive", manual:"Manual use", resourceCost:"Spend resource", use:"Use", register:"Register use",
    uses:"Uses recorded", insufficient:"Not enough resource to use this ability.",
    noResources:"No resources configured.", noAbilities:"No abilities configured.",
    noInstances:"This encounter has no instances yet.", openEncounters:"Open encounters"
  }
};

function tr(language: Language, key: string): string { return words[language][key] || words.pt[key] || key; }
function esc(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, function (c) {
    const map: Record<string, string> = { "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" };
    return map[c] || c;
  });
}
function object(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
}
function clamp(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
}
function normalizeResourceState(resource: Resource, value: unknown): ResourceState {
  const raw = object(value);
  return {
    current: raw.current === undefined ? resource.current : clamp(raw.current),
    maximum: raw.maximum === undefined ? resource.maximum : clamp(raw.maximum),
    value: typeof raw.value === "string" || typeof raw.value === "number" ? String(raw.value) : resource.value,
    enabled: typeof raw.enabled === "boolean" ? raw.enabled : resource.enabled
  };
}

export async function renderCombatPanel(language: Language, onBack: () => void): Promise<void> {
  const app = document.querySelector<HTMLDivElement>("#app");
  if (!app) return;
  if (!OBR.isReady || !(await OBR.scene.isReady())) {
    app.innerHTML = '<main class="combat-shell"><button class="button button-quiet" id="combat-back">' + tr(language, "back") + '</button><div class="combat-empty"><h2>' + tr(language, "noScene") + '</h2></div></main>';
    document.querySelector("#combat-back")?.addEventListener("click", onBack);
    return;
  }
  if (await OBR.player.getRole() !== "GM") {
    app.innerHTML = '<main class="combat-shell"><button class="button button-quiet" id="combat-back">' + tr(language, "back") + '</button><div class="combat-empty"><h2>' + tr(language, "gmOnly") + '</h2></div></main>';
    document.querySelector("#combat-back")?.addEventListener("click", onBack);
    return;
  }

  const expanded = new Set<string>();
  let notice = "";

  async function readData(): Promise<SceneData> {
    const metadata = await OBR.scene.getMetadata();
    const raw = object(metadata[SCENE_KEY]);
    const encounters = Array.isArray(raw.encounters) ? raw.encounters as Encounter[] : [];
    return {
      schemaVersion:1,
      activeEncounterId:typeof raw.activeEncounterId === "string" ? raw.activeEncounterId : null,
      encounters
    };
  }

  async function mutateInstance(instanceId: string, mutator: (instance: Instance, creature: Creature) => boolean | void): Promise<void> {
    try {
      const latest = await readData();
      let found = false;
      let blocked = false;
      latest.encounters.forEach(function (encounter) {
        encounter.entries.forEach(function (entry) {
          const instance = entry.instances.find(function (item) { return item.id === instanceId; });
          if (instance) { if (mutator(instance, entry.template) === false) blocked = true; found = true; }
        });
      });
      if (!found) throw new Error("Combat instance not found");
      if (blocked) { notice = tr(language, "insufficient"); paint(); return; }
      await OBR.scene.setMetadata({ [SCENE_KEY]: latest });
      notice = tr(language, "saved");
      paint();
    } catch (error) {
      console.error("Monster Codex: combat update failed.", error);
      notice = tr(language, "saveError");
      paint();
    }
  }

  function resourceControl(resource: Resource, state: ResourceState, instanceId: string): string {
    if (resource.kind === "bar") {
      const percent = state.maximum > 0 ? Math.min(100, Math.round(state.current / state.maximum * 100)) : 0;
      return '<div class="combat-resource"><div class="combat-resource-head"><strong>' + esc(resource.name) + '</strong><span>' + state.current + ' / ' + state.maximum + '</span></div><div class="resource-track"><span style="width:' + percent + '%"></span></div><div class="combat-resource-inputs"><label>' + tr(language, "current") + '<input type="number" min="0" data-combat-resource="' + esc(resource.id) + '" data-instance="' + esc(instanceId) + '" data-field="current" value="' + state.current + '"/></label><label>' + tr(language, "maximum") + '<input type="number" min="0" data-combat-resource="' + esc(resource.id) + '" data-instance="' + esc(instanceId) + '" data-field="maximum" value="' + state.maximum + '"/></label></div></div>';
    }
    if (resource.kind === "number") {
      return '<label class="combat-resource combat-resource-inline"><strong>' + esc(resource.name) + '</strong><input type="number" data-combat-resource="' + esc(resource.id) + '" data-instance="' + esc(instanceId) + '" data-field="value" value="' + esc(state.value) + '"/></label>';
    }
    if (resource.kind === "text") {
      return '<label class="combat-resource combat-resource-inline"><strong>' + esc(resource.name) + '</strong><input type="text" data-combat-resource="' + esc(resource.id) + '" data-instance="' + esc(instanceId) + '" data-field="value" value="' + esc(state.value) + '"/></label>';
    }
    return '<label class="combat-resource-toggle"><strong>' + esc(resource.name) + '</strong><input type="checkbox" data-combat-resource="' + esc(resource.id) + '" data-instance="' + esc(instanceId) + '" data-field="enabled" ' + (state.enabled ? "checked" : "") + '/><span>' + (state.enabled ? tr(language, "on") : tr(language, "off")) + '</span></label>';
  }

  function paint(): void {
    void readData().then(function (data) {
      const encounter = data.encounters.find(function (item) { return item.id === data.activeEncounterId; }) || null;
      if (!encounter || encounter.status !== "active") {
        app!.innerHTML = '<main class="combat-shell"><header class="combat-header"><button class="button button-quiet" id="combat-back">' + tr(language, "back") + '</button><h1>' + tr(language, "title") + '</h1></header><div class="combat-empty"><div class="combat-empty-mark">⚔</div><h2>' + tr(language, "noActive") + '</h2><p>' + tr(language, "noActiveHelp") + '</p><button class="button button-primary" id="combat-back-empty">' + tr(language, "openEncounters") + '</button></div></main>';
        document.querySelector("#combat-back")?.addEventListener("click", onBack);
        document.querySelector("#combat-back-empty")?.addEventListener("click", onBack);
        return;
      }

      const allInstances = encounter.entries.flatMap(function (entry) {
        return entry.instances.map(function (instance) { return { entry, instance }; });
      });
      const roster = allInstances.length ? allInstances.map(function (pair, index) {
        const creature = pair.entry.template;
        const instance = pair.instance;
        const isExpanded = expanded.has(instance.id);
        const resourceSummary = creature.resources.slice(0, 2).map(function (resource) {
          const state = normalizeResourceState(resource, instance.resourceState?.[resource.id]);
          return resource.kind === "bar" ? resource.name + " " + state.current + "/" + state.maximum :
            resource.kind === "toggle" ? resource.name + " " + (state.enabled ? tr(language, "on") : tr(language, "off")) :
            resource.name + " " + (state.value || "—");
        }).join(" · ");
        const phase = (creature.phases || []).find(function (item) { return item.id === instance.phaseId; }) || (creature.phases || [])[0];
        const tokenSummary = instance.tokenId ? tr(language, "token") + " " + instance.tokenId.slice(-5) : tr(language, "unlinked");
        const compact = '<div class="combat-compact-meta">' + esc([creature.system, creature.category, tokenSummary].filter(Boolean).join(" · ")) + (resourceSummary ? ' <span>·</span> ' + esc(resourceSummary) : "") + '</div>';
        let details = "";
        if (isExpanded) {
          const resources = creature.resources.length ? creature.resources.map(function (resource) {
            return resourceControl(resource, normalizeResourceState(resource, instance.resourceState?.[resource.id]), instance.id);
          }).join("") : '<p class="combat-muted">' + tr(language, "noResources") + '</p>';
          const abilities = creature.abilities.length ? creature.abilities.map(function (ability) {
            const mode = ability.mode || "info";
            const uses = clamp(instance.abilityUses?.[ability.id] || 0);
            const modeLabel = mode === "resource" ? tr(language, "resourceCost") : mode === "manual" ? tr(language, "manual") : tr(language, "passive");
            let action = "";
            if (mode === "manual") action = '<button class="combat-use-button" type="button" data-use-ability="' + esc(ability.id) + '" data-instance="' + esc(instance.id) + '">' + tr(language, "register") + '</button>';
            if (mode === "resource") {
              const resource = creature.resources.find(function (item) { return item.id === ability.resourceId; });
              action = resource ? '<button class="combat-use-button" type="button" data-use-ability="' + esc(ability.id) + '" data-instance="' + esc(instance.id) + '">' + tr(language, "use") + ' · ' + clamp(ability.cost) + ' ' + esc(resource.name) + '</button>' : "";
            }
            return '<article class="combat-ability"><div><strong>' + esc(ability.name) + '</strong><small>' + modeLabel + (uses ? ' · ' + tr(language, "uses") + ': ' + uses : "") + '</small><p>' + esc(ability.description || "") + '</p></div>' + action + '</article>';
          }).join("") : '<p class="combat-muted">' + tr(language, "noAbilities") + '</p>';
          const phaseControl = (creature.phases || []).length ? '<label class="combat-phase"><span>' + tr(language, "phase") + '</span><select data-combat-phase="' + esc(instance.id) + '">' + (creature.phases || []).map(function (item) { return '<option value="' + esc(item.id) + '" ' + (phase?.id === item.id ? "selected" : "") + '>' + esc(item.name) + '</option>'; }).join("") + '</select>' + (phase?.description ? '<small>' + esc(phase.description) + '</small>' : '') + '</label>' : "";
          const attributes = creature.attributes?.length ? '<div class="combat-attributes">' + creature.attributes.map(function (item) { return '<span><small>' + esc(item.label) + '</small><strong>' + esc(item.value) + '</strong></span>'; }).join("") + '</div>' : "";
          details = '<div class="combat-expanded"><div class="combat-detail-grid"><section><h3>' + tr(language, "resources") + '</h3><div class="combat-resources">' + resources + '</div></section><section><h3>' + tr(language, "abilities") + '</h3><div class="combat-abilities">' + abilities + '</div></section></div>' + phaseControl + (attributes ? '<section class="combat-attribute-section"><h3>' + tr(language, "attributes") + '</h3>' + attributes + '</section>' : '') + '<div class="combat-save-row"><button type="button" class="button button-primary" data-save-instance="' + esc(instance.id) + '">' + tr(language, "save") + '</button></div></div>';
        }
        return '<article class="combat-creature ' + (isExpanded ? "is-expanded" : "") + '" data-preset="' + esc(creature.sheetPreset || "codex") + '"><button type="button" class="combat-creature-head" data-toggle-instance="' + esc(instance.id) + '"><span class="combat-index">' + (index + 1) + '</span><span class="combat-creature-copy"><strong>' + esc(creature.name) + '</strong>' + compact + '</span><span class="combat-expand-label">' + (isExpanded ? tr(language, "collapse") : tr(language, "expand")) + '</span></button>' + details + '</article>';
      }).join("") : '<div class="combat-empty-roster">' + tr(language, "noInstances") + '</div>';

      app!.innerHTML = '<main class="combat-shell"><header class="combat-header"><button class="button button-quiet" id="combat-back">' + tr(language, "back") + '</button><div><h1>' + tr(language, "title") + '</h1><p>' + esc(encounter.name) + '</p></div><span class="combat-active-mark"></span></header>' + (notice ? '<p class="combat-notice">' + esc(notice) + '</p>' : '') + '<section class="combat-roster"><div class="combat-roster-heading"><h2>' + tr(language, "active") + '</h2><span>' + allInstances.length + '</span></div>' + roster + '</section></main>';

      document.querySelector("#combat-back")?.addEventListener("click", onBack);
      document.querySelectorAll<HTMLButtonElement>("[data-toggle-instance]").forEach(function (button) {
        button.addEventListener("click", function () {
          const id = button.dataset.toggleInstance || "";
          if (expanded.has(id)) expanded.delete(id); else expanded.add(id);
          paint();
        });
      });
      document.querySelectorAll<HTMLButtonElement>("[data-save-instance]").forEach(function (button) {
        button.addEventListener("click", function () {
          const instanceId = button.dataset.saveInstance || "";
          const row = button.closest(".combat-creature");
          if (!row) return;
          const controls = Array.from(row.querySelectorAll<HTMLInputElement>("[data-combat-resource]"));
          const phase = row.querySelector<HTMLSelectElement>("[data-combat-phase]");
          void mutateInstance(instanceId, function (instance, creature) {
            if (!instance.resourceState) instance.resourceState = {};
            controls.forEach(function (input) {
              const resource = creature.resources.find(function (item) { return item.id === input.dataset.combatResource; });
              if (!resource) return;
              const state = normalizeResourceState(resource, instance.resourceState[resource.id]);
              const field = input.dataset.field;
              if (field === "current" || field === "maximum") state[field] = clamp(input.value);
              else if (field === "value") state.value = input.value;
              else if (field === "enabled") state.enabled = input.checked;
              instance.resourceState[resource.id] = state;
            });
            if (phase) instance.phaseId = phase.value;
          });
        });
      });
      document.querySelectorAll<HTMLButtonElement>("[data-use-ability]").forEach(function (button) {
        button.addEventListener("click", function () {
          const abilityId = button.dataset.useAbility || "";
          const instanceId = button.dataset.instance || "";
          void mutateInstance(instanceId, function (instance, creature) {
            const ability = creature.abilities.find(function (item) { return item.id === abilityId; });
            if (!ability) return false;
            let resourceState: ResourceState | null = null;
            let resourceId = "";
            if (ability.mode === "resource") {
              const resource = creature.resources.find(function (item) { return item.id === ability.resourceId; });
              if (!resource || (resource.kind !== "bar" && resource.kind !== "number")) return false;
              const state = normalizeResourceState(resource, instance.resourceState?.[resource.id]);
              const cost = clamp(ability.cost);
              if (resource.kind === "bar") {
                if (state.current < cost) return false;
                state.current -= cost;
              } else {
                const current = clamp(state.value);
                if (current < cost) return false;
                state.value = String(current - cost);
              }
              resourceState = state;
              resourceId = resource.id;
            }
            if (!instance.abilityUses) instance.abilityUses = {};
            instance.abilityUses[abilityId] = clamp(instance.abilityUses[abilityId]) + 1;
            if (resourceState && resourceId) {
              if (!instance.resourceState) instance.resourceState = {};
              instance.resourceState[resourceId] = resourceState;
            }
            return true;
          });
        });
      });
    });
  }

  document.querySelector("#combat-back")?.addEventListener("click", onBack);
  paint();
}
