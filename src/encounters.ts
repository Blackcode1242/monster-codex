import OBR from "@owlbear-rodeo/sdk";
import { barMarkup, clockMarkup, symbolFor, sheetAppearanceVariables } from "./ui";
import { rollDice, formatDiceRoll } from "./dice";
import { normalizeDamageDefense, resolveDamage, damageTypeOptions, damageTypeLabel, type DamageDefenseProfile } from "./rules";
import { executeAbility, applyCondition, removeCondition, normalizeActiveConditions, advanceRoundState, evaluateCalculatedValue, conditionIncomingDamageModifier, type ActiveCondition, type ConditionDefinition } from "./rules-engine";

export type CreatureRecord = {
  id: string;
  name: string;
  system: string;
  category: string;
  description: string;
  imageUrl?: string;
  element?: "blood" | "death" | "knowledge" | "energy" | "custom";
  sheetPreset?: "codex" | "field" | "minimal";
  attributes: Array<{ id: string; label: string; value: string }>;
  resources: Array<{ id: string; name: string; kind: "bar" | "number" | "text" | "toggle" | "list" | "clock" | "charges" | "countdown" | "dicePool" | "calculated" | "state"; current: number; maximum: number; value: string; enabled: boolean; isHealth?: boolean; formula?:string; options?:string[]; roundDecrement?:number; diceSides?:number }>;
  abilities: Array<{ id: string; name: string; description: string; mode?: "info" | "resource" | "roll" | "effect"; resourceId?: string; cost?: number; rollFormula?: string; rollOutput?: "sum" | "individual"; rollBonus?: number; effectTarget?: "resource" | "temporaryHp" | "damageReduction" | "condition"; effectResourceId?: string; effectOperation?: "add" | "set" | "toggle"; effectValue?: number; conditionId?:string; effectDurationRounds?:number; trigger?:"manual"|"roundStart"|"roundEnd"; target?:"self"|"selected"|"all"; actionType?:"action"|"bonus"|"reaction"|"free" }>;
  conditions: ConditionDefinition[];
  appearance?: { symbol?: string; accentColor?: string; font?: string; border?: string; background?: string };
  damageReduction?: { enabled?: boolean; value?: number };
  damageDefense?: DamageDefenseProfile;
  createdAt: number;
};

type Language = "pt" | "es" | "en";
type ResourceState = { current: number; maximum: number; value: string; enabled: boolean };
type EncounterInstance = { id: string; tokenId?: string; resourceState: Record<string, ResourceState>; abilityUses: Record<string, number>; activeConditions: ActiveCondition[]; temporaryHp?: number; damageReduction?: number };
type EncounterEntry = { id: string; templateId: string; template: CreatureRecord; quantity: number; instances: EncounterInstance[] };
type Encounter = { id: string; name: string; status: "prepared" | "active" | "paused"; createdAt: number; round: number; entries: EncounterEntry[] };
type SceneData = { schemaVersion: number; activeEncounterId: string | null; encounters: Encounter[] };

const EXTENSION_ID = "com.blackcode1242.monster-codex";
const SCENE_KEY = EXTENSION_ID + "/encounters";
const INSTANCE_KEY = EXTENSION_ID + "/instance";

