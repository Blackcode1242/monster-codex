import OBR from "@owlbear-rodeo/sdk";
import "./style.css";

type CreatureAttribute = {
  id: string;
  label: string;
  value: string;
};

type CreatureResource = {
  id: string;
  name: string;
  current: number;
  maximum: number;
};

type CreatureAbility = {
  id: string;
  name: string;
  description: string;
};

type Creature = {
  id: string;
  name: string;
  system: string;
  category: string;
  description: string;
  attributes: CreatureAttribute[];
  resources: CreatureResource[];
  abilities: CreatureAbility[];
  createdAt: number;
};

const APP_VERSION = "0.2.0";
const STORAGE_KEY = "monster-codex:library:v1";

let creatures: Creature[] = [];
let searchTerm = "";
let selectedCategory = "Todas";
let draftAttributes: CreatureAttribute[] = [];
let draftResources: CreatureResource[] = [];
let draftAbilities: CreatureAbility[] = [];

function createId(): string {
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : "mc-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 9);
}

function asText(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asNumber(value: unknown): number {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, number) : 0;
}

function normalizeCreature(value: unknown): Creature | null {
  if (typeof value !== "object" || value === null) return null;
  const row = value as Record<string, unknown>;

  const attributes = Array.isArray(row.attributes)
    ? row.attributes.map((item): CreatureAttribute | null => {
        if (typeof item !== "object" || item === null) return null;
        const entry = item as Record<string, unknown>;
        return {
          id: asText(entry.id) || createId(),
          label: asText(entry.label),
          value: asText(entry.value)
        };
      }).filter((item): item is CreatureAttribute => item !== null && Boolean(item.label || item.value))
    : [];

  const resources = Array.isArray(row.resources)
    ? row.resources.map((item): CreatureResource | null => {
        if (typeof item !== "object" || item === null) return null;
        const entry = item as Record<string, unknown>;
        return {
          id: asText(entry.id) || createId(),
          name: asText(entry.name),
          current: asNumber(entry.current),
          maximum: asNumber(entry.maximum)
        };
      }).filter((item): item is CreatureResource => item !== null && Boolean(item.name))
    : [];

  const abilities = Array.isArray(row.abilities)
    ? row.abilities.map((item): CreatureAbility | null => {
        if (typeof item !== "object" || item === null) return null;
        const entry = item as Record<string, unknown>;
        return {
          id: asText(entry.id) || createId(),
          name: asText(entry.name),
          description: asText(entry.description)
        };
      }).filter((item): item is CreatureAbility => item !== null && Boolean(item.name))
    : [];

  const createdAt = typeof row.createdAt === "number" ? row.createdAt : Date.now();

  return {
    id: asText(row.id) || createId(),
    name: asText(row.name),
    system: asText(row.system),
    category: asText(row.category),
    description: asText(row.description),
    attributes,
    resources,
    abilities,
    createdAt
  };
}

function loadCreatures(): Creature[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map(normalizeCreature)
      .filter((item): item is Creature => item !== null && Boolean(item.name));
  } catch (error) {
    console.warn("Não foi possível carregar a biblioteca do Monster Codex.", error);
    return [];
  }
}

function saveCreatures(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(creatures));
  } catch (error) {
    console.error("Não foi possível salvar a biblioteca do Monster Codex.", error);
    alert("Não foi possível salvar as alterações neste navegador. Verifique o espaço disponível e as permissões de armazenamento.");
  }
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char] ?? char);
}

function matchesSearch(creature: Creature, term: string): boolean {
  const searchable = [
    creature.name,
    creature.system,
    creature.category,
    creature.description,
    ...creature.attributes.flatMap((item) => [item.label, item.value]),
    ...creature.resources.map((item) => item.name),
    ...creature.abilities.flatMap((item) => [item.name, item.description])
  ].join(" ").toLocaleLowerCase("pt-BR");

  return searchable.includes(term.toLocaleLowerCase("pt-BR"));
}

