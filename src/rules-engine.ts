import { rollDice, formatDiceRoll, type DiceRoll } from "./dice";

export type RuleResourceKind = "bar" | "number" | "text" | "toggle" | "list" | "clock" | "charges" | "countdown" | "dicePool" | "calculated" | "state";
export type RuleResource = {
  id: string; name: string; kind: RuleResourceKind; current: number; maximum: number; value: string; enabled: boolean;
  formula?: string; options?: string[]; roundDecrement?: number; diceSides?: number; isHealth?: boolean;
};
export type RuleResourceState = { current: number; maximum: number; value: string; enabled: boolean };
export type RuleAbility = {
  id: string; name: string; description: string; mode?: "info" | "resource" | "roll" | "effect";
  resourceId?: string; cost?: number; rollFormula?: string; rollOutput?: "sum" | "individual"; rollBonus?: number;
  effectTarget?: "resource" | "temporaryHp" | "damageReduction"; effectResourceId?: string;
  effectOperation?: "add" | "set" | "toggle"; effectValue?: number;
  trigger?: "manual" | "roundStart" | "roundEnd"; target?: "self" | "all" | "selected";
  actionType?: "action" | "bonus" | "reaction" | "free";
};
export type RuleInstance = {
  resourceState: Record<string, RuleResourceState>;
  abilityUses: Record<string, number>;
  temporaryHp?: number;
  damageReduction?: number;
};
export type RuleCreature = {
  name: string; resources: RuleResource[]; abilities: RuleAbility[];
  attributes?: Array<{ id: string; label: string; value: string }>;
  damageDefense?: unknown;
};

function safeNumber(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}
function clamp(value: number, minimum = 0, maximum = Number.MAX_SAFE_INTEGER): number {
  return Math.min(maximum, Math.max(minimum, Math.floor(value)));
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

export type ActionExecutionResult = { ok: boolean; message: string; roll?: DiceRoll };
export function executeAbility(
  ability: RuleAbility,
  creature: RuleCreature,
  instance: RuleInstance,
  _currentRound: number
): ActionExecutionResult {
  if (ability.mode === "info" || !ability.mode) return { ok:false, message:"Esta habilidade é apenas informativa." };

  const draft = JSON.parse(JSON.stringify(instance)) as RuleInstance;
  if (!draft.resourceState) draft.resourceState = {};
  if (!draft.abilityUses) draft.abilityUses = {};
  const resources = creature.resources || [];
  let roll: DiceRoll | undefined;
  if (ability.mode === "roll" || (ability.rollFormula && ability.mode === "effect")) {
    try { roll = rollDice(ability.rollFormula || "1d20", safeNumber(ability.rollBonus)); }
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
    } else {
      return { ok:false, message:"O efeito desta habilidade não é mais compatível. Edite a habilidade na ficha." };
    }
  }

  draft.abilityUses[ability.id] = safeNumber(draft.abilityUses[ability.id]) + 1;
  Object.assign(instance, draft);
  const rollText = roll ? " · " + formatDiceRoll(roll, ability.rollOutput || "sum") : "";
  return { ok:true, message:ability.name + " executada" + rollText, roll };
}

/** Advances countdown resources and executes abilities configured for round boundaries. */
export function advanceRoundState(
  encounter: { round?: number; entries: Array<{ template: RuleCreature; instances: Array<RuleInstance> }> }
): { round: number; ticked: string[]; triggered: string[] } {
  const ticked: string[] = [];
  const triggered: string[] = [];
  const currentRound = Math.max(1, Math.floor(safeNumber(encounter.round, 1)));
  const runTriggers = (trigger: "roundStart" | "roundEnd", round: number): void => {
    encounter.entries.forEach((entry) => entry.instances.forEach((instance) => {
      (entry.template.abilities || []).filter((ability) => ability.trigger === trigger).forEach((ability) => {
        const result = executeAbility(ability, entry.template, instance, round);
        if (result.ok) triggered.push(entry.template.name + ": " + ability.name + (result.roll ? " · " + formatDiceRoll(result.roll, ability.rollOutput || "sum") : ""));
      });
    }));
  };

  encounter.entries.forEach((entry) => entry.instances.forEach((instance) => {
    if (!instance.resourceState) instance.resourceState = {};
    (entry.template.resources || []).filter((resource) => resource.kind === "countdown" && resource.roundDecrement !== 0).forEach((resource) => {
      const state = normalizeResourceState(resource, instance.resourceState[resource.id]);
      const before = state.current;
      state.current = clamp(before - Math.max(1, safeNumber(resource.roundDecrement, 1)));
      instance.resourceState[resource.id] = state;
      if (before > 0 && state.current !== before) ticked.push(entry.template.name + ": " + resource.name);
    });
  }));

  runTriggers("roundEnd", currentRound);
  encounter.round = currentRound + 1;
  runTriggers("roundStart", encounter.round);
  return { round:encounter.round, ticked, triggered };
}