const words: Record<Language, Record<string, string>> = {
  pt: {
    nav:"Encontros", back:"← Biblioteca", title:"Gerenciamento de encontros", intro:"Prepare grupos de criaturas e organize as instâncias de cada combate.",
    new:"Novo encontro", create:"Criar encontro", name:"Nome do encontro", nameHint:"Ex.: A emboscada na floresta",
    emptyTitle:"Nenhum encontro preparado", emptyText:"Crie um encontro para começar a reunir criaturas da sua biblioteca.",
    select:"Selecionar", active:"Em andamento", prepared:"Preparado", paused:"Pausado", activeTag:"ENCONTRO ATIVO",
    creatures:"Criaturas do encontro", addCreature:"Adicionar criatura", quantity:"Quantidade", add:"Adicionar",
    chooseCreature:"Selecione uma criatura", noLibrary:"Sua biblioteca está vazia. Cadastre criaturas antes de montar um encontro.",
    noEntries:"Este encontro ainda não possui criaturas.", instance:"Instância", noToken:"Sem token", linked:"Token vinculado",
    bind:"Vincular token selecionado", unbind:"Desvincular", addToken:"Adicionar token selecionado", tokenHelp:"Selecione no mapa um token de personagem e escolha a criatura que ele representa.",
    activate:"Ativar encontro", end:"Encerrar encontro", delete:"Excluir encontro", generate:"Gerar instâncias novamente",
    preserve:"Preservar estado", discard:"Descartar instâncias", endTitle:"Como deseja encerrar este encontro?",
    preserveHelp:"Guarda recursos e vínculos dos tokens para continuar em outra ocasião.",
    discardHelp:"Remove as instâncias e seus vínculos, mas mantém as criaturas preparadas para serem geradas novamente.",
    batchDamage:"Dano em lote", batchDamageHelp:"Selecione no mapa os tokens deste encontro que devem receber o dano.", damageAmount:"Dano", damageType:"Tipo de dano", resistances:"Resistências", vulnerabilities:"Vulnerabilidades", immunities:"Imunidades", applyDamage:"Aplicar dano", batchNoSelection:"Selecione os tokens no mapa antes de aplicar o dano.", batchNoTargets:"Nenhum token selecionado deste encontro possui uma barra de vida.", batchDamageAsk:"Aplicar {damage} de dano a {count} token(s) selecionado(s)?", batchDamageResult:"Dano aplicado a {count} token(s). {ignored} selecionado(s) ignorado(s).",
    cancel:"Cancelar", confirm:"Confirmar", deleteAsk:"Excluir este encontro e remover seus vínculos com tokens? Os modelos da biblioteca serão preservados.",
    tokenSelect:"Selecione exatamente um token de personagem no mapa.", notCharacter:"O item selecionado não é um token da camada de personagens.",
    overwrite:"Este token já está vinculado a outra ficha. Deseja substituir o vínculo?",
    bindOk:"Token vinculado à instância do encontro.", bindError:"Não foi possível vincular o token. Verifique suas permissões.",
    unbindOk:"Token desvinculado.", saveError:"Não foi possível salvar os dados do encontro na cena.",
    gmOnly:"O gerenciamento de encontros está disponível apenas para o Mestre.",
    sceneError:"Abra uma cena do Owlbear para preparar e gerenciar encontros.",
    instanceSheet:"FICHA INDIVIDUAL · ENCONTRO", instanceHelp:"Estado exclusivo desta criatura neste encontro.",
    resources:"Recursos em jogo", attributes:"Atributos", abilities:"Habilidades", conditions:"Condições", activeConditions:"Condições ativas", noneConditions:"Nenhuma condição ativa.", applyCondition:"Aplicar condição", removeCondition:"Remover", durationRounds:"Duração (rodadas)", stacking:"Acúmulo", round:"Rodada", nextRound:"Avançar rodada", advancedRound:"Rodada {round} iniciada", expiredConditions:"Condições expiradas", countdownsTicked:"Contadores avançaram", autoActions:"Ações automáticas", conditionEffects:"Efeitos de condições", roundsShort:"rod.", noStateOptions:"Sem opções de estado", rollOneDie:"Rolar e gastar 1 dado", dicePoolEmpty:"Não há dados restantes.", effectCondition:"Aplicar condição", roundStart:"Início da rodada", roundEnd:"Fim da rodada", blood:"Sangue", death:"Morte", knowledge:"Conhecimento", energy:"Energia", custom:"Customizável", current:"Atual", maximum:"Máximo",
    defense:"Defesa", damageReduction:"Redução de dano", temporaryHp:"Vida temporária", useAbility:"Executar", unlink:"Desvincular ficha", unlinkConfirm:"Desvincular a ficha deste token?",
    on:"Ligado", off:"Desligado", saveState:"Salvar estado", saved:"Estado da criatura salvo.",
    stateError:"Não foi possível salvar o estado desta instância.", close:"Fechar ficha",
    missingInstance:"Esta instância não existe mais neste encontro. Reabra o gerenciamento para atualizar os dados.",
    noneResources:"Esta criatura não possui recursos cadastrados.", noneAttributes:"Nenhum atributo registrado.", noneAbilities:"Nenhuma habilidade registrada.",
    tokenId:"Token", count:"instâncias", tokenAdded:"Token adicionado ao encontro.", removeInstance:"Remover instância",
    removeAsk:"Remover esta instância do encontro e desvincular seu token?", status:"ESTADO", librarySnapshot:"Modelo preservado no encontro",
    regenerateAsk:"Gerar novamente as instâncias descartadas deste encontro?"
  },
  es: {
    nav:"Encuentros", back:"← Biblioteca", title:"Gestión de encuentros", intro:"Prepara grupos de criaturas y organiza las instancias de cada combate.",
    new:"Nuevo encuentro", create:"Crear encuentro", name:"Nombre del encuentro", nameHint:"Ej.: La emboscada en el bosque",
    emptyTitle:"No hay encuentros preparados", emptyText:"Crea un encuentro para comenzar a reunir criaturas de tu biblioteca.",
    select:"Seleccionar", active:"En curso", prepared:"Preparado", paused:"Pausado", activeTag:"ENCUENTRO ACTIVO",
    creatures:"Criaturas del encuentro", addCreature:"Añadir criatura", quantity:"Cantidad", add:"Añadir",
    chooseCreature:"Selecciona una criatura", noLibrary:"Tu biblioteca está vacía. Registra criaturas antes de preparar un encuentro.",
    noEntries:"Este encuentro todavía no tiene criaturas.", instance:"Instancia", noToken:"Sin token", linked:"Token vinculado",
    bind:"Vincular token seleccionado", unbind:"Desvincular", addToken:"Añadir token seleccionado", tokenHelp:"Selecciona en el mapa un token de personaje y elige la criatura que representa.",
    activate:"Activar encuentro", end:"Finalizar encuentro", delete:"Eliminar encuentro", generate:"Generar instancias de nuevo",
    preserve:"Preservar estado", discard:"Descartar instancias", endTitle:"¿Cómo deseas finalizar este encuentro?",
    preserveHelp:"Guarda los recursos y vínculos de los tokens para continuar en otra ocasión.",
    discardHelp:"Elimina las instancias y sus vínculos, pero conserva las criaturas preparadas para generarlas de nuevo.",
    batchDamage:"Daño en lote", batchDamageHelp:"Selecciona en el mapa los tokens de este encuentro que recibirán el daño.", damageAmount:"Daño", damageType:"Tipo de daño", resistances:"Resistencias", vulnerabilities:"Vulnerabilidades", immunities:"Inmunidades", applyDamage:"Aplicar daño", batchNoSelection:"Selecciona los tokens en el mapa antes de aplicar el daño.", batchNoTargets:"Ningún token seleccionado de este encuentro tiene una barra de vida.", batchDamageAsk:"¿Aplicar {damage} de daño a {count} token(s) seleccionado(s)?", batchDamageResult:"Daño aplicado a {count} token(s). Se ignoraron {ignored} selección(es).",
    cancel:"Cancelar", confirm:"Confirmar", deleteAsk:"¿Eliminar este encuentro y quitar sus vínculos con los tokens? Los modelos de la biblioteca se conservarán.",
    tokenSelect:"Selecciona exactamente un token de personaje en el mapa.", notCharacter:"El elemento seleccionado no es un token de la capa de personajes.",
    overwrite:"Este token ya está vinculado a otra ficha. ¿Deseas reemplazar el vínculo?",
    bindOk:"Token vinculado a la instancia del encuentro.", bindError:"No se pudo vincular el token. Comprueba tus permisos.",
    unbindOk:"Token desvinculado.", saveError:"No se pudieron guardar los datos del encuentro en la escena.",
    gmOnly:"La gestión de encuentros está disponible solo para el Director.",
    sceneError:"Abre una escena de Owlbear para preparar y gestionar encuentros.",
    instanceSheet:"FICHA INDIVIDUAL · ENCUENTRO", instanceHelp:"Estado exclusivo de esta criatura en este encuentro.",
    resources:"Recursos en juego", attributes:"Atributos", abilities:"Habilidades", conditions:"Condiciones", activeConditions:"Condiciones activas", noneConditions:"No hay condiciones activas.", applyCondition:"Aplicar condición", removeCondition:"Quitar", durationRounds:"Duración (rondas)", stacking:"Acumulación", round:"Ronda", nextRound:"Avanzar ronda", advancedRound:"Ronda {round} iniciada", expiredConditions:"Condiciones expiradas", countdownsTicked:"Contadores avanzaron", autoActions:"Acciones automáticas", conditionEffects:"Efectos de condiciones", roundsShort:"rondas", noStateOptions:"Sin opciones de estado", rollOneDie:"Tirar y gastar 1 dado", dicePoolEmpty:"No quedan dados.", effectCondition:"Aplicar condición", roundStart:"Inicio de ronda", roundEnd:"Fin de ronda", blood:"Sangre", death:"Muerte", knowledge:"Conocimiento", energy:"Energía", custom:"Personalizable", current:"Actual", maximum:"Máximo",
    on:"Activado", off:"Desactivado", saveState:"Guardar estado", saved:"Estado de la criatura guardado.",
    stateError:"No se pudo guardar el estado de esta instancia.", close:"Cerrar ficha",
    missingInstance:"Esta instancia ya no existe en este encuentro. Abre de nuevo la gestión para actualizar los datos.",
    noneResources:"Esta criatura no tiene recursos registrados.", noneAttributes:"No hay atributos registrados.", noneAbilities:"No hay habilidades registradas.",
    tokenId:"Token", count:"instancias", tokenAdded:"Token añadido al encuentro.", removeInstance:"Eliminar instancia",
    removeAsk:"¿Eliminar esta instancia del encuentro y desvincular su token?", status:"ESTADO", librarySnapshot:"Modelo conservado en el encuentro",
    regenerateAsk:"¿Generar de nuevo las instancias descartadas de este encuentro?"
  },
  en: {
    nav:"Encounters", back:"← Library", title:"Encounter manager", intro:"Prepare creature groups and organize each combat instance.",
    new:"New encounter", create:"Create encounter", name:"Encounter name", nameHint:"e.g. Forest ambush",
    emptyTitle:"No encounters prepared", emptyText:"Create an encounter to start gathering creatures from your library.",
    select:"Select", active:"In progress", prepared:"Prepared", paused:"Paused", activeTag:"ACTIVE ENCOUNTER",
    creatures:"Encounter creatures", addCreature:"Add creature", quantity:"Quantity", add:"Add",
    chooseCreature:"Choose a creature", noLibrary:"Your library is empty. Add creatures before preparing an encounter.",
    noEntries:"This encounter does not have any creatures yet.", instance:"Instance", noToken:"No token", linked:"Token linked",
    bind:"Link selected token", unbind:"Unlink", addToken:"Add selected token", tokenHelp:"Select a character token on the map and choose which creature it represents.",
    activate:"Activate encounter", end:"End encounter", delete:"Delete encounter", generate:"Regenerate instances",
    preserve:"Preserve state", discard:"Discard instances", endTitle:"How would you like to end this encounter?",
    preserveHelp:"Keep resources and token links so you can continue later.",
    discardHelp:"Remove instances and token links, but keep the prepared creature templates for regeneration.",
    batchDamage:"Batch damage", batchDamageHelp:"Select the tokens from this encounter on the map before applying damage.", damageAmount:"Damage", damageType:"Damage type", resistances:"Resistances", vulnerabilities:"Vulnerabilities", immunities:"Immunities", applyDamage:"Apply damage", batchNoSelection:"Select tokens on the map before applying damage.", batchNoTargets:"None of the selected tokens from this encounter has a health bar.", batchDamageAsk:"Apply {damage} damage to {count} selected token(s)?", batchDamageResult:"Damage applied to {count} token(s). Ignored selections: {ignored}.",
    cancel:"Cancel", confirm:"Confirm", deleteAsk:"Delete this encounter and remove its token links? Library templates will be preserved.",
    tokenSelect:"Select exactly one character token on the map.", notCharacter:"The selected item is not a token on the character layer.",
    overwrite:"This token is already linked to another sheet. Replace the link?",
    bindOk:"Token linked to the encounter instance.", bindError:"Could not link the token. Check your permissions.",
    unbindOk:"Token unlinked.", saveError:"Could not save encounter data to the scene.",
    gmOnly:"Encounter management is available to the Game Master only.",
    sceneError:"Open an Owlbear scene to prepare and manage encounters.",
    instanceSheet:"INDIVIDUAL SHEET · ENCOUNTER", instanceHelp:"State belonging only to this creature in this encounter.",
    resources:"In-game resources", attributes:"Attributes", abilities:"Abilities", conditions:"Conditions", activeConditions:"Active conditions", noneConditions:"No active conditions.", applyCondition:"Apply condition", removeCondition:"Remove", durationRounds:"Duration (rounds)", stacking:"Stacking", round:"Round", nextRound:"Advance round", advancedRound:"Round {round} started", expiredConditions:"Expired conditions", countdownsTicked:"Countdowns ticked", autoActions:"Automatic actions", conditionEffects:"Condition effects", roundsShort:"rnd.", noStateOptions:"No state options", rollOneDie:"Roll and spend 1 die", dicePoolEmpty:"No dice remaining.", effectCondition:"Apply condition", roundStart:"Round start", roundEnd:"Round end", blood:"Blood", death:"Death", knowledge:"Knowledge", energy:"Energy", custom:"Customizable", current:"Current", maximum:"Maximum",
    on:"On", off:"Off", saveState:"Save state", saved:"Creature state saved.",
    stateError:"Could not save this instance state.", close:"Close sheet",
    missingInstance:"This instance no longer exists in this encounter. Reopen the manager to refresh the data.",
    noneResources:"This creature has no recorded resources.", noneAttributes:"No attributes recorded.", noneAbilities:"No abilities recorded.",
    tokenId:"Token", count:"instances", tokenAdded:"Token added to encounter.", removeInstance:"Remove instance",
    removeAsk:"Remove this encounter instance and unlink its token?", status:"STATUS", librarySnapshot:"Template preserved in encounter",
    regenerateAsk:"Regenerate the discarded instances for this encounter?"
  }
};

