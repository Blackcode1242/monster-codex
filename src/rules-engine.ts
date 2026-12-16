import { rollDice, formatDiceRoll, type DiceRoll } from "./dice";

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
};
export type RuleResourceState = { current: number; maximum: number; value: string; enabled: boolean };
export type ConditionDefinition = {
  id: string;
  name: string;
  description: string;
  icon: string;
  durationRounds: number;
  stacking: "refresh" | "stack" | "replace";
  stateResourceId?: string;
  stateValue?: string;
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
};
export type RuleInstance = {
  resourceState: Record<string, RuleResourceState>;
  activeConditions: ActiveCondition[];
  abilityUses: Record<string, number>;
  temporaryHp?: number;
  damageReduction?: number;
};
export type RuleCreature = {
  resources: RuleResource[];
  abilities: RuleAbility[];
  conditions: ConditionDefinition[];
};

function safeNumber(value: unknown, fallback = 0): number {
  const numberValue = Number(value);
  return Number.isFinite(numberValue) ? numberValue : fallback;
}
function clamp(value: number, minimum = 0, maximum = Number.MAX_SAFE_INTEGER): number {
  return Math.min(maximum, Math.max(minimum, Math.floor(value)));
}
export function normalizeCondition(value: unknown): ConditionDefinition {
  const row = typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
  const stacking = row.stacking === "stack" || row.stacking === "replace" ? row.stacking : "refresh";
  return {
    id:typeof row.id === "string" && row.id ? row.id : "condition-" + Math.random().toString(36).slice(2),
    name:typeof row.name === "string" ? row.name : "",
    description:typeof row.description === "string" ? row.description : "",
    icon:typeof row.icon === "string" && row.icon ? row.icon.slice(0, 4) : "✦",
    durationRounds:Math.max(0, Math.floor(safeNumber(row.durationRounds))),
    stacking,
    stateResourceId:typeof row.stateResourceId === "string" ? row.stateResourceId : "",
    stateValue:typeof row.stateValue === "string" ? row.stateValue : ""
  };
}
export function normalizeActiveConditions(value: unknown): ActiveCondition[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item) => typeof item === "object" && item !== null).map((item) => {
    const row = item as Record<string, unknown>;
    return {
      id:typeof row.id === "string" ? row.id : "active-" + Math.random().toString(36).slice(2),
      conditionId:typeof row.conditionId === "string" ? row.conditionId : "",
      name:typeof row.name === "string" ? row.name : "Condição",
      description:typeof row.description === "string" ? row.description : "",
      icon:typeof row.icon === "string" ? row.icon : "✦",
      remainingRounds:row.remainingRounds === null ? null : Math.max(0, Math.floor(safeNumber(row.remainingRounds))),
      stacks:Math.max(1, Math.floor(safeNumber(row.stacks, 1))),
      appliedRound:Math.max(0, Math.floor(safeNumber(row.appliedRound))),
      stateResourceId:typeof row.stateResourceId === "string" ? row.stateResourceId : "",
      previousStateValue:typeof row.previousStateValue === "string" ? row.previousStateValue : undefined
    };
  });
}