function render(): void {
  const app = document.querySelector<HTMLDivElement>("#app");
  if (!app) return;

  const categories = Array.from(new Set(
    creatures.map((creature) => creature.category.trim()).filter(Boolean)
  )).sort((a, b) => a.localeCompare(b, "pt-BR"));

  if (selectedCategory !== "Todas" && !categories.includes(selectedCategory)) {
    selectedCategory = "Todas";
  }

  const visible = creatures.filter((creature) => {
    const categoryMatches = selectedCategory === "Todas" || creature.category === selectedCategory;
    return categoryMatches && matchesSearch(creature, searchTerm);
  });

  const categoryMarkup = ["Todas", ...categories].map((category) => {
    const active = category === selectedCategory ? " is-active" : "";
    const count = category === "Todas"
      ? creatures.length
      : creatures.filter((creature) => creature.category === category).length;
    return '<button class="filter-tab' + active + '" type="button" data-category="' + escapeHtml(category) + '">' +
      '<span>' + escapeHtml(category) + '</span><small>' + count + '</small></button>';
  }).join("");

  const rowsMarkup = visible.map((creature) => {
    const initial = escapeHtml((creature.name.trim()[0] || "•").toLocaleUpperCase("pt-BR"));
    const system = creature.system ? escapeHtml(creature.system) : "Sistema não definido";
    const category = creature.category ? escapeHtml(creature.category) : "Sem categoria";
    const description = creature.description
      ? '<p class="creature-description">' + escapeHtml(creature.description) + '</p>'
      : "";
    const detailCount = creature.attributes.length + creature.resources.length + creature.abilities.length;

    return '<article class="creature-entry" data-id="' + escapeHtml(creature.id) + '">' +
      '<div class="entry-sigil" aria-hidden="true"><span>' + initial + '</span></div>' +
      '<div class="entry-copy">' +
        '<div class="entry-title-line"><h3>' + escapeHtml(creature.name) + '</h3>' +
          (creature.category ? '<span class="entry-category">' + category + '</span>' : "") +
        '</div>' +
        '<p class="entry-meta">' + system + (creature.category ? ' <span>·</span> ' + category : "") + '</p>' +
        description +
        '<div class="entry-footnote">' + detailCount + ' ' + (detailCount === 1 ? "detalhe de ficha" : "detalhes de ficha") + '</div>' +
      '</div>' +
      '<div class="entry-actions">' +
        '<button class="text-action open-sheet" type="button" data-id="' + escapeHtml(creature.id) + '">Ficha <span>↗</span></button>' +
        '<button class="small-icon edit" type="button" data-id="' + escapeHtml(creature.id) + '" aria-label="Editar ' + escapeHtml(creature.name) + '" title="Editar">✎</button>' +
        '<button class="small-icon delete" type="button" data-id="' + escapeHtml(creature.id) + '" aria-label="Excluir ' + escapeHtml(creature.name) + '" title="Excluir">×</button>' +
      '</div>' +
    '</article>';
  }).join("");

  const emptyMarkup = searchTerm || selectedCategory !== "Todas"
    ? '<div class="empty-state"><div class="empty-mark">⌕</div><h3>Nenhum registro encontrado</h3><p>Altere a busca ou selecione outra categoria para consultar o bestiário.</p></div>'
    : '<div class="empty-state"><div class="empty-mark">✧</div><p class="empty-kicker">PRIMEIRO REGISTRO</p><h3>O bestiário ainda está em branco.</h3><p>Registre uma criatura para começar a construir seu compêndio.</p><button class="button button-primary" id="empty-new" type="button">＋ Registrar criatura</button></div>';

  app.innerHTML =
    '<main class="codex-shell">' +
      '<header class="masthead">' +
        '<div class="brand-lockup">' +
          '<div class="brand-seal" aria-hidden="true">' +
            '<svg viewBox="0 0 64 64" role="presentation">' +
              '<path class="seal-outline" d="M32 5 53 17v27L32 59 11 44V17L32 5Z"/>' +
              '<path class="seal-eye" d="M17 31c4.5-7.3 10-11 15-11s10.5 3.7 15 11c-4.5 7.3-10 11-15 11S21.5 38.3 17 31Z"/>' +
              '<circle class="seal-pupil" cx="32" cy="31" r="5.1"/>' +
              '<path class="seal-mark" d="m23 12 4 5m14-5-4 5M32 43v8"/>' +
            '</svg>' +
          '</div>' +
          '<div class="brand-copy">' +
            '<p class="brand-overline">CADERNO DE CAMPO · ARQUIVO DO MESTRE</p>' +
            '<h1>Monster <span>Codex</span></h1>' +
            '<p class="brand-subtitle">COMPÊNDIO DE CRIATURAS</p>' +
          '</div>' +
        '</div>' +
        '<div class="masthead-side"><span class="edition">EDIÇÃO ' + APP_VERSION + '</span><span class="edition-note">VOLUME I</span></div>' +
      '</header>' +

      '<div class="ornamental-rule"><span>◆</span></div>' +

      '<section class="library-intro">' +
        '<div><p class="section-overline">ARQUIVO / BESTIÁRIO</p><h2>Registro de criaturas</h2>' +
          '<p class="intro-copy">Um catálogo vivo para organizar as entidades dos seus mundos.</p></div>' +
        '<div class="total-records"><strong>' + creatures.length + '</strong><span>REGISTROS</span></div>' +
      '</section>' +

      '<section class="catalogue-tools">' +
        '<label class="search-field"><span aria-hidden="true">⌕</span><input id="search" type="search" placeholder="Buscar por nome, sistema ou conteúdo..." value="' + escapeHtml(searchTerm) + '" autocomplete="off" /></label>' +
        '<button class="button button-primary" id="new-creature" type="button"><span aria-hidden="true">＋</span> Nova criatura</button>' +
      '</section>' +

      '<nav class="category-tabs" aria-label="Filtrar por categoria">' + categoryMarkup + '</nav>' +

      '<section class="catalogue-section">' +
        '<div class="list-heading"><div><span class="section-overline">COLEÇÃO</span><h2>' + (selectedCategory === "Todas" ? "Todas as criaturas" : escapeHtml(selectedCategory)) + '</h2></div>' +
          '<span class="result-count">' + visible.length + ' de ' + creatures.length + '</span></div>' +
        '<div class="creature-list">' + (rowsMarkup || emptyMarkup) + '</div>' +
      '</section>' +

      '<footer class="codex-footer"><span>MONSTER CODEX</span><i>✦</i><span>UM BESTIÁRIO PARA QUALQUER SISTEMA</span></footer>' +
    '</main>' +

    '<dialog id="creature-dialog" class="codex-dialog">' +
      '<form id="creature-form" method="dialog">' +
        '<div class="dialog-head"><div><p class="section-overline">ARQUIVO DO BESTIÁRIO</p><h2 id="dialog-title">Nova criatura</h2><p class="dialog-subtitle">Este registro é um modelo reutilizável da biblioteca.</p></div>' +
          '<button type="button" class="dialog-close" id="dialog-close" aria-label="Fechar">×</button></div>' +
        '<div class="editor-scroll">' +
          '<input type="hidden" id="creature-id" />' +
          '<section class="form-section"><div class="form-section-heading"><span>01</span><h3>Identificação</h3></div>' +
            '<label class="field-label">Nome da criatura<input id="name" maxlength="70" required placeholder="Ex.: Arauto da Ruína" /></label>' +
            '<div class="form-grid"><label class="field-label">Sistema<input id="system" maxlength="60" placeholder="Ex.: Ordem Paranormal" /></label>' +
              '<label class="field-label">Categoria<input id="category" maxlength="40" placeholder="Ex.: Aberração" /></label></div>' +
            '<label class="field-label">Descrição<textarea id="description" rows="3" maxlength="500" placeholder="Origem, aparência ou observações gerais..."></textarea></label>' +
          '</section>' +
          '<section class="form-section"><div class="form-section-heading"><span>02</span><div><h3>Atributos</h3><p>Características com nome e valor livres.</p></div>' +
            '<button type="button" class="add-row" id="add-attribute">＋ Adicionar</button></div><div id="attributes-editor" class="collection-editor"></div></section>' +
          '<section class="form-section"><div class="form-section-heading"><span>03</span><div><h3>Recursos</h3><p>PV, energia ou qualquer recurso definido por você.</p></div>' +
            '<button type="button" class="add-row" id="add-resource">＋ Adicionar</button></div><div id="resources-editor" class="collection-editor"></div></section>' +
          '<section class="form-section"><div class="form-section-heading"><span>04</span><div><h3>Habilidades</h3><p>Registre poderes, ataques e capacidades especiais.</p></div>' +
            '<button type="button" class="add-row" id="add-ability">＋ Adicionar</button></div><div id="abilities-editor" class="collection-editor"></div></section>' +
        '</div>' +
        '<div class="dialog-actions"><button type="button" class="button button-quiet" id="cancel">Cancelar</button><button type="submit" class="button button-primary">Salvar registro</button></div>' +
      '</form>' +
    '</dialog>' +

    '<dialog id="sheet-dialog" class="codex-dialog sheet-dialog">' +
      '<div class="sheet-content"><div class="dialog-head"><div><p class="section-overline">FICHA-MODELO · BIBLIOTECA</p><h2 id="sheet-title">Criatura</h2><p class="dialog-subtitle" id="sheet-subtitle"></p></div>' +
        '<button type="button" class="dialog-close" id="sheet-close" aria-label="Fechar">×</button></div>' +
        '<div id="sheet-body" class="sheet-body"></div>' +
        '<div class="dialog-actions"><button type="button" class="button button-quiet" id="sheet-close-bottom">Fechar</button><button type="button" class="button button-primary" id="sheet-edit">Editar ficha</button></div></div>' +
    '</dialog>';

  bindMainEvents();
}