function tr(language: Language, key: string): string {
  return words[language][key] || words.pt[key] || key;
}
function id(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : "enc-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}
function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
function asObject(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
}
function normalizeCreatureSnapshot(value: unknown): CreatureRecord | null {
  const row = asObject(value);
  if (typeof row.id !== "string" || typeof row.name !== "string") return null;
  const phases = Array.isArray(row.phases) ? row.phases.map(asObject) : [];
  const unique = <T extends { id: string }>(items: T[]): T[] => Array.from(new Map(items.map((item) => [item.id, item])).values());
  const attributes = unique((Array.isArray(row.attributes) ? row.attributes : []).concat(phases.flatMap((phase) => Array.isArray(phase.attributes) ? phase.attributes : [])) as Array<{ id:string; label:string; value:string }>);
  const resources = unique((Array.isArray(row.resources) ? row.resources : []).concat(phases.flatMap((phase) => Array.isArray(phase.resources) ? phase.resources : [])) as CreatureRecord["resources"]);
  const abilities = unique((Array.isArray(row.abilities) ? row.abilities : []).concat(phases.flatMap((phase) => Array.isArray(phase.abilities) ? phase.abilities : [])) as CreatureRecord["abilities"]);
  return Object.assign({}, row, {
    attributes, resources, abilities,
    conditions:Array.isArray(row.conditions) ? row.conditions : [],
    damageDefense:normalizeDamageDefense(row.damageDefense)
  }) as unknown as CreatureRecord;
}
function initialResources(creature: CreatureRecord): Record<string, ResourceState> {
  const state: Record<string, ResourceState> = {};
  (creature.resources || []).forEach(function (resource) {
    state[resource.id] = { current:resource.current, maximum:resource.maximum, value:resource.value || "", enabled:Boolean(resource.enabled) };
  });
  return state;
}
function freshInstances(entry: EncounterEntry, quantity: number): EncounterInstance[] {
  const result: EncounterInstance[] = [];
  for (let i = 0; i < quantity; i += 1) {
    result.push({
      id:id(), resourceState:initialResources(entry.template), abilityUses:{}, activeConditions:[],
      temporaryHp:0, damageReduction:Math.max(0, Number(entry.template.damageReduction?.enabled ? entry.template.damageReduction.value : 0) || 0)
    });
  }
  return result;
}
function normalizeSceneData(raw: unknown): SceneData {
  const object = asObject(raw);
  const encountersRaw = Array.isArray(object.encounters) ? object.encounters : [];
  const encounters: Encounter[] = [];
  encountersRaw.forEach(function (value) {
    const entry = asObject(value);
    const entriesRaw = Array.isArray(entry.entries) ? entry.entries : [];
    const entries: EncounterEntry[] = [];
    entriesRaw.forEach(function (candidate) {
      const data = asObject(candidate);
      const template = normalizeCreatureSnapshot(data.template);
      if (!template) return;
      const instancesRaw = Array.isArray(data.instances) ? data.instances : [];
      entries.push({
        id:typeof data.id === "string" ? data.id : id(),
        templateId:typeof data.templateId === "string" ? data.templateId : template.id,
        template:clone(template),
        quantity:typeof data.quantity === "number" ? Math.max(0, data.quantity) : instancesRaw.length,
        instances:instancesRaw.map(function (instanceValue) {
          const instance = asObject(instanceValue);
          return {
            id:typeof instance.id === "string" ? instance.id : id(),
            tokenId:typeof instance.tokenId === "string" ? instance.tokenId : undefined,
            resourceState:asObject(instance.resourceState) as Record<string, ResourceState>,
            abilityUses:asObject(instance.abilityUses) as Record<string, number>,
            activeConditions:normalizeActiveConditions(instance.activeConditions),
            temporaryHp:typeof instance.temporaryHp === "number" ? Math.max(0, instance.temporaryHp) : 0,
            damageReduction:typeof instance.damageReduction === "number" ? Math.max(0, instance.damageReduction) : Math.max(0, Number(template.damageReduction?.enabled ? template.damageReduction.value : 0) || 0)
          };
        })
      });
    });
    if (typeof entry.id === "string" && typeof entry.name === "string") {
      encounters.push({
        id:entry.id,
        name:entry.name,
        status:entry.status === "active" || entry.status === "paused" ? entry.status : "prepared",
        createdAt:typeof entry.createdAt === "number" ? entry.createdAt : Date.now(),
        round:Math.max(1, Math.floor(Number(entry.round) || 1)),
        entries
      });
    }
  });
  const active = typeof object.activeEncounterId === "string" ? object.activeEncounterId : null;
  return { schemaVersion:1, activeEncounterId:active, encounters };
}
async function readSceneData(): Promise<SceneData> {
  const metadata = await OBR.scene.getMetadata();
  return normalizeSceneData(metadata[SCENE_KEY]);
}
async function writeSceneData(data: SceneData): Promise<void> {
  await OBR.scene.setMetadata({ [SCENE_KEY]: data });
}
function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, function (char) {
    const values: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
    return values[char] || char;
  });
}
function elementTheme(value: unknown, legacy?: unknown): "blood" | "death" | "knowledge" | "energy" | "custom" {
  if (value === "blood" || value === "death" || value === "knowledge" || value === "energy" || value === "custom") return value;
  if (legacy === "field") return "blood";
  if (legacy === "minimal") return "death";
  return "knowledge";
}
function elementMark(value: unknown): string { return symbolFor(elementTheme(value)); }
function creaturePortrait(creature: CreatureRecord, className = "instance-portrait"): string {
  const theme = elementTheme(creature.element, creature.sheetPreset);
  return creature.imageUrl
    ? '<img class="' + className + '" src="' + escapeHtml(creature.imageUrl) + '" alt="' + escapeHtml(creature.name) + '"/>'
    : '<div class="' + className + ' element-portrait element-' + theme + '">' + (theme === "custom" ? escapeHtml(creature.appearance?.symbol || "✧") : elementMark(theme)) + '</div>';
}

function statusLabel(language: Language, status: Encounter["status"]): string {
  return tr(language, status);
}

