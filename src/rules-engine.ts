import { rollDice, formatDiceRoll, type DiceRoll } from "./dice";
import { normalizeDamageDefense, resolveDamage, type DamageDefenseProfile } from "./rules";

export type RuleResourceKind = "bar" | "number" | "text" | "toggle" | "list" | "clock" | "charges" | "countdown" | "dicePool" | "calculated" | "state";
export type RuleResource = {
  id: string;
  name: string;
  kind: RuleResourceKind;
  current: number;
  maximum: number;
  value: string;
  enabled: boolean;
  formula?: string;
  options?: string[];
  roundDecrement?: number;
  diceSides?: number;
  isHealth?: boolean;
};
export type RuleResourceState = { current: number; maximum: number; value: string; enabled: boolean };
export type RuleActionType = "action" | "bonus" | "reaction" | "free" | "all";
export type PeriodicConditionEffect = {
  type: "damage" | "healing";
  resourceId: string;
  amount: number;
  formula: string;
  damageType: string;
};
export type ConditionDefinition = {
  id: string;
  name: string;
  description: string;
  icon: string;
  durationRounds: number;
  stacking: "refresh" | "stack" | "replace";
  stateResourceId?: string;
  stateValue?: string;
  rollModifier?: number;
  incomingDamageModifier?: number;
  blockedActionTypes?: RuleActionType[];
  periodicEffect?: PeriodicConditionEffect;
};
export type ActiveCondition = {
  id: string;
  conditionId: string;
  name: string;
  description: string;
  icon: string;
  remainingRounds: number | null;
  stacks: number;
  appliedRound: number;
  stateResourceId?: string;
  previousStateValue?: string;
  stateValue?: string;
  rollModifier?: number;
  incomingDamageModifier?: number;
  blockedActionTypes?: RuleActionType[];
  periodicEffect?: PeriodicConditionEffect;
};
export type RuleAbility = {
  id: string;
  name: string;
  description: string;
  mode?: "info" | "resource" | "roll" | "effect";
  resourceId?: string;
  cost?: number;
  rollFormula?: string;
  rollOutput?: "sum" | "individual";
  rollBonus?: number;
  effectTarget?: "resource" | "temporaryHp" | "damageReduction" | "condition";
  effectResourceId?: string;
  effectOperation?: "add" | "set" | "toggle";
  effectValue?: number;
  conditionId?: string;
  effectDurationRounds?: number;
  trigger?: "manual" | "roundStart" | "roundEnd";
  target?: "self" | "all" | "selected";
  actionType?: Exclude<RuleActionType, "all">;
};
export type RuleInstance = {
  resourceState: Record<string, RuleResourceState>;
  activeConditions: ActiveCondition[];
  abilityUses: Record<string, number>;
  temporaryHp?: number;
  damageReduction?: number;
};
export type RuleCreature = {
  name: string;
  resources: RuleResource[];
  abilities: RuleAbility[];
  conditions: ConditionDefinition[];
  attributes?: Array<{ id: string; label: string; value: string }>;
  damageDefense?: DamageDefenseProfile;
};

function safeNumber(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}
function clamp(value: number, minimum = 0, maximum = Number.MAX_SAFE_INTEGER): number {
  return Math.min(maximum, Math.max(minimum, Math.floor(value)));
}
function freshId(prefix: string): string {
  return prefix + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
}
function normalizePeriodicEffect(value: unknown): PeriodicConditionEffect | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const row = value as Record<string, unknown>;
  if ((row.type !== "damage" && row.type !== "healing") || typeof row.resourceId !== "string" || !row.resourceId) return undefined;
  return {
    type:row.type,
    resourceId:row.resourceId,
    amount:Math.max(0, safeNumber(row.amount)),
    formula:typeof row.formula === "string" ? row.formula.slice(0, 80) : "",
    damageType:typeof row.damageType === "string" ? row.damageType : ""
  };
}