/** Safely evaluates arithmetic-only calculated resources. References use @{resourceId} or @{attributeId}. */
export function evaluateCalculatedValue(
  formula: string,
  resources: RuleResource[],
  states: Record<string, RuleResourceState>,
  attributes: Array<{ id: string; label: string; value: string }> = []
): number | null {
  if (!formula || formula.length > 120) return null;
  const resolved = formula.replace(/@\{([^}]+)\}/g, (_match, id: string) => {
    const resource = resources.find((item) => item.id === id);
    if (resource) {
      const state = states[id] || { current:resource.current, maximum:resource.maximum, value:resource.value, enabled:resource.enabled };
      const value = resource.kind === "bar" || resource.kind === "clock" || resource.kind === "charges" || resource.kind === "countdown" || resource.kind === "dicePool"
        ? state.current : Number(state.value);
      return Number.isFinite(value) ? String(value) : "0";
    }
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

export function applyCondition(
  instance: RuleInstance,
  definition: ConditionDefinition,
  currentRound: number
): { applied: boolean; message: string } {
  const existing = instance.activeConditions.find((item) => item.conditionId === definition.id);
  if (existing && definition.stacking === "replace") {
    instance.activeConditions = instance.activeConditions.filter((item) => item.conditionId !== definition.id);
  } else if (existing && definition.stacking === "stack") {
    existing.stacks += 1;
    if (definition.durationRounds > 0) existing.remainingRounds = Math.max(existing.remainingRounds || 0, definition.durationRounds);
    return { applied:true, message:definition.name + " ×" + existing.stacks };
  } else if (existing) {
    existing.remainingRounds = definition.durationRounds > 0 ? definition.durationRounds : null;
    existing.appliedRound = currentRound;
    return { applied:true, message:definition.name + " (duração renovada)" };
  }
  const previousState = definition.stateResourceId
    ? instance.resourceState[definition.stateResourceId]?.value
    : undefined;
  if (definition.stateResourceId && definition.stateValue !== undefined) {
    const state = instance.resourceState[definition.stateResourceId];
    if (state) state.value = definition.stateValue;
  }
  instance.activeConditions.push({
    id:"active-" + Math.random().toString(36).slice(2),
    conditionId:definition.id,
    name:definition.name,
    description:definition.description,
    icon:definition.icon,
    remainingRounds:definition.durationRounds > 0 ? definition.durationRounds : null,
    stacks:1,
    appliedRound:currentRound,
    stateResourceId:definition.stateResourceId || "",
    previousStateValue:previousState
  });
  return { applied:true, message:definition.name + " aplicada" };
}

export function removeCondition(instance: RuleInstance, activeId: string): boolean {
  const index = instance.activeConditions.findIndex((item) => item.id === activeId);
  if (index < 0) return false;
  const [removed] = instance.activeConditions.splice(index, 1);
  if (removed.stateResourceId && removed.previousStateValue !== undefined) {
    const state = instance.resourceState[removed.stateResourceId];
    if (state && state.value === (removed.stateValue || state.value)) state.value = removed.previousStateValue;
  }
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
  if (!instance.resourceState) instance.resourceState = {};
  if (!instance.abilityUses) instance.abilityUses = {};
  if (!instance.activeConditions) instance.activeConditions = [];
  const resources = creature.resources || [];
  if (ability.mode === "resource" || (ability.cost && ability.resourceId)) {
    const resource = resources.find((item) => item.id === ability.resourceId);
    if (!resource) return { ok:false, message:"O recurso de custo não está configurado." };
    const state = instance.resourceState[resource.id] || { current:resource.current, maximum:resource.maximum, value:resource.value, enabled:resource.enabled };
    const cost = clamp(safeNumber(ability.cost));
    const available = resource.kind === "number" ? safeNumber(state.value) : state.current;
    if (available < cost) return { ok:false, message:"Recurso insuficiente: " + resource.name + "." };
    if (resource.kind === "number") state.value = String(available - cost);
    else state.current = available - cost;
    instance.resourceState[resource.id] = state;
  }
  let roll: DiceRoll | undefined;
  if (ability.mode === "roll" || (ability.rollFormula && ability.mode === "effect")) {
    try { roll = rollDice(ability.rollFormula || "1d20", safeNumber(ability.rollBonus)); }
    catch { return { ok:false, message:"A fórmula de rolagem é inválida." }; }
  }
  if (ability.mode === "effect") {
    const value = safeNumber(ability.effectValue);
    if (ability.effectTarget === "condition") {
      const condition = creature.conditions.find((item) => item.id === ability.conditionId);
      if (!condition) return { ok:false, message:"A condição escolhida não existe mais na ficha." };
      const applied = applyCondition(instance, Object.assign({}, condition, { durationRounds:ability.effectDurationRounds ?? condition.durationRounds }), currentRound);
      instance.abilityUses[ability.id] += 1;
      return { ok:true, message:applied.message + (roll ? " · " + formatDiceRoll(roll, ability.rollOutput || "sum") : ""), roll };
    }
    if (ability.effectTarget === "temporaryHp") instance.temporaryHp = ability.effectOperation === "set" ? value : safeNumber(instance.temporaryHp) + value;
    else if (ability.effectTarget === "damageReduction") instance.damageReduction = ability.effectOperation === "set" ? value : safeNumber(instance.damageReduction) + value;
    else if (ability.effectTarget === "resource") {
      const resource = resources.find((item) => item.id === ability.effectResourceId);
      if (!resource) return { ok:false, message:"O recurso de efeito não está configurado." };
      const state = instance.resourceState[resource.id] || { current:resource.current, maximum:resource.maximum, value:resource.value, enabled:resource.enabled };
      if (ability.effectOperation === "toggle" && resource.kind === "toggle") state.enabled = !state.enabled;
      else if (resource.kind === "number") {
        const current = safeNumber(state.value);
        state.value = String(ability.effectOperation === "set" ? value : current + value);
      } else {
        state.current = clamp(ability.effectOperation === "set" ? value : state.current + value, 0, state.maximum || Number.MAX_SAFE_INTEGER);
      }
      instance.resourceState[resource.id] = state;
    }
  }
  instance.abilityUses[ability.id] = safeNumber(instance.abilityUses[ability.id]) + 1;
  const rollText = roll ? " · " + formatDiceRoll(roll, ability.rollOutput || "sum") : "";
  return { ok:true, message:ability.name + " executada" + rollText, roll };
}

/** Advances a round without initiative order: countdowns tick and timed conditions expire. */
export function advanceRoundState(
  encounter: { round?: number; entries: Array<{ template: RuleCreature; instances: Array<RuleInstance> }> }
): { round: number; expired: string[]; ticked: string[]; triggered: string[] } {
  const round = Math.max(0, Math.floor(safeNumber(encounter.round))) + 1;
  encounter.round = round;
  const expired: string[] = [];
  const ticked: string[] = [];
  const triggered: string[] = [];
  encounter.entries.forEach((entry) => entry.instances.forEach((instance) => {
    (entry.template.resources || []).filter((resource) => resource.kind === "countdown").forEach((resource) => {
      const state = instance.resourceState[resource.id] || { current:resource.current, maximum:resource.maximum, value:resource.value, enabled:resource.enabled };
      const before = state.current;
      state.current = clamp(before - Math.max(1, safeNumber(resource.roundDecrement, 1)));
      instance.resourceState[resource.id] = state;
      if (before > 0) ticked.push(entry.template.resources.find((item) => item.id === resource.id)?.name || resource.name);
    });
    instance.activeConditions = (instance.activeConditions || []).filter((condition) => {
      if (condition.remainingRounds === null) return true;
      condition.remainingRounds = Math.max(0, condition.remainingRounds - 1);
      if (condition.remainingRounds === 0) {
        expired.push(condition.name);
        if (condition.stateResourceId && condition.previousStateValue !== undefined) {
          const state = instance.resourceState[condition.stateResourceId];
          if (state) state.value = condition.previousStateValue;
        }
        return false;
      }
      return true;
    });
    (entry.template.abilities || []).filter((ability) => ability.trigger === "roundStart" || ability.trigger === "roundEnd").forEach((ability) => {
      const result = executeAbility(ability, entry.template, instance, round);
      if (result.ok) triggered.push(entry.template.name + ": " + ability.name);
    });
  }));
  return { round, expired, ticked, triggered };
}
