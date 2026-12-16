export type DamageDefenseProfile = {
  resistances: string[];
  vulnerabilities: string[];
  immunities: string[];
};

export type DamageTypeKey =
  | "physical" | "slashing" | "piercing" | "bludgeoning"
  | "fire" | "cold" | "lightning" | "acid" | "poison"
  | "psychic" | "necrotic" | "radiant" | "force" | "thunder";

export const DAMAGE_TYPE_OPTIONS: Array<{ value: DamageTypeKey; labels: Record<"pt" | "es" | "en", string> }> = [
  { value:"physical", labels:{ pt:"Físico", es:"Físico", en:"Physical" } },
  { value:"slashing", labels:{ pt:"Corte", es:"Cortante", en:"Slashing" } },
  { value:"piercing", labels:{ pt:"Perfurante", es:"Perforante", en:"Piercing" } },
  { value:"bludgeoning", labels:{ pt:"Impacto", es:"Contundente", en:"Bludgeoning" } },
  { value:"fire", labels:{ pt:"Fogo", es:"Fuego", en:"Fire" } },
  { value:"cold", labels:{ pt:"Frio", es:"Frío", en:"Cold" } },
  { value:"lightning", labels:{ pt:"Elétrico", es:"Eléctrico", en:"Lightning" } },
  { value:"acid", labels:{ pt:"Ácido", es:"Ácido", en:"Acid" } },
  { value:"poison", labels:{ pt:"Veneno", es:"Veneno", en:"Poison" } },
  { value:"psychic", labels:{ pt:"Psíquico", es:"Psíquico", en:"Psychic" } },
  { value:"necrotic", labels:{ pt:"Necrótico", es:"Necrótico", en:"Necrotic" } },
  { value:"radiant", labels:{ pt:"Radiante", es:"Radiante", en:"Radiant" } },
  { value:"force", labels:{ pt:"Força", es:"Fuerza", en:"Force" } },
  { value:"thunder", labels:{ pt:"Sônico", es:"Sónico", en:"Thunder" } }
];

type RuleLanguage = "pt" | "es" | "en";

export function damageTypeOptions(language: RuleLanguage, selected = ""): string {
  const none = language === "en" ? "Unspecified" : language === "es" ? "Sin tipo" : "Sem tipo";
  return '<option value=""' + (selected ? "" : " selected") + '>' + none + '</option>' +
    DAMAGE_TYPE_OPTIONS.map(function (item) {
      return '<option value="' + item.value + '"' + (selected === item.value ? " selected" : "") + '>' + item.labels[language] + '</option>';
    }).join("");
}

export function damageTypeLabel(value: string, language: RuleLanguage): string {
  const key = normalizeDamageType(value);
  const found = DAMAGE_TYPE_OPTIONS.find(function (item) { return item.value === key; });
  return found ? found.labels[language] : value;
}

function normalizeDamageType(value: unknown): string {
  const source = typeof value === "string" ? value : "";
  const normalized = source.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase().replace(/\s+/g, " ");
  const aliases: Record<string, string> = {
    fisico:"physical", physical:"physical",
    corte:"slashing", cortante:"slashing", slashing:"slashing",
    perfurante:"piercing", piercing:"piercing",
    impacto:"bludgeoning", contundente:"bludgeoning", bludgeoning:"bludgeoning",
    fogo:"fire", fuego:"fire", fire:"fire",
    frio:"cold", cold:"cold",
    eletrico:"lightning", electricidad:"lightning", lightning:"lightning", electric:"lightning",
    acido:"acid", acid:"acid",
    veneno:"poison", poison:"poison",
    psiquico:"psychic", psychic:"psychic",
    necrotico:"necrotic", necrotic:"necrotic",
    radiante:"radiant", radiant:"radiant",
    forca:"force", fuerza:"force", force:"force",
    sonico:"thunder", trueno:"thunder", thunder:"thunder"
  };
  return aliases[normalized] || normalized;
}

export function parseDamageTypes(value: unknown): string[] {
  const items = Array.isArray(value) ? value : typeof value === "string" ? value.split(/[,;\n]/) : [];
  const unique = new Set<string>();
  items.forEach(function (item) {
    const normalized = normalizeDamageType(item);
    if (normalized && normalized !== "none" && normalized !== "untyped") unique.add(normalized);
  });
  return Array.from(unique);
}

export function normalizeDamageDefense(value: unknown): DamageDefenseProfile {
  const source = typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
  return {
    resistances:parseDamageTypes(source.resistances),
    vulnerabilities:parseDamageTypes(source.vulnerabilities),
    immunities:parseDamageTypes(source.immunities)
  };
}

export function formatDamageTypes(value: unknown): string {
  return parseDamageTypes(value).join(", ");
}

export type DamageResolutionInput = {
  amount: number;
  damageType?: string;
  defenses?: DamageDefenseProfile;
  flatReduction?: number;
  temporaryHp?: number;
  currentHp: number;
};

export type DamageResolution = {
  damageType: string;
  immunity: boolean;
  resistance: boolean;
  vulnerability: boolean;
  rawDamage: number;
  afterAffinity: number;
  flatReduction: number;
  afterReduction: number;
  temporaryHpAbsorbed: number;
  healthDamage: number;
  remainingTemporaryHp: number;
  remainingHp: number;
};

/**
 * Shared damage pipeline:
 * immunity/affinity -> flat reduction -> temporary HP -> current HP.
 * Resistance halves (rounded down); vulnerability doubles. Matching resistance
 * and vulnerability cancel each other, while immunity takes precedence.
 */
export function resolveDamage(input: DamageResolutionInput): DamageResolution {
  const rawDamage = Math.max(0, Math.floor(Number.isFinite(input.amount) ? input.amount : 0));
  const type = normalizeDamageType(input.damageType);
  const typed = Boolean(type && type !== "none" && type !== "untyped");
  const defenses = normalizeDamageDefense(input.defenses);
  const immunity = typed && defenses.immunities.indexOf(type) >= 0;
  const resistance = typed && defenses.resistances.indexOf(type) >= 0;
  const vulnerability = typed && defenses.vulnerabilities.indexOf(type) >= 0;
  let afterAffinity = rawDamage;
  if (immunity) afterAffinity = 0;
  else if (resistance !== vulnerability) afterAffinity = resistance ? Math.floor(rawDamage / 2) : rawDamage * 2;
  const flatReduction = immunity ? 0 : Math.min(afterAffinity, Math.max(0, Math.floor(Number(input.flatReduction) || 0)));
  const afterReduction = Math.max(0, afterAffinity - flatReduction);
  const temporary = Math.max(0, Math.floor(Number(input.temporaryHp) || 0));
  const health = Math.max(0, Math.floor(Number(input.currentHp) || 0));
  const temporaryHpAbsorbed = Math.min(temporary, afterReduction);
  const healthDamage = Math.min(health, afterReduction - temporaryHpAbsorbed);
  return {
    damageType:type, immunity, resistance:resistance && !vulnerability, vulnerability:vulnerability && !resistance,
    rawDamage, afterAffinity, flatReduction, afterReduction,
    temporaryHpAbsorbed, healthDamage,
    remainingTemporaryHp:temporary - temporaryHpAbsorbed,
    remainingHp:health - healthDamage
  };
}