export function normalizeCondition(value: unknown): ConditionDefinition {
  const row = typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
  return {
    id:typeof row.id === "string" && row.id ? row.id : freshId("condition"),
    name:typeof row.name === "string" ? row.name : "",
    description:typeof row.description === "string" ? row.description : "",
    icon:typeof row.icon === "string" && row.icon ? row.icon.slice(0, 4) : "✦",
    durationRounds:Math.max(0, Math.floor(safeNumber(row.durationRounds))),
    stacking:row.stacking === "stack" || row.stacking === "replace" ? row.stacking : "refresh",
    stateResourceId:typeof row.stateResourceId === "string" ? row.stateResourceId : "",
    stateValue:typeof row.stateValue === "string" ? row.stateValue : "",
    rollModifier:safeNumber(row.rollModifier),
    incomingDamageModifier:safeNumber(row.incomingDamageModifier),
    blockedActionTypes:Array.isArray(row.blockedActionTypes) ? row.blockedActionTypes.filter((item): item is RuleActionType => item === "action" || item === "bonus" || item === "reaction" || item === "free" || item === "all") : [],
    periodicEffect:normalizePeriodicEffect(row.periodicEffect)
  };
}
export function normalizeActiveConditions(value: unknown): ActiveCondition[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item) => typeof item === "object" && item !== null).map((item) => {
    const row = item as Record<string, unknown>;
    return {
      id:typeof row.id === "string" && row.id ? row.id : freshId("active"),
      conditionId:typeof row.conditionId === "string" ? row.conditionId : "",
      name:typeof row.name === "string" ? row.name : "Condição",
      description:typeof row.description === "string" ? row.description : "",
      icon:typeof row.icon === "string" ? row.icon : "✦",
      remainingRounds:row.remainingRounds === null ? null : Math.max(0, Math.floor(safeNumber(row.remainingRounds))),
      stacks:Math.max(1, Math.floor(safeNumber(row.stacks, 1))),
      appliedRound:Math.max(0, Math.floor(safeNumber(row.appliedRound))),
      stateResourceId:typeof row.stateResourceId === "string" ? row.stateResourceId : "",
      previousStateValue:typeof row.previousStateValue === "string" ? row.previousStateValue : undefined,
      stateValue:typeof row.stateValue === "string" ? row.stateValue : undefined,
      rollModifier:safeNumber(row.rollModifier),
      incomingDamageModifier:safeNumber(row.incomingDamageModifier),
      blockedActionTypes:Array.isArray(row.blockedActionTypes) ? row.blockedActionTypes.filter((entry): entry is RuleActionType => entry === "action" || entry === "bonus" || entry === "reaction" || entry === "free" || entry === "all") : [],
      periodicEffect:normalizePeriodicEffect(row.periodicEffect)
    };
  });
}

export function normalizeResourceState(resource: RuleResource, raw?: Partial<RuleResourceState>): RuleResourceState {
  const current = raw && Number.isFinite(Number(raw.current)) ? Number(raw.current) : resource.current;
  const maximum = raw && Number.isFinite(Number(raw.maximum)) ? Number(raw.maximum) : resource.maximum;
  return {
    current:Math.max(0, Math.min(maximum || Number.MAX_SAFE_INTEGER, current)),
    maximum:Math.max(0, maximum),
    value:typeof raw?.value === "string" ? raw.value : resource.value || "",
    enabled:typeof raw?.enabled === "boolean" ? raw.enabled : Boolean(resource.enabled)
  };
}
export function resourceNumericValue(resource: RuleResource, state: RuleResourceState): number {
  if (resource.kind === "number") return safeNumber(state.value);
  if (resource.kind === "bar" || resource.kind === "clock" || resource.kind === "charges" || resource.kind === "countdown" || resource.kind === "dicePool") return safeNumber(state.current);
  return safeNumber(state.value);
}

/** Arithmetic-only calculated resources. References use @{resourceId} or @{attributeId/label}. */
export function evaluateCalculatedValue(
  formula: string,
  resources: RuleResource[],
  states: Record<string, RuleResourceState>,
  attributes: Array<{ id: string; label: string; value: string }> = []
): number | null {
  if (!formula || formula.length > 120) return null;
  const resolved = formula.replace(/@\{([^}]+)\}/g, (_match, id: string) => {
    const resource = resources.find((item) => item.id === id);
    if (resource) return String(resourceNumericValue(resource, normalizeResourceState(resource, states[id])));
    const attribute = attributes.find((item) => item.id === id || item.label.toLowerCase() === id.toLowerCase());
    return attribute ? String(safeNumber(attribute.value)) : "0";
  });
  const tokens = resolved.match(/\s*(?:\d+(?:\.\d+)?|[()+\-*/])\s*/g);
  if (!tokens || tokens.join("").replace(/\s/g, "") !== resolved.replace(/\s/g, "")) return null;
  const clean = tokens.map((token) => token.trim()).filter(Boolean);
  let position = 0;
  function expression(): number {
    let result = term();
    while (clean[position] === "+" || clean[position] === "-") {
      const operator = clean[position++];
      const right = term();
      result = operator === "+" ? result + right : result - right;
    }
    return result;
  }
  function term(): number {
    let result = factor();
    while (clean[position] === "*" || clean[position] === "/") {
      const operator = clean[position++];
      const right = factor();
      if (operator === "/" && right === 0) throw new Error("division by zero");
      result = operator === "*" ? result * right : result / right;
    }
    return result;
  }
  function factor(): number {
    const token = clean[position++];
    if (token === "+" || token === "-") return (token === "-" ? -1 : 1) * factor();
    if (token === "(") {
      const result = expression();
      if (clean[position++] !== ")") throw new Error("unclosed parenthesis");
      return result;
    }
    const result = Number(token);
    if (!Number.isFinite(result)) throw new Error("invalid number");
    return result;
  }
  try {
    const result = expression();
    return position === clean.length && Number.isFinite(result) ? Math.round(result * 100) / 100 : null;
  } catch {
    return null;
  }
}

