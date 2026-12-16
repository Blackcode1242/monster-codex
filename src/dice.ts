export type DiceGroup = {
  term: string;
  values: number[];
  kept: number[];
  subtotal: number;
};

export type DiceRoll = {
  formula: string;
  groups: DiceGroup[];
  constants: number[];
  subtotal: number;
  bonus: number;
  total: number;
};

export function rollDice(formula: string, bonus = 0): DiceRoll {
  const compact = formula.replace(/\s+/g, "");
  if (!compact || compact.length > 80) throw new Error("Invalid dice formula");

  let cursor = 0;
  let subtotal = 0;
  let diceCount = 0;
  const groups: DiceGroup[] = [];
  const constants: number[] = [];

  while (cursor < compact.length) {
    let sign = 1;
    if (compact[cursor] === "+" || compact[cursor] === "-") {
      sign = compact[cursor] === "-" ? -1 : 1;
      cursor += 1;
    } else if (cursor !== 0) {
      throw new Error("Expected + or - between dice terms");
    }
    if (cursor >= compact.length) throw new Error("Incomplete dice formula");

    const start = cursor;
    while (cursor < compact.length && /\d/.test(compact[cursor])) cursor += 1;
    const countText = compact.slice(start, cursor);

    if (compact[cursor]?.toLowerCase() === "d") {
      const count = countText ? Number(countText) : 1;
      cursor += 1;
      const sideStart = cursor;
      while (cursor < compact.length && /\d/.test(compact[cursor])) cursor += 1;
      const sidesText = compact.slice(sideStart, cursor);
      const sides = sidesText === "" && compact[cursor] === "%" ? 100 : Number(sidesText);
      if (sidesText === "" && compact[cursor] === "%") cursor += 1;
      if (!Number.isInteger(count) || count < 1 || count > 100 || !Number.isInteger(sides) || sides < 2 || sides > 1000) {
        throw new Error("Dice count or sides are out of range");
      }
      diceCount += count;
      if (diceCount > 200) throw new Error("Too many dice in a single roll");

      let keepMode: "kh" | "kl" | "" = "";
      let keepCount = count;
      const keep = compact.slice(cursor).match(/^(kh|kl)(\d+)/i);
      if (keep) {
        keepMode = keep[1].toLowerCase() as "kh" | "kl";
        keepCount = Number(keep[2]);
        cursor += keep[0].length;
        if (!Number.isInteger(keepCount) || keepCount < 1 || keepCount > count) throw new Error("Invalid keep modifier");
      }

      const values = Array.from({ length:count }, () => Math.floor(Math.random() * sides) + 1);
      const sorted = values.slice().sort((a, b) => keepMode === "kl" ? a - b : b - a);
      const kept = keepMode ? sorted.slice(0, keepCount) : values.slice();
      const groupSubtotal = kept.reduce((sum, value) => sum + value, 0) * sign;
      const notation = (countText || "1") + "d" + (sidesText || "%") + (keepMode ? keepMode + keepCount : "");
      groups.push({ term:(sign < 0 ? "-" : "") + notation, values, kept, subtotal:groupSubtotal });
      subtotal += groupSubtotal;
    } else {
      if (!countText) throw new Error("Expected a number or dice term");
      const value = Number(countText);
      if (!Number.isSafeInteger(value)) throw new Error("Invalid numeric modifier");
      const signed = value * sign;
      constants.push(signed);
      subtotal += signed;
    }
  }

  const safeBonus = Number.isFinite(bonus) ? bonus : 0;
  return { formula, groups, constants, subtotal, bonus:safeBonus, total:subtotal + safeBonus };
}

export function formatDiceRoll(roll: DiceRoll, output: "sum" | "individual"): string {
  const parts = roll.groups.map((group) => {
    const values = output === "individual" ? group.values : [group.kept.reduce((sum, value) => sum + value, 0)];
    const detail = group.values.join(", ");
    const kept = group.kept.length !== group.values.length ? " → " + group.kept.join(", ") : "";
    const term = group.term.replace(/^[+-]/, "");
    const sign = group.term.startsWith("-") ? "−" : "";
    return sign + term + " [" + detail + "]" + kept + (output === "sum" ? " = " + group.kept.reduce((sum, value) => sum + value, 0) : "");
  });
  roll.constants.forEach((value) => parts.push((value < 0 ? "−" : "+") + Math.abs(value)));
  if (roll.bonus !== 0) parts.push((roll.bonus < 0 ? "−" : "+") + Math.abs(roll.bonus));
  return parts.join(" · ") + " = " + roll.total;
}