function bindMainEvents(): void {
  const search = document.querySelector<HTMLInputElement>("#search");
  search?.addEventListener("input", (event) => {
    const target = event.target as HTMLInputElement;
    searchTerm = target.value;
    const cursor = target.selectionStart ?? searchTerm.length;
    render();
    const nextSearch = document.querySelector<HTMLInputElement>("#search");
    nextSearch?.focus();
    nextSearch?.setSelectionRange(cursor, cursor);
  });

  document.querySelectorAll<HTMLButtonElement>("[data-category]").forEach((button) => {
    button.addEventListener("click", () => {
      selectedCategory = button.dataset.category || "Todas";
      render();
    });
  });

  const dialog = document.querySelector<HTMLDialogElement>("#creature-dialog");
  const openNew = () => openEditor();
  document.querySelector("#new-creature")?.addEventListener("click", openNew);
  document.querySelector("#empty-new")?.addEventListener("click", openNew);

  document.querySelector("#dialog-close")?.addEventListener("click", () => dialog?.close());
  document.querySelector("#cancel")?.addEventListener("click", () => dialog?.close());

  document.querySelectorAll<HTMLButtonElement>(".edit").forEach((button) => {
    button.addEventListener("click", () => {
      const creature = creatures.find((item) => item.id === button.dataset.id);
      if (creature) openEditor(creature);
    });
  });

  document.querySelectorAll<HTMLButtonElement>(".delete").forEach((button) => {
    button.addEventListener("click", () => {
      const creature = creatures.find((item) => item.id === button.dataset.id);
      if (!creature) return;
      if (!confirm('Remover "' + creature.name + '" da biblioteca? Esta ação não pode ser desfeita.')) return;
      creatures = creatures.filter((item) => item.id !== creature.id);
      saveCreatures();
      render();
    });
  });

  document.querySelectorAll<HTMLButtonElement>(".open-sheet").forEach((button) => {
    button.addEventListener("click", () => openSheet(button.dataset.id || ""));
  });

  document.querySelector<HTMLFormElement>("#creature-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    saveEditor();
  });
}