function restoreConditionState(instance: RuleInstance, condition: ActiveCondition): void {
  if (!condition.stateResourceId || condition.previousStateValue === undefined) return;
  const state = instance.resourceState[condition.stateResourceId];
  if (state && state.value === condition.stateValue) state.value = condition.previousStateValue;
}
function applyConditionSnapshot(active: ActiveCondition, definition: ConditionDefinition): void {
  active.name = definition.name;
  active.description = definition.description;
  active.icon = definition.icon;
  active.rollModifier = safeNumber(definition.rollModifier);
  active.incomingDamageModifier = safeNumber(definition.incomingDamageModifier);
  active.blockedActionTypes = (definition.blockedActionTypes || []).slice();
  active.periodicEffect = definition.periodicEffect ? Object.assign({}, definition.periodicEffect) : undefined;
}
export function applyCondition(
  instance: RuleInstance,
  definition: ConditionDefinition,
  currentRound: number
): { applied: boolean; message: string } {
  if (!instance.activeConditions) instance.activeConditions = [];
  if (!instance.resourceState) instance.resourceState = {};
  const existing = instance.activeConditions.find((item) => item.conditionId === definition.id);
  if (existing && definition.stacking === "stack") {
    applyConditionSnapshot(existing, definition);
    existing.stacks += 1;
    if (definition.durationRounds === 0) existing.remainingRounds = null;
    else if (existing.remainingRounds !== null) existing.remainingRounds = Math.max(existing.remainingRounds, definition.durationRounds);
    existing.appliedRound = currentRound;
    return { applied:true, message:definition.name + " ×" + existing.stacks };
  }
  if (existing && definition.stacking === "refresh") {
    applyConditionSnapshot(existing, definition);
    existing.remainingRounds = definition.durationRounds > 0 ? definition.durationRounds : null;
    existing.appliedRound = currentRound;
    return { applied:true, message:definition.name + " (duração renovada)" };
  }
  if (existing && definition.stacking === "replace") {
    restoreConditionState(instance, existing);
    instance.activeConditions = instance.activeConditions.filter((item) => item.id !== existing.id);
  }
  const previousState = definition.stateResourceId
    ? instance.resourceState[definition.stateResourceId]?.value
    : undefined;
  if (definition.stateResourceId && definition.stateValue !== undefined) {
    const state = instance.resourceState[definition.stateResourceId];
    if (state) state.value = definition.stateValue;
  }
  instance.activeConditions.push({
    id:freshId("active"),
    conditionId:definition.id,
    name:definition.name,
    description:definition.description,
    icon:definition.icon,
    remainingRounds:definition.durationRounds > 0 ? definition.durationRounds : null,
    stacks:1,
    appliedRound:currentRound,
    stateResourceId:definition.stateResourceId || "",
    previousStateValue:previousState,
    stateValue:definition.stateValue,
    rollModifier:safeNumber(definition.rollModifier),
    incomingDamageModifier:safeNumber(definition.incomingDamageModifier),
    blockedActionTypes:(definition.blockedActionTypes || []).slice(),
    periodicEffect:definition.periodicEffect ? Object.assign({}, definition.periodicEffect) : undefined
  });
  return { applied:true, message:definition.name + " aplicada" };
}
export function removeCondition(instance: RuleInstance, activeId: string): boolean {
  const index = instance.activeConditions.findIndex((item) => item.id === activeId);
  if (index < 0) return false;
  const [removed] = instance.activeConditions.splice(index, 1);
  restoreConditionState(instance, removed);
  return true;
}