export async function renderEncounterManager(
  creatures: CreatureRecord[],
  language: Language,
  onBack: () => void
): Promise<void> {
  const app = document.querySelector<HTMLDivElement>("#app");
  if (!app) return;
  const host: HTMLDivElement = app;
  if (!OBR.isReady || !(await OBR.scene.isReady())) {
    host.innerHTML = '<main class="encounter-shell"><button id="enc-back" class="button button-quiet">' + tr(language, "back") + '</button><div class="encounter-empty"><h2>' + tr(language, "sceneError") + '</h2></div></main>';
    document.querySelector("#enc-back")?.addEventListener("click", onBack);
    return;
  }
  const editable = await OBR.player.getRole() === "GM";
  if (!editable) {
    host.innerHTML = '<main class="encounter-shell"><button id="enc-back" class="button button-quiet" type="button">' + tr(language, "back") + '</button><div class="encounter-empty"><h2>' + tr(language, "gmOnly") + '</h2></div></main>';
    document.querySelector("#enc-back")?.addEventListener("click", onBack);
    return;
  }
  let data = await readSceneData();
  let selectedId = data.activeEncounterId || (data.encounters[0] ? data.encounters[0].id : "");
  let notice = "";

  async function persist(mutator: (draft: SceneData) => void): Promise<void> {
    try {
      const latest = await readSceneData();
      const next = clone(latest);
      mutator(next);
      await writeSceneData(next);
      data = next;
      notice = "";
      paint();
    } catch (error) {
      console.error("Monster Codex: encounter save failed.", error);
      notice = tr(language, "saveError");
      paint();
    }
  }

  async function applyBatchDamage(encounterId: string, damage: number, damageType = ""): Promise<void> {
    try {
      const selection = await OBR.player.getSelection();
      if (!selection || !selection.length) { notice = tr(language, "batchNoSelection"); paint(); return; }
      const selectedItems = await OBR.scene.items.getItems(selection);
      const selectedBindings = new Map<string, Record<string, unknown>>();
      selectedItems.forEach(function (item) {
        if (item.layer === "CHARACTER") selectedBindings.set(item.id, asObject(item.metadata[INSTANCE_KEY]));
      });
      const latest = await readSceneData();
      const targetEncounter = latest.encounters.find(function (item) { return item.id === encounterId; });
      if (!targetEncounter || latest.activeEncounterId !== encounterId || targetEncounter.status !== "active") {
        notice = tr(language, "batchNoTargets"); paint(); return;
      }
      let applied = 0;
      targetEncounter.entries.forEach(function (entry) {
        entry.instances.forEach(function (instance) {
          const allResources = entry.template.resources || [];
          const health = allResources.find(function (resource) { return resource.isHealth && resource.kind === "bar"; })
            || allResources.find(function (resource) { return resource.kind === "bar" && /^(pv|hp|vida|vitalidade|pontos?\s+de\s+vida|health)$/i.test(resource.name.trim()); })
            || allResources.find(function (resource) { return resource.kind === "bar"; });
          if (!health) return;
          const tokenId = instance.tokenId || "";
          const binding = selectedBindings.get(tokenId);
          if (!binding || binding.encounterId !== encounterId || binding.instanceId !== instance.id) return;
          const states = instance.resourceState || (instance.resourceState = {});
          const raw = asObject(states[health.id]);
          const currentValue = Number(raw.current === undefined ? health.current : raw.current);
          const maximumValue = Number(raw.maximum === undefined ? health.maximum : raw.maximum);
          const current = Number.isFinite(currentValue) ? Math.max(0, currentValue) : Math.max(0, health.current);
          const maximum = Number.isFinite(maximumValue) ? Math.max(0, maximumValue) : Math.max(0, health.maximum);
          const temporary = Number.isFinite(Number(instance.temporaryHp)) ? Math.max(0, Number(instance.temporaryHp)) : 0;
          const reduction = Math.max(0, Number(instance.damageReduction ?? (entry.template.damageReduction?.enabled ? entry.template.damageReduction.value : 0)) || 0);
          const result = resolveDamage({
            amount:Math.max(0, damage - conditionIncomingDamageModifier({ activeConditions:instance.activeConditions || [] })), damageType, defenses:normalizeDamageDefense(entry.template.damageDefense),
            flatReduction:reduction, temporaryHp:temporary, currentHp:current
          });
          instance.temporaryHp = result.remainingTemporaryHp;
          states[health.id] = {
            current:result.remainingHp,
            maximum,
            value:typeof raw.value === "string" ? raw.value : health.value,
            enabled:typeof raw.enabled === "boolean" ? raw.enabled : health.enabled
          };
          applied += 1;
        });
      });
      if (!applied) { notice = tr(language, "batchNoTargets"); paint(); return; }
      const ignored = Math.max(0, selection.length - applied);
      const ask = tr(language, "batchDamageAsk").replace("{damage}", String(damage)).replace("{count}", String(applied));
      if (!confirm(ask)) return;
      await writeSceneData(latest);
      data = latest;
      notice = tr(language, "batchDamageResult").replace("{count}", String(applied)).replace("{ignored}", String(ignored));
      paint();
    } catch (error) {
      console.error("Monster Codex: batch damage failed.", error);
      notice = tr(language, "saveError");
      paint();
    }
  }

  function paint(): void {
    const selected = data.encounters.find(function (encounter) { return encounter.id === selectedId; }) || null;
    if (!selected && data.encounters.length) selectedId = data.encounters[0].id;
    const current = data.encounters.find(function (encounter) { return encounter.id === selectedId; }) || null;

    const list = data.encounters.length ? data.encounters.map(function (encounter) {
      const total = encounter.entries.reduce(function (sum, entry) { return sum + entry.instances.length; }, 0);
      const activeClass = encounter.id === selectedId ? " is-selected" : "";
      const activeTag = data.activeEncounterId === encounter.id ? '<small class="encounter-active-tag">' + tr(language, "activeTag") + '</small>' : "";
      return '<button type="button" class="encounter-list-card' + activeClass + '" data-select-encounter="' + escapeHtml(encounter.id) + '"><span class="encounter-status-dot ' + encounter.status + '"></span><span class="encounter-list-copy"><strong>' + escapeHtml(encounter.name) + '</strong><small>' + total + ' ' + tr(language, "count") + '</small>' + activeTag + '</span></button>';
    }).join("") : '<div class="encounter-list-empty">' + tr(language, "emptyText") + '</div>';

    let detail = '<div class="encounter-empty"><div class="encounter-empty-mark">⚔</div><h2>' + tr(language, "emptyTitle") + '</h2><p>' + tr(language, "emptyText") + '</p></div>';
    if (current) {
      const total = current.entries.reduce(function (sum, entry) { return sum + entry.instances.length; }, 0);
      const isActive = data.activeEncounterId === current.id;
      const entryMarkup = current.entries.length ? current.entries.map(function (entry) {
        const linked = entry.instances.filter(function (instance) { return Boolean(instance.tokenId); }).length;
        const instances = entry.instances.map(function (instance, index) {
          const linkedState = instance.tokenId ? '<span class="instance-link-state is-linked">' + tr(language, "linked") + ' · ' + escapeHtml(instance.tokenId.slice(-6)) + '</span><button type="button" class="instance-action" data-unlink-instance="' + escapeHtml(instance.id) + '">× ' + tr(language, "unbind") + '</button>'
            : '<span class="instance-link-state">' + tr(language, "noToken") + '</span><button type="button" class="instance-action" data-link-instance="' + escapeHtml(instance.id) + '">' + tr(language, "bind") + '</button>';
          const activeConditions = (instance.activeConditions || []).map(function (condition) {
            return '<span class="condition-chip"><i>' + escapeHtml(condition.icon) + '</i>' + escapeHtml(condition.name) + (condition.stacks > 1 ? ' ×' + condition.stacks : '') + (condition.remainingRounds !== null ? ' · ' + condition.remainingRounds + ' ' + tr(language, "roundsShort") : '') + (isActive ? '<button type="button" data-remove-enc-condition="' + escapeHtml(instance.id) + '" data-active-condition="' + escapeHtml(condition.id) + '">×</button>' : '') + '</span>';
          }).join("");
          const manualAbilities = (entry.template.abilities || []).filter(function (ability) { return ability.mode && ability.mode !== "info" && (ability.trigger || "manual") === "manual"; }).map(function (ability) {
            return '<button type="button" class="instance-action encounter-ability-action" data-use-encounter-ability="' + escapeHtml(ability.id) + '" data-instance-id="' + escapeHtml(instance.id) + '">' + escapeHtml(ability.name) + '</button>';
          }).join("");
          const conditionOptions = (entry.template.conditions || []).map(function (condition) { return '<option value="' + escapeHtml(condition.id) + '">' + escapeHtml(condition.icon + " " + condition.name) + '</option>'; }).join("");
          const conditionControls = isActive && conditionOptions
            ? '<div class="encounter-instance-condition-add"><select data-condition-choice="' + escapeHtml(instance.id) + '">' + conditionOptions + '</select><button type="button" class="instance-action" data-apply-enc-condition="' + escapeHtml(instance.id) + '">' + tr(language, "applyCondition") + '</button></div>'
            : "";
          const actionControls = isActive && (manualAbilities || conditionControls)
            ? '<div class="encounter-instance-rule-actions">' + manualAbilities + conditionControls + '</div>'
            : "";
          const conditionLine = activeConditions ? '<div class="encounter-instance-conditions">' + activeConditions + '</div>' : "";
          return '<div class="encounter-instance-row"><span class="instance-number">' + (index + 1) + '</span><div class="instance-row-copy"><strong>' + tr(language, "instance") + ' ' + (index + 1) + '</strong>' + linkedState + conditionLine + actionControls + '</div><button type="button" class="instance-remove" data-remove-instance="' + escapeHtml(instance.id) + '" title="' + tr(language, "removeInstance") + '">×</button></div>';
        }).join("");
        const emptyEntry = entry.instances.length === 0
          ? '<div class="entry-regenerate"><span>0 / ' + entry.quantity + ' ' + tr(language, "count") + '</span><button type="button" class="instance-action" data-regenerate="' + escapeHtml(entry.id) + '">' + tr(language, "generate") + '</button></div>'
          : '<div class="entry-instance-list">' + instances + '</div>';
        const entryTheme = elementTheme(entry.template.element, entry.template.sheetPreset);
        const entryStyle = entryTheme === "custom" ? ' style="' + sheetAppearanceVariables(entry.template.appearance, true) + '"' : "";
        return '<section class="encounter-creature-entry element-' + entryTheme + '"' + entryStyle + '><header><span class="entry-sigil"><span>' + escapeHtml((entry.template.name[0] || "•").toUpperCase()) + '</span></span><div class="encounter-entry-title"><h4>' + escapeHtml(entry.template.name) + '</h4><p>' + escapeHtml([entry.template.system, entry.template.category].filter(Boolean).join(" · ")) + '</p><small>' + entry.instances.length + ' / ' + entry.quantity + ' · ' + linked + ' ' + tr(language, "linked").toLowerCase() + '</small></div></header>' + emptyEntry + '</section>';
      }).join("") : '<div class="encounter-list-empty">' + tr(language, "noEntries") + '</div>';

      const creatureOptions = creatures.map(function (creature) {
        return '<option value="' + escapeHtml(creature.id) + '">' + escapeHtml(creature.name) + (creature.system ? ' · ' + escapeHtml(creature.system) : "") + '</option>';
      }).join("");
      const selectControl = creatures.length
        ? '<select id="enc-creature-select"><option value="">' + tr(language, "chooseCreature") + '</option>' + creatureOptions + '</select>'
        : '<p class="encounter-no-library">' + tr(language, "noLibrary") + '</p>';
      const activeActions = isActive
        ? '<button class="button button-danger" id="enc-end" type="button">' + tr(language, "end") + '</button>'
        : '<button class="button button-primary" id="enc-activate" type="button">' + tr(language, "activate") + '</button>';
      const roundControls = isActive
        ? '<section class="encounter-round-control"><div><span>' + tr(language, "round") + '</span><strong>' + current.round + '</strong></div><button type="button" class="button button-primary" id="enc-next-round">' + tr(language, "nextRound") + '</button></section>'
        : '<p class="encounter-round-read">' + tr(language, "round") + ' ' + current.round + '</p>';
      detail = '<div class="encounter-detail"><header class="encounter-detail-head"><div><h2>' + escapeHtml(current.name) + '</h2><p>' + statusLabel(language, current.status) + ' · ' + total + ' ' + tr(language, "count") + '</p></div><div class="encounter-main-actions">' + activeActions + '<button class="small-icon" id="enc-delete" type="button" title="' + tr(language, "delete") + '">×</button></div></header>' + roundControls +
        (isActive ? '<section class="encounter-batch-damage"><div class="encounter-batch-copy"><h3>' + tr(language, "batchDamage") + '</h3><p>' + tr(language, "batchDamageHelp") + '</p></div><div class="encounter-batch-controls"><label><span>' + tr(language, "damageAmount") + '</span><input id="enc-batch-damage-value" type="number" min="1" step="1" value="1"/></label><label><span>' + tr(language, "damageType") + '</span><select id="enc-batch-damage-type">' + damageTypeOptions(language) + '</select></label><button class="button button-danger" id="enc-batch-damage" type="button">' + tr(language, "applyDamage") + '</button></div></section>' : '') +
        '<section class="encounter-add-section"><h3>' + tr(language, "addCreature") + '</h3><div class="encounter-add-row">' + selectControl + '<label class="quantity-control"><span>' + tr(language, "quantity") + '</span><input id="enc-quantity" type="number" min="1" max="40" value="1"/></label><button class="button button-primary" id="enc-add" type="button">' + tr(language, "add") + '</button></div>' +
        '<div class="encounter-token-add"><p>' + tr(language, "tokenHelp") + '</p><button class="button button-quiet" id="enc-add-token" type="button">' + tr(language, "addToken") + '</button></div></section>' +
        '<section class="encounter-roster"><div class="encounter-section-heading"><h3>' + tr(language, "creatures") + '</h3><span>' + current.entries.length + '</span></div>' + entryMarkup + '</section>' +
        (isActive ? '' : '<p class="encounter-model-note">' + tr(language, "librarySnapshot") + '</p>') + '</div>';
    }

    host.innerHTML = '<main class="encounter-shell"><header class="encounter-masthead"><div><button class="button button-quiet enc-back" id="enc-back" type="button">' + tr(language, "back") + '</button><h1>' + tr(language, "title") + '</h1></div><button class="button button-primary" id="enc-new" type="button">＋ ' + tr(language, "new") + '</button></header>' +
      (notice ? '<p class="encounter-notice">' + escapeHtml(notice) + '</p>' : '') +
      '<div class="encounter-layout"><aside class="encounter-sidebar"><div class="encounter-sidebar-heading"><span>' + tr(language, "nav").toUpperCase() + '</span><strong>' + data.encounters.length + '</strong></div>' + list + '</aside><section class="encounter-main">' + detail + '</section></div>' +
      '<dialog class="codex-dialog encounter-dialog" id="enc-create-dialog"><form id="enc-create-form"><div class="dialog-head"><div><h2>' + tr(language, "create") + '</h2></div><button class="dialog-close" type="button" id="enc-create-close">×</button></div><div class="editor-scroll"><label class="field-label">' + tr(language, "name") + '<input id="enc-name" maxlength="70" required placeholder="' + tr(language, "nameHint") + '"/></label></div><div class="dialog-actions"><button class="button button-quiet" type="button" id="enc-create-cancel">' + tr(language, "cancel") + '</button><button class="button button-primary" type="submit">' + tr(language, "create") + '</button></div></form></dialog>' +
      '<dialog class="codex-dialog encounter-dialog" id="enc-end-dialog"><div class="dialog-head"><div><h2>' + tr(language, "endTitle") + '</h2></div><button class="dialog-close" type="button" id="enc-end-close">×</button></div><div class="end-choice-list"><button type="button" class="end-choice" data-end-mode="preserve"><strong>' + tr(language, "preserve") + '</strong><span>' + tr(language, "preserveHelp") + '</span></button><button type="button" class="end-choice is-danger" data-end-mode="discard"><strong>' + tr(language, "discard") + '</strong><span>' + tr(language, "discardHelp") + '</span></button></div><div class="dialog-actions"><button class="button button-quiet" type="button" id="enc-end-cancel">' + tr(language, "cancel") + '</button></div></dialog></main>';

    document.querySelector("#enc-back")?.addEventListener("click", onBack);
    document.querySelector("#enc-new")?.addEventListener("click", function () {
      const dialog = document.querySelector<HTMLDialogElement>("#enc-create-dialog");
      if (dialog && !dialog.open) dialog.showModal();
    });
    document.querySelector("#enc-create-close")?.addEventListener("click", function () { document.querySelector<HTMLDialogElement>("#enc-create-dialog")?.close(); });
    document.querySelector("#enc-create-cancel")?.addEventListener("click", function () { document.querySelector<HTMLDialogElement>("#enc-create-dialog")?.close(); });
    document.querySelector<HTMLFormElement>("#enc-create-form")?.addEventListener("submit", function (event) {
      event.preventDefault();
      const name = document.querySelector<HTMLInputElement>("#enc-name")?.value.trim() || "";
      if (!name) return;
      void persist(function (draft) {
        const created: Encounter = { id:id(), name, status:"prepared", createdAt:Date.now(), round:1, entries:[] };
        draft.encounters.unshift(created);
        selectedId = created.id;
      }).then(function () { document.querySelector<HTMLDialogElement>("#enc-create-dialog")?.close(); });
    });

    document.querySelectorAll<HTMLButtonElement>("[data-select-encounter]").forEach(function (button) {
      button.addEventListener("click", function () { selectedId = button.dataset.selectEncounter || ""; paint(); });
    });

    document.querySelector("#enc-activate")?.addEventListener("click", function () {
      if (!current) return;
      void persist(function (draft) {
        draft.encounters.forEach(function (encounter) {
          if (encounter.id === current.id) {
            encounter.status = "active";
            encounter.entries.forEach(function (entry) {
              if (!entry.instances.length && entry.quantity > 0) entry.instances = freshInstances(entry, entry.quantity);
            });
          } else if (encounter.status === "active") encounter.status = "paused";
        });
        draft.activeEncounterId = current.id;
      });
    });

    document.querySelector("#enc-end")?.addEventListener("click", function () {
      const dialog = document.querySelector<HTMLDialogElement>("#enc-end-dialog");
      if (dialog && !dialog.open) dialog.showModal();
    });
    document.querySelector("#enc-end-close")?.addEventListener("click", function () { document.querySelector<HTMLDialogElement>("#enc-end-dialog")?.close(); });
    document.querySelector("#enc-end-cancel")?.addEventListener("click", function () { document.querySelector<HTMLDialogElement>("#enc-end-dialog")?.close(); });
    document.querySelectorAll<HTMLButtonElement>("[data-end-mode]").forEach(function (button) {
      button.addEventListener("click", function () {
        const mode = button.dataset.endMode;
        if (!current) return;
        void (async function () {
          if (mode === "discard") {
            const tokenIds = current.entries.flatMap(function (entry) {
              return entry.instances.map(function (instance) { return instance.tokenId || ""; }).filter(Boolean);
            });
            await unlinkTokens(tokenIds, current.id);
          }
          await persist(function (draft) {
            const target = draft.encounters.find(function (encounter) { return encounter.id === current.id; });
            if (!target) return;
            target.status = "paused";
            if (mode === "discard") target.entries.forEach(function (entry) { entry.instances = []; });
            if (draft.activeEncounterId === target.id) draft.activeEncounterId = null;
          });
          document.querySelector<HTMLDialogElement>("#enc-end-dialog")?.close();
        })();
      });
    });

    document.querySelector("#enc-delete")?.addEventListener("click", function () {
      if (!current || !confirm(tr(language, "deleteAsk"))) return;
      void (async function () {
        const tokenIds = current.entries.flatMap(function (entry) { return entry.instances.map(function (instance) { return instance.tokenId || ""; }).filter(Boolean); });
        await unlinkTokens(tokenIds, current.id);
        await persist(function (draft) {
          draft.encounters = draft.encounters.filter(function (encounter) { return encounter.id !== current.id; });
          if (draft.activeEncounterId === current.id) draft.activeEncounterId = null;
          selectedId = draft.encounters[0] ? draft.encounters[0].id : "";
        });
      })();
    });

    document.querySelector("#enc-add")?.addEventListener("click", function () {
      if (!current || !editable) return;
      const creatureId = document.querySelector<HTMLSelectElement>("#enc-creature-select")?.value || "";
      const creature = creatures.find(function (item) { return item.id === creatureId; });
      const quantity = Math.max(1, Math.min(40, Number(document.querySelector<HTMLInputElement>("#enc-quantity")?.value || 1)));
      if (!creature) return;
      void persist(function (draft) {
        const encounter = draft.encounters.find(function (item) { return item.id === current.id; });
        if (!encounter) return;
        const entry: EncounterEntry = {
          id:id(), templateId:creature.id, template:clone(creature), quantity,
          instances:freshInstances({ id:id(), templateId:creature.id, template:clone(creature), quantity, instances:[] }, quantity)
        };
        encounter.entries.push(entry);
      });
    });

    document.querySelector("#enc-add-token")?.addEventListener("click", function () {
      if (!current || !editable) return;
      const creatureId = document.querySelector<HTMLSelectElement>("#enc-creature-select")?.value || "";
      const creature = creatures.find(function (item) { return item.id === creatureId; });
      if (!creature) return;
      void addSelectedTokenToEncounter(current.id, creature, paint, function (message) { notice = message; paint(); }, language);
    });

    document.querySelector<HTMLButtonElement>("#enc-next-round")?.addEventListener("click", function () {
      if (!current) return;
      void (async function () {
        try {
          const latest = await readSceneData();
          const target = latest.encounters.find(function (item) { return item.id === current!.id; });
          if (!target || latest.activeEncounterId !== target.id || target.status !== "active") return;
          const result = advanceRoundState(target);
          await writeSceneData(latest);
          data = latest;
          notice = tr(language, "advancedRound").replace("{round}", String(result.round));
          const details = [
            result.expired.length ? tr(language, "expiredConditions") + ": " + result.expired.join(", ") : "",
            result.ticked.length ? tr(language, "countdownsTicked") + ": " + result.ticked.join(", ") : "",
            result.triggered.length ? tr(language, "autoActions") + ": " + result.triggered.join(", ") : "",
            result.periodic.length ? tr(language, "conditionEffects") + ": " + result.periodic.join(", ") : ""
          ].filter(Boolean);
          if (details.length) notice += " · " + details.join(" · ");
          paint();
        } catch (error) { console.error(error); notice = tr(language, "saveError"); paint(); }
      })();
    });

    document.querySelectorAll<HTMLButtonElement>("[data-use-encounter-ability]").forEach(function (button) {
      button.addEventListener("click", function () {
        if (!current) return;
        void (async function () {
          try {
            const latest = await readSceneData();
            const target = latest.encounters.find(function (item) { return item.id === current!.id; });
            if (!target || target.status !== "active" || latest.activeEncounterId !== target.id) return;
            let resultMessage = "";
            target.entries.forEach(function (entry) {
              const instance = entry.instances.find(function (item) { return item.id === button.dataset.instanceId; });
              const ability = entry.template.abilities.find(function (item) { return item.id === button.dataset.useEncounterAbility; });
              if (instance && ability) {
                const result = executeAbility(ability, entry.template, instance, target.round);
                resultMessage = result.message;
              }
            });
            if (!resultMessage) return;
            await writeSceneData(latest);
            data = latest;
            notice = resultMessage;
            paint();
          } catch (error) { console.error(error); notice = tr(language, "saveError"); paint(); }
        })();
      });
    });

    document.querySelectorAll<HTMLButtonElement>("[data-apply-enc-condition]").forEach(function (button) {
      button.addEventListener("click", function () {
        if (!current) return;
        void (async function () {
          try {
            const latest = await readSceneData();
            const target = latest.encounters.find(function (item) { return item.id === current!.id; });
            if (!target || target.status !== "active" || latest.activeEncounterId !== target.id) return;
            let appliedMessage = "";
            target.entries.forEach(function (entry) {
              const instance = entry.instances.find(function (item) { return item.id === button.dataset.applyEncCondition; });
              const selected = document.querySelector<HTMLSelectElement>('[data-condition-choice="' + button.dataset.applyEncCondition + '"]')?.value || "";
              const definition = entry.template.conditions.find(function (condition) { return condition.id === selected; });
              if (instance && definition) appliedMessage = applyCondition(instance, definition, target.round).message;
            });
            if (!appliedMessage) return;
            await writeSceneData(latest);
            data = latest;
            notice = appliedMessage;
            paint();
          } catch (error) { console.error(error); notice = tr(language, "saveError"); paint(); }
        })();
      });
    });

    document.querySelectorAll<HTMLButtonElement>("[data-remove-enc-condition]").forEach(function (button) {
      button.addEventListener("click", function () {
        if (!current) return;
        void (async function () {
          try {
            const latest = await readSceneData();
            const target = latest.encounters.find(function (item) { return item.id === current!.id; });
            if (!target || target.status !== "active" || latest.activeEncounterId !== target.id) return;
            target.entries.forEach(function (entry) {
              entry.instances.forEach(function (instance) {
                if (instance.id === button.dataset.removeEncCondition) removeCondition(instance, button.dataset.activeCondition || "");
              });
            });
            await writeSceneData(latest);
            data = latest;
            paint();
          } catch (error) { console.error(error); notice = tr(language, "saveError"); paint(); }
        })();
      });
    });

    document.querySelector("#enc-batch-damage")?.addEventListener("click", function () {
      if (!current) return;
      const damage = Number(document.querySelector<HTMLInputElement>("#enc-batch-damage-value")?.value || 0);
      const damageType = document.querySelector<HTMLSelectElement>("#enc-batch-damage-type")?.value || "";
      if (!Number.isFinite(damage) || damage <= 0) return;
      void applyBatchDamage(current.id, Math.floor(damage), damageType);
    });

    document.querySelectorAll<HTMLButtonElement>("[data-link-instance]").forEach(function (button) {
      button.addEventListener("click", function () {
        if (!current || !editable) return;
        const instanceId = button.dataset.linkInstance || "";
        void linkPendingInstance(current.id, instanceId, language).then(function () { return readSceneData(); }).then(function (updated) { data = updated; paint(); });
      });
    });
    document.querySelectorAll<HTMLButtonElement>("[data-unlink-instance]").forEach(function (button) {
      button.addEventListener("click", function () {
        if (!current || !editable) return;
        const instanceId = button.dataset.unlinkInstance || "";
        void unlinkInstance(current.id, instanceId).then(function (updated) { data = updated; paint(); });
      });
    });
    document.querySelectorAll<HTMLButtonElement>("[data-remove-instance]").forEach(function (button) {
      button.addEventListener("click", function () {
        if (!current || !editable) return;
        const instanceId = button.dataset.removeInstance || "";
        if (!confirm(tr(language, "removeAsk"))) return;
        void removeInstance(current.id, instanceId).then(function (updated) { data = updated; paint(); });
      });
    });
    document.querySelectorAll<HTMLButtonElement>("[data-regenerate]").forEach(function (button) {
      button.addEventListener("click", function () {
        if (!current || !editable || !confirm(tr(language, "regenerateAsk"))) return;
        const entryId = button.dataset.regenerate || "";
        void persist(function (draft) {
          const entry = draft.encounters.find(function (encounter) { return encounter.id === current.id; })?.entries.find(function (item) { return item.id === entryId; });
          if (entry && !entry.instances.length) entry.instances = freshInstances(entry, entry.quantity);
        });
      });
    });
  }

  async function unlinkTokens(tokenIds: string[], encounterId: string): Promise<void> {
    const ids = Array.from(new Set(tokenIds.filter(Boolean)));
    if (!ids.length) return;
    try {
      const items = await OBR.scene.items.getItems(ids);
      await OBR.scene.items.updateItems(items, function (drafts) {
        drafts.forEach(function (item) {
          const binding = asObject(item.metadata[INSTANCE_KEY]);
          if (binding.encounterId === encounterId) delete item.metadata[INSTANCE_KEY];
        });
      });
    } catch (error) {
      console.warn("Monster Codex: unable to clear token encounter links.", error);
    }
  }

  async function linkPendingInstance(encounterId: string, instanceId: string, language: Language): Promise<void> {
    try {
      const selection = await OBR.player.getSelection();
      if (!selection || selection.length !== 1) { alert(tr(language, "tokenSelect")); return; }
      const found = await OBR.scene.items.getItems([selection[0]]);
      const token = found[0];
      if (!token) { alert(tr(language, "tokenSelect")); return; }
      if (token.layer !== "CHARACTER") { alert(tr(language, "notCharacter")); return; }
      const existing = token.metadata[INSTANCE_KEY];
      if (existing !== undefined && !confirm(tr(language, "overwrite"))) return;

      const latest = await readSceneData();
      let target: EncounterInstance | null = null;
      latest.encounters.forEach(function (encounter) {
        encounter.entries.forEach(function (entry) {
          entry.instances.forEach(function (instance) {
            if (instance.tokenId === token.id) instance.tokenId = undefined;
            if (encounter.id === encounterId && instance.id === instanceId) target = instance;
          });
        });
      });
      if (!target) { alert(tr(language, "missingInstance")); return; }
      (target as EncounterInstance).tokenId = token.id;

      await OBR.scene.items.updateItems([token], function (drafts) {
        drafts.forEach(function (item) {
          item.metadata[INSTANCE_KEY] = { schemaVersion:2, encounterId:encounterId, instanceId:instanceId };
        });
      });
      await writeSceneData(latest);
      alert(tr(language, "bindOk"));
    } catch (error) {
      console.error("Monster Codex: link token failed.", error);
      alert(tr(language, "bindError"));
    }
  }

  async function unlinkInstance(encounterId: string, instanceId: string): Promise<SceneData> {
    const latest = await readSceneData();
    let tokenId = "";
    latest.encounters.forEach(function (encounter) {
      encounter.entries.forEach(function (entry) {
        entry.instances.forEach(function (instance) {
          if (encounter.id === encounterId && instance.id === instanceId) {
            tokenId = instance.tokenId || "";
            instance.tokenId = undefined;
          }
        });
      });
    });
    if (tokenId) await unlinkTokens([tokenId], encounterId);
    await writeSceneData(latest);
    alert(tr(language, "unbindOk"));
    return latest;
  }

  async function removeInstance(encounterId: string, instanceId: string): Promise<SceneData> {
    const latest = await readSceneData();
    let tokenId = "";
    latest.encounters.forEach(function (encounter) {
      encounter.entries.forEach(function (entry) {
        if (encounter.id === encounterId) {
          const previousLength = entry.instances.length;
          const found = entry.instances.find(function (instance) { return instance.id === instanceId; });
          if (found) {
            tokenId = found.tokenId || "";
            entry.instances = entry.instances.filter(function (instance) { return instance.id !== instanceId; });
            if (entry.instances.length < previousLength) entry.quantity = Math.max(entry.instances.length, entry.quantity - 1);
          }
        }
      });
    });
    if (tokenId) await unlinkTokens([tokenId], encounterId);
    await writeSceneData(latest);
    return latest;
  }

  async function addSelectedTokenToEncounter(encounterId: string, creature: CreatureRecord, repaint: () => void, setNotice: (message: string) => void, language: Language): Promise<void> {
    try {
      const selection = await OBR.player.getSelection();
      if (!selection || selection.length !== 1) { alert(tr(language, "tokenSelect")); return; }
      const found = await OBR.scene.items.getItems([selection[0]]);
      const token = found[0];
      if (!token) { alert(tr(language, "tokenSelect")); return; }
      if (token.layer !== "CHARACTER") { alert(tr(language, "notCharacter")); return; }
      if (token.metadata[INSTANCE_KEY] !== undefined && !confirm(tr(language, "overwrite"))) return;

      const entry: EncounterEntry = {
        id:id(), templateId:creature.id, template:clone(creature), quantity:1,
        instances:[{ id:id(), tokenId:token.id, resourceState:initialResources(creature), abilityUses:{}, activeConditions:[] }]
      };
      const instanceId = entry.instances[0].id;
      const latest = await readSceneData();
      const encounter = latest.encounters.find(function (item) { return item.id === encounterId; });
      if (!encounter) return;
      latest.encounters.forEach(function (other) {
        other.entries.forEach(function (otherEntry) {
          otherEntry.instances.forEach(function (instance) { if (instance.tokenId === token.id) instance.tokenId = undefined; });
        });
      });
      encounter.entries.push(entry);
      await OBR.scene.items.updateItems([token], function (drafts) {
        drafts.forEach(function (item) { item.metadata[INSTANCE_KEY] = { schemaVersion:2, encounterId:encounterId, instanceId:instanceId }; });
      });
      await writeSceneData(latest);
      setNotice(tr(language, "tokenAdded"));
      repaint();
    } catch (error) {
      console.error("Monster Codex: add token to encounter failed.", error);
      setNotice(tr(language, "bindError"));
      repaint();
    }
  }

  paint();
}