function openEditor(creature?: Creature): void {
  const dialog = document.querySelector<HTMLDialogElement>("#creature-dialog");
  const form = document.querySelector<HTMLFormElement>("#creature-form");
  if (!dialog || !form) return;

  form.reset();
  document.querySelector<HTMLInputElement>("#creature-id")!.value = creature?.id ?? "";
  document.querySelector<HTMLInputElement>("#name")!.value = creature?.name ?? "";
  document.querySelector<HTMLInputElement>("#system")!.value = creature?.system ?? "";
  document.querySelector<HTMLInputElement>("#category")!.value = creature?.category ?? "";
  document.querySelector<HTMLTextAreaElement>("#description")!.value = creature?.description ?? "";
  document.querySelector<HTMLElement>("#dialog-title")!.textContent = creature ? "Editar criatura" : "Nova criatura";

  draftAttributes = creature ? creature.attributes.map((item) => ({ ...item })) : [];
  draftResources = creature ? creature.resources.map((item) => ({ ...item })) : [];
  draftAbilities = creature ? creature.abilities.map((item) => ({ ...item })) : [];

  renderEditorCollections();
  if (!dialog.open) dialog.showModal();
}

function renderEditorCollections(): void {
  const attributesHost = document.querySelector<HTMLDivElement>("#attributes-editor");
  const resourcesHost = document.querySelector<HTMLDivElement>("#resources-editor");
  const abilitiesHost = document.querySelector<HTMLDivElement>("#abilities-editor");
  if (!attributesHost || !resourcesHost || !abilitiesHost) return;

  attributesHost.innerHTML = draftAttributes.length
    ? draftAttributes.map((item, index) =>
        '<div class="collection-row attribute-row"><input aria-label="Nome do atributo" data-attribute-field="label" data-index="' + index + '" value="' + escapeHtml(item.label) + '" placeholder="Atributo (ex.: Força)" />' +
        '<input aria-label="Valor do atributo" data-attribute-field="value" data-index="' + index + '" value="' + escapeHtml(item.value) + '" placeholder="Valor" />' +
        '<button type="button" class="remove-row" data-remove-attribute="' + index + '" aria-label="Remover atributo">×</button></div>'
      ).join("")
    : '<p class="collection-empty">Nenhum atributo adicionado.</p>';

  resourcesHost.innerHTML = draftResources.length
    ? draftResources.map((item, index) =>
        '<div class="collection-row resource-row"><input aria-label="Nome do recurso" data-resource-field="name" data-index="' + index + '" value="' + escapeHtml(item.name) + '" placeholder="Recurso (ex.: PV)" />' +
        '<label class="number-field"><span>Atual</span><input type="number" min="0" data-resource-field="current" data-index="' + index + '" value="' + item.current + '" /></label>' +
        '<label class="number-field"><span>Máximo</span><input type="number" min="0" data-resource-field="maximum" data-index="' + index + '" value="' + item.maximum + '" /></label>' +
        '<button type="button" class="remove-row" data-remove-resource="' + index + '" aria-label="Remover recurso">×</button></div>'
      ).join("")
    : '<p class="collection-empty">Nenhum recurso adicionado.</p>';

  abilitiesHost.innerHTML = draftAbilities.length
    ? draftAbilities.map((item, index) =>
        '<div class="ability-editor-row"><div class="ability-editor-top"><input aria-label="Nome da habilidade" data-ability-field="name" data-index="' + index + '" value="' + escapeHtml(item.name) + '" placeholder="Nome da habilidade" />' +
        '<button type="button" class="remove-row" data-remove-ability="' + index + '" aria-label="Remover habilidade">×</button></div>' +
        '<textarea aria-label="Descrição da habilidade" data-ability-field="description" data-index="' + index + '" rows="2" placeholder="Como funciona?">' + escapeHtml(item.description) + '</textarea></div>'
      ).join("")
    : '<p class="collection-empty">Nenhuma habilidade adicionada.</p>';

  document.querySelectorAll<HTMLInputElement>("[data-attribute-field]").forEach((input) => {
    input.addEventListener("input", () => {
      const index = Number(input.dataset.index);
      const field = input.dataset.attributeField as "label" | "value";
      if (draftAttributes[index]) draftAttributes[index][field] = input.value;
    });
  });

  document.querySelectorAll<HTMLInputElement>("[data-resource-field]").forEach((input) => {
    input.addEventListener("input", () => {
      const index = Number(input.dataset.index);
      const field = input.dataset.resourceField as "name" | "current" | "maximum";
      const resource = draftResources[index];
      if (!resource) return;
      if (field === "name") resource.name = input.value;
      else resource[field] = asNumber(input.value);
    });
  });

  document.querySelectorAll<HTMLInputElement>("[data-ability-field='name']").forEach((input) => {
    input.addEventListener("input", () => {
      const index = Number(input.dataset.index);
      if (draftAbilities[index]) draftAbilities[index].name = input.value;
    });
  });

  document.querySelectorAll<HTMLTextAreaElement>("[data-ability-field='description']").forEach((input) => {
    input.addEventListener("input", () => {
      const index = Number(input.dataset.index);
      if (draftAbilities[index]) draftAbilities[index].description = input.value;
    });
  });

  document.querySelectorAll<HTMLButtonElement>("[data-remove-attribute]").forEach((button) => {
    button.addEventListener("click", () => {
      draftAttributes.splice(Number(button.dataset.removeAttribute), 1);
      renderEditorCollections();
    });
  });

  document.querySelectorAll<HTMLButtonElement>("[data-remove-resource]").forEach((button) => {
    button.addEventListener("click", () => {
      draftResources.splice(Number(button.dataset.removeResource), 1);
      renderEditorCollections();
    });
  });

  document.querySelectorAll<HTMLButtonElement>("[data-remove-ability]").forEach((button) => {
    button.addEventListener("click", () => {
      draftAbilities.splice(Number(button.dataset.removeAbility), 1);
      renderEditorCollections();
    });
  });

  document.querySelector<HTMLButtonElement>("#add-attribute")!.onclick = () => {
    draftAttributes.push({ id: createId(), label: "", value: "" });
    renderEditorCollections();
    document.querySelector<HTMLInputElement>('[data-attribute-field="label"][data-index="' + (draftAttributes.length - 1) + '"]')?.focus();
  };

  document.querySelector<HTMLButtonElement>("#add-resource")!.onclick = () => {
    draftResources.push({ id: createId(), name: "", current: 0, maximum: 0 });
    renderEditorCollections();
    document.querySelector<HTMLInputElement>('[data-resource-field="name"][data-index="' + (draftResources.length - 1) + '"]')?.focus();
  };

  document.querySelector<HTMLButtonElement>("#add-ability")!.onclick = () => {
    draftAbilities.push({ id: createId(), name: "", description: "" });
    renderEditorCollections();
    document.querySelector<HTMLInputElement>('[data-ability-field="name"][data-index="' + (draftAbilities.length - 1) + '"]')?.focus();
  };
}