export type ActionExecutionResult = { ok: boolean; message: string; roll?: DiceRoll };
export function executeAbility(
  ability: RuleAbility,
  creature: RuleCreature,
  instance: RuleInstance,
  currentRound: number
): ActionExecutionResult {
  if (ability.mode === "info" || !ability.mode) return { ok:false, message:"Esta habilidade é apenas informativa." };
  const actionType = ability.actionType || "action";
  const blocker = (instance.activeConditions || []).find((condition) => {
    const blocked = condition.blockedActionTypes || [];
    return blocked.includes("all") || blocked.includes(actionType);
  });
  if (blocker) return { ok:false, message:"A condição " + blocker.name + " impede este tipo de ação." };
  const conditionRollModifier = (instance.activeConditions || []).reduce((sum, condition) => sum + safeNumber(condition.rollModifier) * Math.max(1, condition.stacks || 1), 0);
  const draft = JSON.parse(JSON.stringify(instance)) as RuleInstance;
  if (!draft.resourceState) draft.resourceState = {};
  if (!draft.abilityUses) draft.abilityUses = {};
  if (!draft.activeConditions) draft.activeConditions = [];
  const resources = creature.resources || [];
  let roll: DiceRoll | undefined;
  if (ability.mode === "roll" || (ability.rollFormula && ability.mode === "effect")) {
    try { roll = rollDice(ability.rollFormula || "1d20", safeNumber(ability.rollBonus) + conditionRollModifier); }
    catch { return { ok:false, message:"A fórmula de rolagem é inválida." }; }
  }
  if (ability.mode === "resource" || (ability.cost && ability.resourceId)) {
    const resource = resources.find((item) => item.id === ability.resourceId);
    if (!resource) return { ok:false, message:"O recurso de custo não está configurado." };
    const state = normalizeResourceState(resource, draft.resourceState[resource.id]);
    const cost = clamp(safeNumber(ability.cost));
    const available = resourceNumericValue(resource, state);
    if (available < cost) return { ok:false, message:"Recurso insuficiente: " + resource.name + "." };
    if (resource.kind === "number") state.value = String(available - cost);
    else state.current = available - cost;
    draft.resourceState[resource.id] = state;
  }
  if (ability.mode === "effect") {
    const value = safeNumber(ability.effectValue);
    if (ability.effectTarget === "condition") {
      const condition = (creature.conditions || []).find((item) => item.id === ability.conditionId);
      if (!condition) return { ok:false, message:"A condição escolhida não existe mais na ficha." };
      const applied = applyCondition(draft, Object.assign({}, condition, {
        durationRounds:ability.effectDurationRounds !== undefined ? ability.effectDurationRounds : condition.durationRounds
      }), currentRound);
      draft.abilityUses[ability.id] = safeNumber(draft.abilityUses[ability.id]) + 1;
      Object.assign(instance, draft);
      return { ok:true, message:applied.message + (roll ? " · " + formatDiceRoll(roll, ability.rollOutput || "sum") : ""), roll };
    }
    if (ability.effectTarget === "temporaryHp") {
      draft.temporaryHp = ability.effectOperation === "set" ? Math.max(0, value) : Math.max(0, safeNumber(draft.temporaryHp) + value);
    } else if (ability.effectTarget === "damageReduction") {
      draft.damageReduction = ability.effectOperation === "set" ? Math.max(0, value) : Math.max(0, safeNumber(draft.damageReduction) + value);
    } else if (ability.effectTarget === "resource") {
      const resource = resources.find((item) => item.id === ability.effectResourceId);
      if (!resource) return { ok:false, message:"O recurso de efeito não está configurado." };
      const state = normalizeResourceState(resource, draft.resourceState[resource.id]);
      if (ability.effectOperation === "toggle" && resource.kind === "toggle") state.enabled = !state.enabled;
      else if (resource.kind === "number") {
        const current = safeNumber(state.value);
        state.value = String(ability.effectOperation === "set" ? value : current + value);
      } else if (resource.kind === "state") {
        state.value = String(ability.effectValue ?? "");
      } else {
        state.current = clamp(ability.effectOperation === "set" ? value : state.current + value, 0, state.maximum || Number.MAX_SAFE_INTEGER);
      }
      draft.resourceState[resource.id] = state;
    }
  }
  draft.abilityUses[ability.id] = safeNumber(draft.abilityUses[ability.id]) + 1;
  Object.assign(instance, draft);
  const rollText = roll ? " · " + formatDiceRoll(roll, ability.rollOutput || "sum") : "";
  return { ok:true, message:ability.name + " executada" + rollText, roll };
}

/** Sum of active condition modifiers. Positive incoming-damage values reduce damage; negative values increase it. */
export function conditionIncomingDamageModifier(instance: Pick<RuleInstance, "activeConditions">): number {
  return (instance.activeConditions || []).reduce((sum, condition) =>
    sum + safeNumber(condition.incomingDamageModifier) * Math.max(1, condition.stacks || 1), 0);
}

