import OBR from "@owlbear-rodeo/sdk";
import "./style.css";

type Creature = {
  id: string;
  name: string;
  system: string;
  category: string;
  description: string;
  createdAt: number;
};

const STORAGE_KEY = "monster-codex:library:v1";
let creatures: Creature[] = [];
let searchTerm = "";

function loadCreatures(): Creature[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) as Creature[] : [];
  } catch {
    return [];
  }
}

function saveCreatures() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(creatures));
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[char] ?? char);
}

function render() {
  const app = document.querySelector<HTMLDivElement>("#app");
  if (!app) return;

  const visible = creatures.filter((creature) =>
    [creature.name, creature.system, creature.category]
      .some((value) => value.toLowerCase().includes(searchTerm.toLowerCase()))
  );

  app.innerHTML = `
    <main class="shell">
      <header class="topbar">
        <div class="brand">
          <div class="brand-mark">MC</div>
          <div>
            <p class="eyebrow">OWLBEAR RODEO · CREATURE DATABASE</p>
            <h1>Monster <span>Codex</span></h1>
          </div>
        </div>
        <span class="version">v0.1.0</span>
      </header>

      <section class="intro">
        <div>
          <p class="eyebrow">BESTIÁRIO</p>
          <h2>Sua biblioteca de criaturas.</h2>
          <p class="muted">Organize fichas reutilizáveis para os seus encontros.</p>
        </div>
        <div class="count"><strong>${creatures.length}</strong><span>CRIATURAS</span></div>
      </section>

      <section class="toolbar">
        <label class="search">
          <span>⌕</span>
          <input id="search" type="search" placeholder="Buscar criatura..." value="${escapeHtml(searchTerm)}" />
        </label>
        <button class="primary" id="new-creature">＋ Nova criatura</button>
      </section>

      <section id="creature-list" class="creature-list">
        ${visible.length ? visible.map((creature) => `
          <article class="creature-card" data-id="${creature.id}">
            <div class="creature-avatar">${escapeHtml(creature.name.slice(0, 1).toUpperCase())}</div>
            <div class="creature-info">
              <h3>${escapeHtml(creature.name)}</h3>
              <p>${escapeHtml(creature.system || "Sistema não definido")} · ${escapeHtml(creature.category || "Sem categoria")}</p>
              ${creature.description ? `<small>${escapeHtml(creature.description)}</small>` : ""}
            </div>
            <div class="card-actions">
              <button class="icon-button edit" data-id="${creature.id}" title="Editar">✎</button>
              <button class="icon-button delete" data-id="${creature.id}" title="Excluir">×</button>
            </div>
          </article>
        `).join("") : `
          <div class="empty-state">
            <div class="empty-emblem">✧</div>
            <h3>${searchTerm ? "Nenhuma criatura encontrada" : "Seu bestiário está vazio"}</h3>
            <p>${searchTerm ? "Tente outro termo de busca." : "Crie sua primeira criatura para começar a montar sua biblioteca."}</p>
            ${searchTerm ? "" : '<button class="secondary" id="empty-new">＋ Criar primeira criatura</button>'}
          </div>
        `}
      </section>
      <footer>MONSTER CODEX <span>·</span> UM BESTIÁRIO PARA QUALQUER SISTEMA</footer>
    </main>

    <dialog id="creature-dialog">
      <form id="creature-form" method="dialog">
        <div class="dialog-heading">
          <div><p class="eyebrow">BIBLIOTECA</p><h2 id="dialog-title">Nova criatura</h2></div>
          <button type="button" class="icon-button" id="dialog-close">×</button>
        </div>
        <input type="hidden" id="creature-id" />
        <label>Nome da criatura<input id="name" maxlength="70" required placeholder="Ex.: Aberração" /></label>
        <div class="form-row">
          <label>Sistema<input id="system" maxlength="40" placeholder="Ex.: Ordem Paranormal" /></label>
          <label>Categoria<input id="category" maxlength="40" placeholder="Ex.: Monstro" /></label>
        </div>
        <label>Descrição<textarea id="description" rows="3" maxlength="240" placeholder="Uma breve descrição (opcional)"></textarea></label>
        <div class="dialog-actions">
          <button type="button" class="secondary" id="cancel">Cancelar</button>
          <button type="submit" class="primary">Salvar criatura</button>
        </div>
      </form>
    </dialog>
  `;

  document.querySelector<HTMLInputElement>("#search")?.addEventListener("input", (event) => {
    searchTerm = (event.target as HTMLInputElement).value;
    const cursor = searchTerm.length;
    render();
    const input = document.querySelector<HTMLInputElement>("#search");
    input?.focus();
    input?.setSelectionRange(cursor, cursor);
  });

  const dialog = document.querySelector<HTMLDialogElement>("#creature-dialog")!;
  const openDialog = (creature?: Creature) => {
    const form = document.querySelector<HTMLFormElement>("#creature-form")!;
    form.reset();
    document.querySelector<HTMLInputElement>("#creature-id")!.value = creature?.id ?? "";
    document.querySelector<HTMLInputElement>("#name")!.value = creature?.name ?? "";
    document.querySelector<HTMLInputElement>("#system")!.value = creature?.system ?? "";
    document.querySelector<HTMLInputElement>("#category")!.value = creature?.category ?? "";
    document.querySelector<HTMLTextAreaElement>("#description")!.value = creature?.description ?? "";
    document.querySelector<HTMLElement>("#dialog-title")!.textContent = creature ? "Editar criatura" : "Nova criatura";
    dialog.showModal();
  };

  document.querySelector("#new-creature")?.addEventListener("click", () => openDialog());
  document.querySelector("#empty-new")?.addEventListener("click", () => openDialog());
  document.querySelector("#dialog-close")?.addEventListener("click", () => dialog.close());
  document.querySelector("#cancel")?.addEventListener("click", () => dialog.close());

  document.querySelectorAll<HTMLButtonElement>(".edit").forEach((button) => {
    button.addEventListener("click", () => {
      const creature = creatures.find((item) => item.id === button.dataset.id);
      if (creature) openDialog(creature);
    });
  });

  document.querySelectorAll<HTMLButtonElement>(".delete").forEach((button) => {
    button.addEventListener("click", () => {
      const creature = creatures.find((item) => item.id === button.dataset.id);
      if (!creature || !confirm(`Excluir "${creature.name}" da biblioteca?`)) return;
      creatures = creatures.filter((item) => item.id !== creature.id);
      saveCreatures();
      render();
    });
  });

  document.querySelector<HTMLFormElement>("#creature-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const id = document.querySelector<HTMLInputElement>("#creature-id")!.value;
    const existing = creatures.find((item) => item.id === id);
    const creature: Creature = {
      id: id || crypto.randomUUID(),
      name: document.querySelector<HTMLInputElement>("#name")!.value.trim(),
      system: document.querySelector<HTMLInputElement>("#system")!.value.trim(),
      category: document.querySelector<HTMLInputElement>("#category")!.value.trim(),
      description: document.querySelector<HTMLTextAreaElement>("#description")!.value.trim(),
      createdAt: existing?.createdAt ?? Date.now()
    };
    if (!creature.name) return;
    if (existing) creatures = creatures.map((item) => item.id === id ? creature : item);
    else creatures.unshift(creature);
    saveCreatures();
    dialog.close();
    render();
  });
}

async function start() {
  creatures = loadCreatures();
  render();

  try {
    await OBR.onReady();
    document.body.classList.add("obr-ready");
    console.info("Monster Codex conectado ao Owlbear Rodeo.");
  } catch (error) {
    console.warn("Monster Codex aberto fora do Owlbear Rodeo.", error);
  }
}

void start();