function saveEditor(): void {
  const id = document.querySelector<HTMLInputElement>("#creature-id")!.value;
  const existing = creatures.find((item) => item.id === id);
  const name = document.querySelector<HTMLInputElement>("#name")!.value.trim();
  if (!name) return;

  const creature: Creature = {
    id: id || createId(),
    name,
    system: document.querySelector<HTMLInputElement>("#system")!.value.trim(),
    category: document.querySelector<HTMLInputElement>("#category")!.value.trim(),
    description: document.querySelector<HTMLTextAreaElement>("#description")!.value.trim(),
    attributes: draftAttributes.filter((item) => item.label.trim()).map((item) => ({
      ...item,
      label: item.label.trim(),
      value: item.value.trim()
    })),
    resources: draftResources.filter((item) => item.name.trim()).map((item) => ({
      ...item,
      name: item.name.trim(),
      current: asNumber(item.current),
      maximum: asNumber(item.maximum)
    })),
    abilities: draftAbilities.filter((item) => item.name.trim()).map((item) => ({
      ...item,
      name: item.name.trim(),
      description: item.description.trim()
    })),
    createdAt: existing?.createdAt ?? Date.now()
  };

  if (existing) creatures = creatures.map((item) => item.id === id ? creature : item);
  else creatures.unshift(creature);

  saveCreatures();
  document.querySelector<HTMLDialogElement>("#creature-dialog")?.close();
  selectedCategory = "Todas";
  render();
}