/** Applies all recurring condition damage/healing once at the end of a round. */
export function applyPeriodicConditionEffects(creature: RuleCreature, instance: RuleInstance, conditions: ActiveCondition[] = instance.activeConditions || []): string[] {
  const messages: string[] = [];
  if (!instance.resourceState) instance.resourceState = {};
  if (!instance.activeConditions) instance.activeConditions = [];
  conditions.forEach((condition) => {
    const effect = condition.periodicEffect;
    if (!effect) return;
    const resource = (creature.resources || []).find((item) => item.id === effect.resourceId && item.kind === "bar");
    if (!resource) return;
    const state = normalizeResourceState(resource, instance.resourceState[resource.id]);
    let amount = effect.amount;
    if (effect.formula.trim()) {
      try { amount = rollDice(effect.formula).total; }
      catch { messages.push(condition.name + ": fórmula recorrente inválida"); return; }
    }
    amount = Math.max(0, Math.floor(amount * Math.max(1, condition.stacks || 1)));
    if (effect.type === "healing") {
      const maximum = state.maximum || Number.MAX_SAFE_INTEGER;
      const before = state.current;
      state.current = Math.min(maximum, state.current + amount);
      messages.push(condition.name + ": +" + (state.current - before));
    } else {
      const adjustedAmount = Math.max(0, amount - conditionIncomingDamageModifier(instance));
      const result = resolveDamage({
        amount:adjustedAmount,
        damageType:effect.damageType,
        defenses:normalizeDamageDefense(creature.damageDefense),
        flatReduction:Math.max(0, safeNumber(instance.damageReduction)),
        temporaryHp:Math.max(0, safeNumber(instance.temporaryHp)),
        currentHp:state.current
      });
      instance.temporaryHp = result.remainingTemporaryHp;
      state.current = result.remainingHp;
      messages.push(condition.name + ": -" + result.healthDamage);
    }
    instance.resourceState[resource.id] = state;
  });
  return messages;
}

/** Finishes the previous round, ticks counters and conditions, then opens the next round. */
export function advanceRoundState(
  encounter: { round?: number; entries: Array<{ template: RuleCreature; instances: Array<RuleInstance> }> }
): { round: number; expired: string[]; ticked: string[]; triggered: string[]; periodic: string[] } {
  const expired: string[] = [];
  const ticked: string[] = [];
  const triggered: string[] = [];
  const periodic: string[] = [];
  const currentRound = Math.max(1, Math.floor(safeNumber(encounter.round, 1)));
  const runTriggers = (trigger: "roundStart" | "roundEnd", round: number): void => {
    encounter.entries.forEach((entry) => entry.instances.forEach((instance) => {
      (entry.template.abilities || []).filter((ability) => ability.trigger === trigger).forEach((ability) => {
        const result = executeAbility(ability, entry.template, instance, round);
        if (result.ok) triggered.push(entry.template.name + ": " + ability.name);
      });
    }));
  };
  encounter.entries.forEach((entry) => entry.instances.forEach((instance) => {
    if (!instance.resourceState) instance.resourceState = {};
    if (!instance.activeConditions) instance.activeConditions = [];
    applyPeriodicConditionEffects(entry.template, instance,
      instance.activeConditions.filter((condition) => condition.remainingRounds === null || condition.appliedRound < currentRound)
    ).forEach((message) => periodic.push(entry.template.name + ": " + message));
    (entry.template.resources || []).filter((resource) => resource.kind === "countdown" && resource.roundDecrement !== 0).forEach((resource) => {
      const state = normalizeResourceState(resource, instance.resourceState[resource.id]);
      const before = state.current;
      state.current = clamp(before - Math.max(1, safeNumber(resource.roundDecrement, 1)));
      instance.resourceState[resource.id] = state;
      if (before > 0 && state.current !== before) ticked.push(entry.template.name + ": " + resource.name);
    });
    instance.activeConditions = instance.activeConditions.filter((condition) => {
      if (condition.remainingRounds === null) return true;
      if (condition.appliedRound >= currentRound) return true;
      condition.remainingRounds = Math.max(0, condition.remainingRounds - 1);
      if (condition.remainingRounds === 0) {
        expired.push(entry.template.name + ": " + condition.name);
        restoreConditionState(instance, condition);
        return false;
      }
      return true;
    });
  }));
  runTriggers("roundEnd", currentRound);
  encounter.round = currentRound + 1;
  runTriggers("roundStart", encounter.round);
  return { round:encounter.round, expired, ticked, triggered, periodic };
}