export async function renderEncounterInstancePage(
  itemId: string,
  language: Language,
  app: HTMLDivElement
): Promise<boolean> {
  try {
    const found = await OBR.scene.items.getItems([itemId]);
    const token = found[0];
    if (!token) return false;
    const binding = asObject(token.metadata[INSTANCE_KEY]);
    if (typeof binding.encounterId !== "string" || typeof binding.instanceId !== "string") return false;

    const data = await readSceneData();
    const encounter = data.encounters.find(function (item) { return item.id === binding.encounterId; });
    let entry: EncounterEntry | undefined;
    let instance: EncounterInstance | undefined;
    encounter?.entries.forEach(function (candidate) {
      const match = candidate.instances.find(function (candidateInstance) { return candidateInstance.id === binding.instanceId; });
      if (match) { entry = candidate; instance = match; }
    });
    if (!encounter || !entry || !instance) {
      app.innerHTML = '<main class="instance-shell"><p class="instance-error">' + tr(language, "missingInstance") + '</p></main>';
      return true;
    }

    const editable = await OBR.player.getRole() === "GM";
    const creature = entry.template;
    const resources = creature.resources || [];
    const attributesData = creature.attributes || [];
    const abilitiesData = creature.abilities || [];
    instance.activeConditions = normalizeActiveConditions(instance.activeConditions);
    instance.abilityUses = instance.abilityUses || {};
    let resourceMarkup = "";
    if (!resources.length) resourceMarkup = '<p class="collection-empty">' + tr(language, "noneResources") + '</p>';
    resources.forEach(function (resource) {
      const state = instance!.resourceState[resource.id] || { current:resource.current, maximum:resource.maximum, value:resource.value || "", enabled:Boolean(resource.enabled) };
      const counted = ["bar","clock","charges","countdown","dicePool"].includes(resource.kind);
      const calculated = resource.kind === "calculated" ? evaluateCalculatedValue(resource.formula || "", resources, instance!.resourceState, attributesData) : null;
      let preview = '<div class="resource-label"><strong>' + escapeHtml(resource.name) + '</strong></div>';
      let control = "";
      if (resource.kind === "bar") preview = barMarkup(resource.name, state.current, state.maximum);
      else if (resource.kind === "clock") preview = clockMarkup(resource.name, state.current, state.maximum);
      else if (resource.kind === "charges" || resource.kind === "countdown" || resource.kind === "dicePool") preview = '<div class="resource-label"><strong>' + escapeHtml(resource.name) + '</strong><span>' + state.current + ' / ' + state.maximum + (resource.kind === "dicePool" ? ' · d' + (resource.diceSides || 6) : '') + '</span></div>';
      else if (resource.kind === "calculated") preview = '<div class="resource-label"><strong>' + escapeHtml(resource.name) + '</strong><span class="calculated-value">' + (calculated === null ? "—" : String(calculated)) + '</span></div>';
      else preview = '<div class="resource-label"><strong>' + escapeHtml(resource.name) + '</strong></div>';

      if (resource.kind === "state") {
        const options = (resource.options || []).map(function (option) { return '<option value="' + escapeHtml(option) + '" ' + (state.value === option ? "selected" : "") + '>' + escapeHtml(option) + '</option>'; }).join("");
        control = editable
          ? '<select class="instance-text-control" data-enc-resource="' + escapeHtml(resource.id) + '" data-field="value">' + options + '</select>'
          : '<div class="instance-read-value">' + escapeHtml(state.value || "—") + '</div>';
      } else if (counted) {
        control = editable ? '<div class="instance-bar-controls"><label><span>' + tr(language, "current") + '</span><input type="number" min="0" data-enc-resource="' + escapeHtml(resource.id) + '" data-field="current" value="' + state.current + '"/></label><label><span>' + tr(language, "maximum") + '</span><input type="number" min="0" data-enc-resource="' + escapeHtml(resource.id) + '" data-field="maximum" value="' + state.maximum + '"/></label></div>' : '<div class="instance-read-value">' + state.current + ' / ' + state.maximum + '</div>';
        if (editable && resource.kind === "dicePool") control += '<button type="button" class="button button-quiet dice-pool-roll" data-enc-dice-pool="' + escapeHtml(resource.id) + '">' + tr(language, "rollOneDie") + ' · d' + (resource.diceSides || 6) + '</button><output data-enc-dice-output="' + escapeHtml(resource.id) + '"></output>';
      } else if (resource.kind === "calculated") {
        control = '<small class="field-help"> ' + tr(language, "calculated") + '</small>';
      } else if (!editable) {
        const display = resource.kind === "number" ? state.value || "—" : resource.kind === "toggle" ? (state.enabled ? tr(language, "on") : tr(language, "off")) : state.value || "—";
        control = resource.kind === "list" ? '<div class="instance-list-read">' + escapeHtml(state.value).split(/\r?\n/).filter(Boolean).map(function (line) { return '<span>' + escapeHtml(line) + '</span>'; }).join("") + '</div>' : '<div class="instance-read-value">' + escapeHtml(display) + '</div>';
      } else if (resource.kind === "toggle") {
        control = '<label class="instance-toggle"><input type="checkbox" data-enc-resource="' + escapeHtml(resource.id) + '" data-field="enabled" ' + (state.enabled ? "checked" : "") + '/><span>' + (state.enabled ? tr(language, "on") : tr(language, "off")) + '</span></label>';
      } else if (resource.kind === "list") {
        control = '<textarea class="resource-list-editor" rows="3" data-enc-resource="' + escapeHtml(resource.id) + '" data-field="value">' + escapeHtml(state.value) + '</textarea>';
      } else {
        control = '<input class="instance-text-control" type="' + (resource.kind === "number" ? "number" : "text") + '" data-enc-resource="' + escapeHtml(resource.id) + '" data-field="value" value="' + escapeHtml(state.value) + '"/>';
      }
      resourceMarkup += '<div class="instance-resource' + (counted ? " is-bar" : "") + '">' + preview + control + '</div>';
    });

    const activeConditions = (instance.activeConditions || []).map(function (condition) {
      return '<span class="condition-chip"><i>' + escapeHtml(condition.icon) + '</i>' + escapeHtml(condition.name) + (condition.stacks > 1 ? ' ×' + condition.stacks : '') + (condition.remainingRounds !== null ? ' · ' + condition.remainingRounds + ' ' + tr(language, "roundsShort") : '') + (editable ? '<button type="button" data-enc-remove-condition="' + escapeHtml(condition.id) + '">×</button>' : '') + '</span>';
    }).join("");
    const conditionSelect = (creature.conditions || []).map(function (condition) { return '<option value="' + escapeHtml(condition.id) + '">' + escapeHtml(condition.icon + " " + condition.name) + '</option>'; }).join("");
    const conditions = '<section class="sheet-section"><div class="sheet-section-title"><h3>' + tr(language, "activeConditions") + '</h3></div>' + (activeConditions ? '<div class="condition-chip-list">' + activeConditions + '</div>' : '<p class="collection-empty">' + tr(language, "noneConditions") + '</p>') + (editable && conditionSelect ? '<div class="instance-condition-actions"><select id="enc-condition-choice">' + conditionSelect + '</select><button type="button" class="button button-quiet" id="enc-condition-apply">' + tr(language, "applyCondition") + '</button></div>' : '') + '</section>';

    const attributes = attributesData.length
      ? '<div class="attribute-grid">' + attributesData.map(function (attribute) { return '<div class="attribute-item"><span>' + escapeHtml(attribute.label) + '</span><strong>' + escapeHtml(attribute.value) + '</strong></div>'; }).join("") + '</div>'
      : '<p class="collection-empty">' + tr(language, "noneAttributes") + '</p>';
    const abilities = abilitiesData.length
      ? '<div class="sheet-ability-list">' + abilitiesData.map(function (ability) {
          const trigger = ability.trigger || "manual";
          const action = editable && ability.mode && ability.mode !== "info" && trigger === "manual"
            ? '<button type="button" class="ability-action-button" data-enc-ability="' + escapeHtml(ability.id) + '">' + tr(language, "useAbility") + '</button>' : "";
          const triggerNote = trigger !== "manual" ? '<small class="field-help">' + tr(language, trigger === "roundStart" ? "roundStart" : "roundEnd") + '</small>' : "";
          return '<article class="sheet-ability"><h4>' + escapeHtml(ability.name) + '</h4><p>' + escapeHtml(ability.description || "—") + '</p>' + action + triggerNote + '<output class="instance-action-output" data-enc-action-output="' + escapeHtml(ability.id) + '"></output></article>';
        }).join("") + '</div>'
      : '<p class="collection-empty">' + tr(language, "noneAbilities") + '</p>';

    const element = elementTheme(creature.element, creature.sheetPreset);
    const damageReduction = Math.max(0, Number(instance.damageReduction ?? (creature.damageReduction?.enabled ? creature.damageReduction.value : 0)) || 0);
    const temporaryHp = Math.max(0, Number(instance.temporaryHp) || 0);
    const defenses = normalizeDamageDefense(creature.damageDefense);
    const defenseTraits = [
      defenses.resistances.length ? '<div class="damage-defense-row is-resistance"><strong>' + tr(language, "resistances") + '</strong><span>' + defenses.resistances.map(function (value) { return escapeHtml(damageTypeLabel(value, language)); }).join(", ") + '</span></div>' : "",
      defenses.vulnerabilities.length ? '<div class="damage-defense-row is-vulnerability"><strong>' + tr(language, "vulnerabilities") + '</strong><span>' + defenses.vulnerabilities.map(function (value) { return escapeHtml(damageTypeLabel(value, language)); }).join(", ") + '</span></div>' : "",
      defenses.immunities.length ? '<div class="damage-defense-row is-immunity"><strong>' + tr(language, "immunities") + '</strong><span>' + defenses.immunities.map(function (value) { return escapeHtml(damageTypeLabel(value, language)); }).join(", ") + '</span></div>' : ""
    ].join("");
    const defense = '<section class="sheet-section instance-defense"><div class="sheet-section-title"><h3>' + tr(language, "defense") + '</h3></div><div class="instance-defense-fields"><label>' + tr(language, "temporaryHp") + '<input type="number" min="0" data-enc-temporary-hp value="' + temporaryHp + '" ' + (editable ? "" : "disabled") + '/></label><label>' + tr(language, "damageReduction") + '<input type="number" min="0" data-enc-damage-reduction value="' + damageReduction + '" ' + (editable ? "" : "disabled") + '/></label></div>' + (defenseTraits ? '<div class="damage-defense-summary">' + defenseTraits + '</div>' : "") + '</section>';
    const appearanceStyle = 'style="' + sheetAppearanceVariables(creature.appearance, element === "custom") + '" data-sheet-border="' + escapeHtml(creature.appearance?.border || "ornate") + '" data-sheet-background="' + escapeHtml(creature.appearance?.background || "dark") + '"';
    app.innerHTML = '<main class="instance-shell sheet-customized element-' + element + '" ' + appearanceStyle + ' data-element="' + element + '"><header class="instance-header" data-glyph="' + escapeHtml(creature.appearance?.symbol || elementMark(element)) + '">' + creaturePortrait(creature) + '<div class="instance-heading"><span class="element-name">' + escapeHtml(creature.appearance?.symbol || elementMark(element)) + ' ' + tr(language, element) + '</span><h1>' + escapeHtml(creature.name) + '</h1><p>' + escapeHtml(encounter.name) + ' · ' + tr(language, "round") + ' ' + encounter.round + '</p></div></header>' + (creature.description ? '<section class="sheet-description"><p>' + escapeHtml(creature.description) + '</p></section>' : '') + '<section class="sheet-section"><div class="sheet-section-title"><h3>' + tr(language, "resources") + '</h3></div><div class="instance-resource-list">' + resourceMarkup + '</div></section>' + conditions + defense + '<section class="sheet-section"><div class="sheet-section-title"><h3>' + tr(language, "attributes") + '</h3></div>' + attributes + '</section><section class="sheet-section"><div class="sheet-section-title"><h3>' + tr(language, "abilities") + '</h3></div>' + abilities + '</section><div class="instance-footer">' + (editable ? '<button type="button" class="button button-primary" id="enc-instance-save">' + tr(language, "saveState") + '</button><button type="button" class="button button-quiet" id="enc-instance-unlink">' + tr(language, "unlink") + '</button>' : '') + '<button type="button" class="button button-quiet" id="enc-instance-close">' + tr(language, "close") + '</button></div></main>';

    document.querySelector("#enc-instance-close")?.addEventListener("click", function () { void OBR.modal.close(EXTENSION_ID + "/instance-sheet"); });
    if (editable) {
      const syncEncounterField = function (input: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement): void {
        const id = input.dataset.encResource || "";
        const resource = resources.find(function (item) { return item.id === id; });
        if (resource) {
          const state = Object.assign({}, instance!.resourceState[id] || { current:resource.current, maximum:resource.maximum, value:resource.value || "", enabled:Boolean(resource.enabled) });
          const field = input.dataset.field || "";
          if (field === "current" || field === "maximum") state[field] = Math.max(0, Number(input.value) || 0);
          else if (field === "value") state.value = input.value;
          else if (field === "enabled") state.enabled = (input as HTMLInputElement).checked;
          instance!.resourceState[id] = state;
        }
      };
      document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>("[data-enc-resource]").forEach(function (input) {
        input.addEventListener("input", function () { syncEncounterField(input); });
        input.addEventListener("change", function () { syncEncounterField(input); });
      });
      document.querySelector<HTMLInputElement>("[data-enc-temporary-hp]")?.addEventListener("input", function (input) { instance!.temporaryHp = Math.max(0, Number((input.currentTarget as HTMLInputElement).value) || 0); });
      document.querySelector<HTMLInputElement>("[data-enc-damage-reduction]")?.addEventListener("input", function (input) { instance!.damageReduction = Math.max(0, Number((input.currentTarget as HTMLInputElement).value) || 0); });
      const saveEncounterState = async function (showNotice = true, readForm = true): Promise<void> {
        const latest = await readSceneData();
        let targetEntry: EncounterEntry | undefined;
        let targetInstance: EncounterInstance | undefined;
        const targetEncounter = latest.encounters.find(function (candidate) { return candidate.id === binding.encounterId; });
        targetEncounter?.entries.forEach(function (candidateEntry) {
          const match = candidateEntry.instances.find(function (current) { return current.id === binding.instanceId; });
          if (match) { targetEntry = candidateEntry; targetInstance = match; }
        });
        if (!targetEncounter || !targetEntry || !targetInstance) { alert(tr(language, "missingInstance")); return; }
        const next: Record<string, ResourceState> = Object.assign({}, targetInstance.resourceState || {}, instance!.resourceState || {});
        resources.forEach(function (resource) {
          const old = next[resource.id] || { current:resource.current, maximum:resource.maximum, value:resource.value || "", enabled:Boolean(resource.enabled) };
          next[resource.id] = { current:old.current, maximum:old.maximum, value:old.value, enabled:old.enabled };
        });
        if (readForm) document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>("[data-enc-resource]").forEach(function (input) {
          const resourceId = input.dataset.encResource || "";
          const field = input.dataset.field || "";
          const value = next[resourceId];
          if (!value) return;
          if (field === "current" || field === "maximum") value[field] = Math.max(0, Number(input.value) || 0);
          else if (field === "value") value.value = input.value;
          else if (field === "enabled") value.enabled = (input as HTMLInputElement).checked;
        });
        targetInstance.resourceState = next;
        targetInstance.activeConditions = instance!.activeConditions;
        targetInstance.abilityUses = instance!.abilityUses;
        targetInstance.temporaryHp = readForm ? Math.max(0, Number(document.querySelector<HTMLInputElement>("[data-enc-temporary-hp]")?.value) || 0) : Math.max(0, Number(instance!.temporaryHp) || 0);
        targetInstance.damageReduction = readForm ? Math.max(0, Number(document.querySelector<HTMLInputElement>("[data-enc-damage-reduction]")?.value) || 0) : Math.max(0, Number(instance!.damageReduction ?? targetInstance.damageReduction) || 0);
        await writeSceneData(latest);
        if (showNotice) alert(tr(language, "saved"));
      };

      document.querySelector<HTMLButtonElement>("#enc-instance-save")?.addEventListener("click", function () {
        void saveEncounterState().then(function () { void renderEncounterInstancePage(itemId, language, app); }).catch(function (error) { console.error(error); alert(tr(language, "stateError")); });
      });
      document.querySelector<HTMLButtonElement>("#enc-instance-unlink")?.addEventListener("click", async function () {
        if (!confirm(tr(language, "unlinkConfirm"))) return;
        try {
          const latest = await readSceneData();
          let match: EncounterInstance | undefined;
          latest.encounters.forEach(function (candidate) {
            candidate.entries.forEach(function (candidateEntry) {
              const foundInstance = candidateEntry.instances.find(function (current) { return current.id === binding.instanceId; });
              if (foundInstance) match = foundInstance;
            });
          });
          if (!match) return;
          match.tokenId = undefined;
          await OBR.scene.items.updateItems([token], function (drafts) { drafts.forEach(function (item) { delete item.metadata[INSTANCE_KEY]; }); });
          await writeSceneData(latest);
          alert(tr(language, "unbindOk"));
          void OBR.modal.close(EXTENSION_ID + "/instance-sheet");
        } catch (error) { console.error(error); alert(tr(language, "stateError")); }
      });

      document.querySelectorAll<HTMLButtonElement>("[data-enc-ability]").forEach(function (button) {
        button.addEventListener("click", function () {
          const ability = creature.abilities.find(function (candidate) { return candidate.id === button.dataset.encAbility; });
          if (!ability) return;
          const result = executeAbility(ability, creature, instance!, encounter.round);
          const output = document.querySelector<HTMLOutputElement>('[data-enc-action-output="' + ability.id + '"]');
          if (!result.ok) { if (output) output.textContent = result.message; else alert(result.message); return; }
          void saveEncounterState(false, false).then(function () {
            void renderEncounterInstancePage(itemId, language, app).then(function () {
              const refreshedOutput = document.querySelector<HTMLOutputElement>('[data-enc-action-output="' + ability.id + '"]');
              if (refreshedOutput) refreshedOutput.textContent = result.message;
            });
          }).catch(function (error) { console.error(error); alert(tr(language, "stateError")); });
        });
      });
      document.querySelector<HTMLButtonElement>("#enc-condition-apply")?.addEventListener("click", function () {
        const conditionId = document.querySelector<HTMLSelectElement>("#enc-condition-choice")?.value || "";
        const definition = creature.conditions.find(function (condition) { return condition.id === conditionId; });
        if (!definition) return;
        applyCondition(instance!, definition, encounter.round);
        void saveEncounterState(false, false).then(function () { void renderEncounterInstancePage(itemId, language, app); }).catch(function (error) { console.error(error); alert(tr(language, "stateError")); });
      });
      document.querySelectorAll<HTMLButtonElement>("[data-enc-remove-condition]").forEach(function (button) {
        button.addEventListener("click", function () {
          if (!removeCondition(instance!, button.dataset.encRemoveCondition || "")) return;
          void saveEncounterState(false, false).then(function () { void renderEncounterInstancePage(itemId, language, app); }).catch(function (error) { console.error(error); alert(tr(language, "stateError")); });
        });
      });
      document.querySelectorAll<HTMLButtonElement>("[data-enc-dice-pool]").forEach(function (button) {
        button.addEventListener("click", function () {
          const resource = resources.find(function (candidate) { return candidate.id === button.dataset.encDicePool; });
          if (!resource || resource.kind !== "dicePool") return;
          const state = instance!.resourceState[resource.id] || { current:resource.current, maximum:resource.maximum, value:resource.value || "", enabled:Boolean(resource.enabled) };
          if (state.current < 1) { alert(tr(language, "dicePoolEmpty")); return; }
          try {
            const roll = rollDice("1d" + (resource.diceSides || 6));
            state.current -= 1;
            instance!.resourceState[resource.id] = state;
            void saveEncounterState(false, false).then(function () {
              void renderEncounterInstancePage(itemId, language, app).then(function () {
                const output = document.querySelector<HTMLOutputElement>('[data-enc-dice-output="' + resource.id + '"]');
                if (output) output.textContent = formatDiceRoll(roll, "sum");
              });
            }).catch(function (error) { console.error(error); alert(tr(language, "stateError")); });
          } catch { alert(tr(language, "stateError")); }
        });
      });
    }
    return true;
  } catch (error) {
    console.error("Monster Codex: encounter sheet could not be opened.", error);
    return false;
  }
}

function escapeInstance(value: string): string { return escapeHtml(value); }