function openSheet(id: string): void {
  const creature = creatures.find((item) => item.id === id);
  const dialog = document.querySelector<HTMLDialogElement>("#sheet-dialog");
  const body = document.querySelector<HTMLDivElement>("#sheet-body");
  if (!creature || !dialog || !body) return;

  document.querySelector<HTMLElement>("#sheet-title")!.textContent = creature.name;
  document.querySelector<HTMLElement>("#sheet-subtitle")!.textContent =
    [creature.system, creature.category].filter(Boolean).join(" · ") || "Sistema e categoria não definidos";

  const attributes = creature.attributes.length
    ? '<section class="sheet-section"><div class="sheet-section-title"><span>01</span><h3>Atributos</h3></div><div class="attribute-grid">' +
      creature.attributes.map((item) => '<div class="attribute-item"><span>' + escapeHtml(item.label) + '</span><strong>' + escapeHtml(item.value || "—") + '</strong></div>').join("") +
      '</div></section>'
    : "";

  const resources = creature.resources.length
    ? '<section class="sheet-section"><div class="sheet-section-title"><span>02</span><h3>Recursos</h3></div><div class="sheet-resource-list">' +
      creature.resources.map((item) => {
        const percent = item.maximum > 0 ? Math.min(100, Math.round((item.current / item.maximum) * 100)) : 0;
        const maximum = item.maximum > 0 ? item.maximum : "—";
        return '<div class="sheet-resource"><div class="resource-label"><strong>' + escapeHtml(item.name) + '</strong><span>' + item.current + ' / ' + maximum + '</span></div>' +
          '<div class="resource-track"><span style="width:' + percent + '%"></span></div></div>';
      }).join("") +
      '</div></section>'
    : "";

  const abilities = creature.abilities.length
    ? '<section class="sheet-section"><div class="sheet-section-title"><span>03</span><h3>Habilidades</h3></div><div class="sheet-ability-list">' +
      creature.abilities.map((item) => '<article class="sheet-ability"><h4>' + escapeHtml(item.name) + '</h4>' +
        (item.description ? '<p>' + escapeHtml(item.description) + '</p>' : '<p class="not-recorded">Descrição não registrada.</p>') +
        '</article>').join("") +
      '</div></section>'
    : "";

  body.innerHTML =
    (creature.description ? '<section class="sheet-description"><p class="section-overline">DESCRIÇÃO</p><p>' + escapeHtml(creature.description) + '</p></section>' : "") +
    (attributes || resources || abilities ? attributes + resources + abilities : '<div class="sheet-empty">Esta ficha ainda não possui atributos, recursos ou habilidades personalizados.</div>') +
    '<p class="sheet-note">Modelo da biblioteca · alterações nesta ficha não representam o estado de um token em combate.</p>';

  document.querySelector<HTMLButtonElement>("#sheet-edit")!.onclick = () => {
    dialog.close();
    openEditor(creature);
  };
  document.querySelector("#sheet-close")!.addEventListener("click", () => dialog.close(), { once: true });
  document.querySelector("#sheet-close-bottom")!.addEventListener("click", () => dialog.close(), { once: true });
  if (!dialog.open) dialog.showModal();
}

function start(): void {
  creatures = loadCreatures();
  render();

  OBR.onReady(() => {
    document.body.classList.add("obr-ready");
    console.info("Monster Codex " + APP_VERSION + " conectado ao Owlbear Rodeo.");
  });
}

start();