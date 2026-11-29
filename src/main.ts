import OBR from "@owlbear-rodeo/sdk";
import "./style.css";
import "./theme.css";
import { renderEncounterManager, renderEncounterInstancePage } from "./encounters";
import { renderMapTokenPopover, removeLegacyCombatPanel } from "./map-views";
import { barMarkup, clockMarkup, symbolFor } from "./ui";
import { setupMapHealthHud, getMapHealthHudSettings, saveMapHealthHudSettings } from "./map-hud";

type Language = "pt" | "es" | "en";
type ResourceKind = "bar" | "number" | "text" | "toggle" | "list" | "clock";
type Attribute = { id: string; label: string; value: string };
type Resource = { id: string; name: string; kind: ResourceKind; current: number; maximum: number; value: string; enabled: boolean; isHealth: boolean };
type Ability = { id: string; name: string; description: string; mode: "info" | "manual" | "resource"; resourceId: string; cost: number };
type Phase = { id: string; name: string; description: string; attributes?: Attribute[]; resources?: Resource[]; abilities?: Ability[] };
type ElementTheme = "blood" | "death" | "knowledge" | "energy";
type Creature = { id: string; name: string; system: string; category: string; description: string; imageUrl: string; element: ElementTheme; attributes: Attribute[]; resources: Resource[]; abilities: Ability[]; phases: Phase[]; createdAt: number };
type ResourceState = { current: number; maximum: number; value: string; enabled: boolean };
type LinkedInstance = { schemaVersion: number; instanceId: string; template: Creature; resourceState: Record<string, ResourceState>; phaseId?: string };

const VERSION = "0.7.0";
const EXTENSION_ID = "com.blackcode1242.monster-codex";
const STORAGE_KEY = "monster-codex:library:v1";
const LANGUAGE_KEY = "monster-codex:language:v1";
const META_KEY = EXTENSION_ID + "/instance";
const CONTEXT_ID = EXTENSION_ID + "/quick-controls";

const copy: Record<Language, Record<string, string>> = {
  pt: {
    navLibrary:"Biblioteca", navEncounters:"Encontros", overline:"CADERNO DE CAMPO · ARQUIVO DO MESTRE", subtitle:"COMPÊNDIO DE CRIATURAS", edition:"EDIÇÃO", volume:"VOLUME I",
    archive:"ARQUIVO / BESTIÁRIO", title:"Registro de criaturas", intro:"Um catálogo vivo para organizar as entidades dos seus mundos.",
    records:"REGISTROS", search:"Buscar por nome, sistema ou conteúdo...", new:"Nova criatura", collection:"COLEÇÃO", all:"Todas as criaturas",
    sheet:"Ficha", edit:"Editar", del:"Excluir", footer:"UM BESTIÁRIO PARA QUALQUER SISTEMA", emptyTitle:"O bestiário ainda está em branco.",
    emptyText:"Registre uma criatura para começar a construir seu compêndio.", addFirst:"Registrar criatura", noneFound:"Nenhum registro encontrado",
    noMatch:"Altere a busca ou selecione outra categoria.", detailOne:"detalhe de ficha", detailMany:"detalhes de ficha", editor:"ARQUIVO DO BESTIÁRIO", editorNew:"Nova criatura", editorEdit:"Editar criatura",
    modelHelp:"Este registro é um modelo reutilizável da biblioteca.", identity:"Identificação", name:"Nome da criatura", system:"Sistema",
    category:"Categoria", description:"Descrição", nameHint:"Ex.: Arauto da Ruína", systemHint:"Ex.: Ordem Paranormal",
    categoryHint:"Ex.: Aberração", descriptionHint:"Origem, aparência ou observações gerais...", attributes:"Atributos",
    attrHelp:"Características com nome e valor livres.", resources:"Recursos", resourceHelp:"PV, energia ou qualquer recurso definido por você.",
    abilities:"Habilidades", abilityHelp:"Registre poderes, ataques e capacidades especiais.", add:"Adicionar", attrHint:"Atributo (ex.: Força)",
    value:"Valor", resourceHint:"Nome do recurso (ex.: PV)", abilityHint:"Nome da habilidade", abilityDesc:"Como funciona?",
    noAttributes:"Nenhum atributo adicionado.", noResourcesEditor:"Nenhum recurso adicionado.", noAbilities:"Nenhuma habilidade adicionada.",
    save:"Salvar registro", cancel:"Cancelar", format:"Formato", bar:"Barra · atual / máximo", number:"Número", text:"Texto",
    toggle:"Alternador · ligado / desligado", list:"Lista · itens em linhas", clock:"Relógio · segmentos", current:"Atual", maximum:"Máximo", on:"Ligado", off:"Desligado",
    model:"FICHA-MODELO · BIBLIOTECA", link:"Vincular ao token selecionado", close:"Fechar", modelNote:"Modelo da biblioteca · alterações aqui não representam o estado de um token em jogo.",
    context:"Acessar ficha", selectOne:"Selecione exatamente um token de personagem no mapa antes de vincular a criatura.",
    notCharacter:"O item selecionado não está na camada de personagens. Selecione um token de personagem.",
    replace:"Este token já possui uma criatura vinculada. Deseja substituir o vínculo e reiniciar os recursos desta instância?",
    linked:"Criatura vinculada ao token. Cada token mantém seus próprios recursos.",
    linkFail:"Não foi possível vincular a criatura. Verifique se você tem permissão para editar este token.",
    instance:"FICHA INDIVIDUAL · TOKEN", instanceIntro:"Estado exclusivo desta instância no encontro.", inGame:"Recursos em jogo",
    saveState:"Salvar estado", saved:"Estado da criatura salvo no token.", saveFail:"Não foi possível salvar o estado no token.",
    gmOnly:"Somente o Mestre pode alterar os recursos desta criatura.", noLink:"Este token não possui uma ficha do Monster Codex vinculada.",
    noToken:"Não foi possível localizar o token nesta cena.", noResourcesInstance:"Esta criatura não possui recursos cadastrados.",
    noAttr:"Nenhum atributo registrado.", noAbility:"Nenhuma habilidade registrada.", language:"IDIOMA", pt:"Português", es:"Español", en:"English",
    resourceNumeric:"Valor numérico", resourceText:"Texto ou estado...", unknownSystem:"Sistema não definido", noCategory:"Sem categoria",
    deleteConfirm:"Remover o registro de {name}? Esta ação não pode ser desfeita.", readSheet:"A ficha individual salva as alterações somente neste token.",
    combat:"Combate", sheetAppearance:"Aparência da ficha", presetCodex:"Códice", presetField:"Caderno de campo", presetMinimal:"Minimalista",
    abilityMode:"Execução da habilidade", abilityInfo:"Informativa / passiva", abilityManual:"Registrar uso manual", abilityResource:"Consumir recurso", abilityResourceSelect:"Recurso utilizado", abilityCost:"Custo",
    phases:"Fases e transformações", phaseHelp:"Configure o que muda quando o Mestre ativa cada fase. Os itens adicionais aparecem apenas enquanto ela estiver ativa.", phaseName:"Nome da fase", phaseDescription:"Descrição da fase", addPhase:"Adicionar fase", noPhases:"Nenhuma fase cadastrada.", phaseContents:"Conteúdo adicional desta fase", phaseAddAttribute:"Adicionar atributo", phaseAddResource:"Adicionar recurso", phaseAddAbility:"Adicionar habilidade", phaseEmpty:"Nenhum item adicional.", activatePhase:"Ativar fase", currentPhase:"Fase atual", element:"Elemento", blood:"Sangue", death:"Morte", knowledge:"Conhecimento", energy:"Energia", portrait:"Retrato da criatura", chooseImage:"Escolher imagem", removeImage:"Remover imagem", imageHelp:"Escolha uma imagem disponível nos assets do Owlbear.", editorIdentity:"Identidade", editorBuild:"Estrutura", editorAbilities:"Habilidades", editorPhases:"Fases", healthDisplay:"Exibir como vida no mapa", quickControls:"Controles rápidos",
    duplicate:"Duplicar ficha", duplicateSuffix:" (cópia)", editorDuplicate:"Criar cópia da criatura", editorTemplate:"Nova criatura · modelo",
    templatesButton:"Modelos prontos", templatesTitle:"Modelos por elemento", templatesHelp:"Escolha um elemento para iniciar uma ficha-base. Os campos são editáveis e não impõem regras de um sistema específico.",
    templateCardHelp:"Tema visual do elemento e barra de PV pronta para configurar.", templateName:"Nova criatura de {element}", healthResourceName:"PV"
  },
  es: {
    navLibrary:"Biblioteca", navEncounters:"Encuentros", overline:"CUADERNO DE CAMPO · ARCHIVO DEL DIRECTOR", subtitle:"COMPENDIO DE CRIATURAS", edition:"EDICIÓN", volume:"VOLUMEN I",
    archive:"ARCHIVO / BESTIARIO", title:"Registro de criaturas", intro:"Un catálogo vivo para organizar las entidades de tus mundos.",
    records:"REGISTROS", search:"Buscar por nombre, sistema o contenido...", new:"Nueva criatura", collection:"COLECCIÓN", all:"Todas las criaturas",
    sheet:"Ficha", edit:"Editar", del:"Eliminar", footer:"UN BESTIARIO PARA CUALQUIER SISTEMA", emptyTitle:"El bestiario todavía está vacío.",
    emptyText:"Registra una criatura para comenzar a construir tu compendio.", addFirst:"Registrar criatura", noneFound:"No se encontraron registros",
    noMatch:"Cambia la búsqueda o selecciona otra categoría.", detailOne:"detalle de ficha", detailMany:"detalles de ficha", editor:"ARCHIVO DEL BESTIARIO", editorNew:"Nueva criatura", editorEdit:"Editar criatura",
    modelHelp:"Este registro es un modelo reutilizable de la biblioteca.", identity:"Identificación", name:"Nombre de la criatura", system:"Sistema",
    category:"Categoría", description:"Descripción", nameHint:"Ej.: Heraldo de la Ruina", systemHint:"Ej.: D&D 5e",
    categoryHint:"Ej.: Aberración", descriptionHint:"Origen, apariencia u observaciones generales...", attributes:"Atributos",
    attrHelp:"Características con nombre y valor libres.", resources:"Recursos", resourceHelp:"PV, energía o cualquier recurso definido por ti.",
    abilities:"Habilidades", abilityHelp:"Registra poderes, ataques y capacidades especiales.", add:"Añadir", attrHint:"Atributo (ej.: Fuerza)",
    value:"Valor", resourceHint:"Nombre del recurso (ej.: PV)", abilityHint:"Nombre de la habilidad", abilityDesc:"¿Cómo funciona?",
    noAttributes:"No se han añadido atributos.", noResourcesEditor:"No se han añadido recursos.", noAbilities:"No se han añadido habilidades.",
    save:"Guardar registro", cancel:"Cancelar", format:"Formato", bar:"Barra · actual / máximo", number:"Número", text:"Texto",
    toggle:"Interruptor · activado / desactivado", list:"Lista · elementos por líneas", clock:"Reloj · segmentos", current:"Actual", maximum:"Máximo", on:"Activado", off:"Desactivado",
    model:"FICHA-MODELO · BIBLIOTECA", link:"Vincular al token seleccionado", close:"Cerrar", modelNote:"Modelo de la biblioteca · los cambios aquí no representan el estado de un token en juego.",
    context:"Abrir ficha", selectOne:"Selecciona exactamente un token de personaje en el mapa antes de vincular la criatura.",
    notCharacter:"El elemento seleccionado no está en la capa de personajes. Selecciona un token de personaje.",
    replace:"Este token ya tiene una criatura vinculada. ¿Quieres reemplazar el vínculo y reiniciar los recursos de esta instancia?",
    linked:"Criatura vinculada al token. Cada token mantiene sus propios recursos.",
    linkFail:"No se pudo vincular la criatura. Comprueba si tienes permiso para editar este token.",
    instance:"FICHA INDIVIDUAL · TOKEN", instanceIntro:"Estado exclusivo de esta instancia en el encuentro.", inGame:"Recursos en juego",
    saveState:"Guardar estado", saved:"Estado de la criatura guardado en el token.", saveFail:"No se pudo guardar el estado en el token.",
    gmOnly:"Solo el Director puede modificar los recursos de esta criatura.", noLink:"Este token no tiene una ficha de Monster Codex vinculada.",
    noToken:"No se pudo localizar el token en esta escena.", noResourcesInstance:"Esta criatura no tiene recursos registrados.",
    noAttr:"No hay atributos registrados.", noAbility:"No hay habilidades registradas.", language:"IDIOMA", pt:"Português", es:"Español", en:"English",
    resourceNumeric:"Valor numérico", resourceText:"Texto o estado...", unknownSystem:"Sistema no definido", noCategory:"Sin categoría",
    deleteConfirm:"¿Eliminar el registro de {name}? Esta acción no se puede deshacer.", readSheet:"La ficha individual guarda los cambios solamente en este token.",
    combat:"Combate", sheetAppearance:"Apariencia de la ficha", presetCodex:"Códice", presetField:"Cuaderno de campo", presetMinimal:"Minimalista",
    abilityMode:"Ejecución de la habilidad", abilityInfo:"Informativa / pasiva", abilityManual:"Registrar uso manual", abilityResource:"Consumir recurso", abilityResourceSelect:"Recurso utilizado", abilityCost:"Coste",
    phases:"Fases y transformaciones", phaseHelp:"Configura qué cambia cuando el Director activa cada fase. Los elementos adicionales solo aparecen mientras está activa.", phaseName:"Nombre de la fase", phaseDescription:"Descripción de la fase", addPhase:"Añadir fase", noPhases:"No hay fases registradas.", phaseContents:"Contenido adicional de esta fase", phaseAddAttribute:"Añadir atributo", phaseAddResource:"Añadir recurso", phaseAddAbility:"Añadir habilidad", phaseEmpty:"No hay elementos adicionales.", activatePhase:"Activar fase", currentPhase:"Fase actual", element:"Elemento", blood:"Sangre", death:"Muerte", knowledge:"Conocimiento", energy:"Energía", portrait:"Retrato de la criatura", chooseImage:"Elegir imagen", removeImage:"Quitar imagen", imageHelp:"Elige una imagen disponible en los assets de Owlbear.", editorIdentity:"Identidad", editorBuild:"Estructura", editorAbilities:"Habilidades", editorPhases:"Fases", healthDisplay:"Mostrar como vida en el mapa", quickControls:"Controles rápidos",
    duplicate:"Duplicar ficha", duplicateSuffix:" (copia)", editorDuplicate:"Crear copia de la criatura", editorTemplate:"Nueva criatura · modelo",
    templatesButton:"Modelos listos", templatesTitle:"Modelos por elemento", templatesHelp:"Elige un elemento para iniciar una ficha base. Los campos son editables y no imponen reglas de un sistema específico.",
    templateCardHelp:"Tema visual del elemento y barra de PV lista para configurar.", templateName:"Nueva criatura de {element}", healthResourceName:"PV"
  },
  en: {
    navLibrary:"Library", navEncounters:"Encounters", overline:"FIELD JOURNAL · GAME MASTER ARCHIVE", subtitle:"CREATURE COMPENDIUM", edition:"EDITION", volume:"VOLUME I",
    archive:"ARCHIVE / BESTIARY", title:"Creature records", intro:"A living catalogue for the entities in your worlds.",
    records:"RECORDS", search:"Search by name, system, or content...", new:"New creature", collection:"COLLECTION", all:"All creatures",
    sheet:"Sheet", edit:"Edit", del:"Delete", footer:"A BESTIARY FOR EVERY SYSTEM", emptyTitle:"Your bestiary is still empty.",
    emptyText:"Record a creature to begin building your compendium.", addFirst:"Record creature", noneFound:"No records found",
    noMatch:"Change your search or select another category.", detailOne:"sheet detail", detailMany:"sheet details", editor:"BESTIARY ARCHIVE", editorNew:"New creature", editorEdit:"Edit creature",
    modelHelp:"This record is a reusable library template.", identity:"Identification", name:"Creature name", system:"Game system",
    category:"Category", description:"Description", nameHint:"e.g. Harbinger of Ruin", systemHint:"e.g. D&D 5e",
    categoryHint:"e.g. Aberration", descriptionHint:"Origin, appearance, or general notes...", attributes:"Attributes",
    attrHelp:"Characteristics with freely defined names and values.", resources:"Resources", resourceHelp:"HP, energy, or any resource you define.",
    abilities:"Abilities", abilityHelp:"Record powers, attacks, and special abilities.", add:"Add", attrHint:"Attribute (e.g. Strength)",
    value:"Value", resourceHint:"Resource name (e.g. HP)", abilityHint:"Ability name", abilityDesc:"How does it work?",
    noAttributes:"No attributes added.", noResourcesEditor:"No resources added.", noAbilities:"No abilities added.",
    save:"Save record", cancel:"Cancel", format:"Format", bar:"Bar · current / maximum", number:"Number", text:"Text",
    toggle:"Toggle · on / off", list:"List · one item per line", clock:"Clock · segments", current:"Current", maximum:"Maximum", on:"On", off:"Off",
    model:"TEMPLATE SHEET · LIBRARY", link:"Link to selected token", close:"Close", modelNote:"Library template · changes here do not represent a token's in-game state.",
    context:"Access sheet", selectOne:"Select exactly one character token on the map before linking this creature.",
    notCharacter:"The selected item is not on the character layer. Select a character token.",
    replace:"This token already has a linked creature. Replace the link and reset this instance's resources?",
    linked:"Creature linked to token. Each token keeps its own resources.",
    linkFail:"Could not link the creature. Check whether you have permission to edit this token.",
    instance:"INDIVIDUAL SHEET · TOKEN", instanceIntro:"State belonging only to this instance in the encounter.", inGame:"In-game resources",
    saveState:"Save state", saved:"Creature state saved to token.", saveFail:"Could not save the state to the token.",
    gmOnly:"Only the Game Master can change this creature's resources.", noLink:"This token does not have a Monster Codex sheet linked.",
    noToken:"Could not find this token in the current scene.", noResourcesInstance:"This creature has no recorded resources.",
    noAttr:"No attributes recorded.", noAbility:"No abilities recorded.", language:"LANGUAGE", pt:"Português", es:"Español", en:"English",
    resourceNumeric:"Numeric value", resourceText:"Text or state...", unknownSystem:"System not defined", noCategory:"No category",
    deleteConfirm:"Remove the {name} record? This action cannot be undone.", readSheet:"The individual sheet saves changes only to this token.",
    combat:"Combat", sheetAppearance:"Sheet appearance", presetCodex:"Codex", presetField:"Field journal", presetMinimal:"Minimal",
    abilityMode:"Ability execution", abilityInfo:"Informational / passive", abilityManual:"Record manual use", abilityResource:"Spend a resource", abilityResourceSelect:"Resource used", abilityCost:"Cost",
    phases:"Phases and transformations", phaseHelp:"Configure what changes when the Game Master activates each phase. Added items appear only while that phase is active.", phaseName:"Phase name", phaseDescription:"Phase description", addPhase:"Add phase", noPhases:"No phases recorded.", phaseContents:"Additional content for this phase", phaseAddAttribute:"Add attribute", phaseAddResource:"Add resource", phaseAddAbility:"Add ability", phaseEmpty:"No additional items.", activatePhase:"Activate phase", currentPhase:"Current phase", element:"Element", blood:"Blood", death:"Death", knowledge:"Knowledge", energy:"Energy", portrait:"Creature portrait", chooseImage:"Choose image", removeImage:"Remove image", imageHelp:"Choose an image already available in Owlbear assets.", editorIdentity:"Identity", editorBuild:"Structure", editorAbilities:"Abilities", editorPhases:"Phases", healthDisplay:"Display as map health", quickControls:"Quick controls",
    duplicate:"Duplicate sheet", duplicateSuffix:" (copy)", editorDuplicate:"Create creature copy", editorTemplate:"New creature · template",
    templatesButton:"Ready templates", templatesTitle:"Templates by element", templatesHelp:"Choose an element to start a base sheet. Fields are editable and do not impose any specific game system rules.",
    templateCardHelp:"Element visual theme and a health bar ready to configure.", templateName:"New {element} creature", healthResourceName:"HP"
  }
};

let lang: Language = "pt";
let creatures: Creature[] = [];
let searchTerm = "";
let selectedCategory = "Todas";
let draftAttributes: Attribute[] = [];
let draftResources: Resource[] = [];
let draftAbilities: Ability[] = [];
let draftPhases: Phase[] = [];
let draftImageUrl = "";

const extra: Record<Language, Record<string, string>> = {
  pt: {
    portraitFromToken:"Usar token selecionado", portraitFromUrl:"Colar link da imagem", portraitApply:"Usar",
    portraitNeedsObr:"Abra a extensão dentro de uma sala do Owlbear para escolher imagens dos seus recursos.",
    portraitPicked:"Retrato definido.", portraitCancelled:"Nenhuma imagem foi escolhida.",
    portraitPickFail:"O seletor do Owlbear não respondeu. Tente \"Usar token selecionado\" ou cole o link da imagem.",
    portraitNoToken:"Selecione no mapa um token que tenha imagem e tente de novo.", portraitBadUrl:"Cole um link que comece com https://",
    chosenElement:"Elemento da criatura", statAttributes:"Atributos", statResources:"Recursos", statAbilities:"Habilidades", statPhases:"Fases",
    libraryKicker:"BESTIÁRIO DO MESTRE", openSheet:"Abrir ficha", vitality:"Vitalidade"
  },
  es: {
    portraitFromToken:"Usar token seleccionado", portraitFromUrl:"Pegar enlace de imagen", portraitApply:"Usar",
    portraitNeedsObr:"Abre la extensión dentro de una sala de Owlbear para elegir imágenes de tus recursos.",
    portraitPicked:"Retrato definido.", portraitCancelled:"No se eligió ninguna imagen.",
    portraitPickFail:"El selector de Owlbear no respondió. Prueba \"Usar token seleccionado\" o pega el enlace de la imagen.",
    portraitNoToken:"Selecciona en el mapa un token con imagen e inténtalo de nuevo.", portraitBadUrl:"Pega un enlace que empiece con https://",
    chosenElement:"Elemento de la criatura", statAttributes:"Atributos", statResources:"Recursos", statAbilities:"Habilidades", statPhases:"Fases",
    libraryKicker:"BESTIARIO DEL DIRECTOR", openSheet:"Abrir ficha", vitality:"Vitalidad"
  },
  en: {
    portraitFromToken:"Use selected token", portraitFromUrl:"Paste image link", portraitApply:"Use",
    portraitNeedsObr:"Open the extension inside an Owlbear room to pick images from your assets.",
    portraitPicked:"Portrait set.", portraitCancelled:"No image was chosen.",
    portraitPickFail:"The Owlbear picker did not respond. Try \"Use selected token\" or paste the image link.",
    portraitNoToken:"Select a token with an image on the map and try again.", portraitBadUrl:"Paste a link starting with https://",
    chosenElement:"Creature element", statAttributes:"Attributes", statResources:"Resources", statAbilities:"Abilities", statPhases:"Phases",
    libraryKicker:"GAME MASTER BESTIARY", openSheet:"Open sheet", vitality:"Vitality"
  }
};

const hudWords: Record<Language, Record<string, string>> = {
  pt: {
    nav:"HUD", title:"Configuração do HUD", intro:"Defina como as informações de vida das criaturas aparecem para você e para os jogadores.",
    visibility:"Visibilidade para jogadores", gmOnly:"Só mestre", gmOnlyHelp:"Somente o Mestre visualiza o HUD. Os jogadores não veem indicadores de vida.",
    statusOnly:"Só estado", statusOnlyHelp:"O Mestre vê os valores completos. Os jogadores veem Saudável, Ferida, Crítica ou Sem vida, sem números ou barra proporcional.",
    followMovement:"Acompanhar movimento", followMovementHelp:"O HUD acompanha o token quando ele é movimentado.",
    followVisibility:"Acompanhar visibilidade", followVisibilityHelp:"O HUD respeita quando o token é ocultado ou exibido.",
    deleteWithToken:"Remover junto com o token", deleteWithTokenHelp:"O HUD é removido quando o token correspondente é excluído.",
    duplicate:"Prevenção de duplicação", duplicateHelp:"Ativa automaticamente. O Monster Codex mantém somente um HUD por token.",
    save:"Salvar configurações", cancel:"Cancelar", saved:"Configurações do HUD salvas para esta sala.",
    saveError:"Não foi possível salvar as configurações do HUD.", roomRequired:"Abra o Monster Codex dentro de uma sala do Owlbear para configurar o HUD.",
    readOnly:"Somente o Mestre pode alterar estas configurações.", style:"Estilo da barra", elemental:"Elemental", minimal:"Minimalista", custom:"Personalizado", customColors:"Cores por estado", healthy:"Saudável", wounded:"Ferida", critical:"Crítica", zero:"Sem vida"
  },
  es: {
    nav:"HUD", title:"Configuración del HUD", intro:"Define cómo se muestra la información de vida de las criaturas para ti y para los jugadores.",
    visibility:"Visibilidad para jugadores", gmOnly:"Solo director", gmOnlyHelp:"Solo el Director ve el HUD. Los jugadores no ven indicadores de vida.",
    statusOnly:"Solo estado", statusOnlyHelp:"El Director ve los valores completos. Los jugadores solo ven Saludable, Herida, Crítica o Sin vida, sin números ni barra proporcional.",
    followMovement:"Seguir movimiento", followMovementHelp:"El HUD acompaña al token cuando se mueve.",
    followVisibility:"Seguir visibilidad", followVisibilityHelp:"El HUD respeta cuando el token se oculta o se muestra.",
    deleteWithToken:"Eliminar junto con el token", deleteWithTokenHelp:"El HUD se elimina cuando se borra el token correspondiente.",
    duplicate:"Prevenir duplicados", duplicateHelp:"Siempre activo. Monster Codex mantiene un solo HUD por token.",
    save:"Guardar configuración", cancel:"Cancelar", saved:"Configuración del HUD guardada para esta sala.",
    saveError:"No se pudo guardar la configuración del HUD.", roomRequired:"Abre Monster Codex dentro de una sala de Owlbear para configurar el HUD.",
    readOnly:"Solo el Director puede cambiar esta configuración.", style:"Estilo de la barra", elemental:"Elemental", minimal:"Minimalista", custom:"Personalizado", customColors:"Colores por estado", healthy:"Saludable", wounded:"Herida", critical:"Crítica", zero:"Sin vida"
  },
  en: {
    nav:"HUD", title:"HUD settings", intro:"Choose how creature health information appears to you and your players.",
    visibility:"Player visibility", gmOnly:"GM only", gmOnlyHelp:"Only the Game Master sees the HUD. Players see no health indicators.",
    statusOnly:"Status only", statusOnlyHelp:"The GM sees full values. Players see Healthy, Wounded, Critical or Zero HP, without numbers or a proportional bar.",
    followMovement:"Follow movement", followMovementHelp:"The HUD follows the token when it moves.",
    followVisibility:"Follow visibility", followVisibilityHelp:"The HUD follows the token when it is hidden or shown.",
    deleteWithToken:"Remove with token", deleteWithTokenHelp:"The HUD is removed when its associated token is deleted.",
    duplicate:"Prevent duplicates", duplicateHelp:"Always active. Monster Codex keeps only one HUD per token.",
    save:"Save settings", cancel:"Cancel", saved:"HUD settings saved for this room.",
    saveError:"Could not save HUD settings.", roomRequired:"Open Monster Codex inside an Owlbear room to configure the HUD.",
    readOnly:"Only the Game Master can change these settings.", style:"Bar style", elemental:"Elemental", minimal:"Minimal", custom:"Custom", customColors:"Status colors", healthy:"Healthy", wounded:"Wounded", critical:"Critical", zero:"Zero HP"
  }
};
function htr(key: string): string { return hudWords[lang][key] || hudWords.pt[key] || key; }

function tr(key: string): string { return copy[lang][key] || extra[lang][key] || copy.pt[key] || extra.pt[key] || key; }
function createId(): string { return crypto.randomUUID ? crypto.randomUUID() : "mc-" + Date.now() + Math.random().toString(36).slice(2); }
function esc(value: string): string {
  return value.replace(/[&<>"']/g, function (c) {
    const map: Record<string, string> = { "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" };
    return map[c] || c;
  });
}
function num(value: unknown): number { const n = Number(value); return Number.isFinite(n) ? Math.max(0, n) : 0; }
function text(value: unknown): string { return typeof value === "string" ? value : ""; }
function kind(value: unknown): ResourceKind { return value === "number" || value === "text" || value === "toggle" || value === "list" || value === "clock" ? value : "bar"; }
function elementTheme(value: unknown, legacy?: unknown): ElementTheme {
  if (value === "blood" || value === "death" || value === "knowledge" || value === "energy") return value;
  if (legacy === "field") return "blood";
  if (legacy === "minimal") return "death";
  return "knowledge";
}
function elementSymbol(value: ElementTheme): string { return symbolFor(value); }
function portraitMarkup(c: Pick<Creature, "name" | "imageUrl" | "element">, className = "entry-portrait"): string {
  return c.imageUrl
    ? '<img class="' + className + '" src="' + esc(c.imageUrl) + '" alt="' + esc(c.name) + '"/>'
    : '<div class="' + className + ' element-portrait element-' + c.element + '">' + elementSymbol(c.element) + '</div>';
}

function normalizeAttribute(value: unknown): Attribute {
  const row = (value || {}) as Record<string, unknown>;
  return { id:text(row.id) || createId(), label:text(row.label), value:text(row.value) };
}
function normalizeResource(value: unknown): Resource {
  const row = (value || {}) as Record<string, unknown>;
  const resourceKind = kind(row.kind);
  const current = num(row.current);
  return {
    id:text(row.id) || createId(), name:text(row.name), kind:resourceKind, current,
    maximum:num(row.maximum),
    value:typeof row.value === "string" ? row.value : (resourceKind === "number" ? String(current) : ""),
    enabled:typeof row.enabled === "boolean" ? row.enabled : false,
    isHealth:typeof row.isHealth === "boolean" ? row.isHealth : false
  };
}
function normalizeAbility(value: unknown): Ability {
  const row = (value || {}) as Record<string, unknown>;
  const mode: Ability["mode"] = row.mode === "manual" || row.mode === "resource" ? row.mode : "info";
  return { id:text(row.id) || createId(), name:text(row.name), description:text(row.description), mode, resourceId:text(row.resourceId), cost:num(row.cost) };
}
function normalizePhase(value: unknown): Phase {
  const row = (value || {}) as Record<string, unknown>;
  return {
    id:text(row.id) || createId(), name:text(row.name), description:text(row.description),
    attributes:Array.isArray(row.attributes) ? row.attributes.map(normalizeAttribute).filter(function (item) { return Boolean(item.label || item.value); }) : [],
    resources:Array.isArray(row.resources) ? row.resources.map(normalizeResource).filter(function (item) { return Boolean(item.name); }) : [],
    abilities:Array.isArray(row.abilities) ? row.abilities.map(normalizeAbility).filter(function (item) { return Boolean(item.name); }) : []
  };
}
function normalizeCreature(value: unknown): Creature | null {
  if (typeof value !== "object" || value === null) return null;
  const row = value as Record<string, unknown>;
  const attributes: Attribute[] = Array.isArray(row.attributes) ? row.attributes.map(normalizeAttribute).filter(function (item) { return Boolean(item.label || item.value); }) : [];
  const resources: Resource[] = Array.isArray(row.resources) ? row.resources.map(normalizeResource).filter(function (item) { return Boolean(item.name); }) : [];
  if (!resources.some(function (resource) { return resource.isHealth; })) {
    const health = resources.find(function (resource) {
      return resource.kind === "bar" && /^(pv|hp|vida|vitalidade|pontos?\s+de\s+vida|health)$/i.test(resource.name.trim());
    }) || resources.find(function (resource) { return resource.kind === "bar"; });
    if (health) health.isHealth = true;
  }
  const abilities: Ability[] = Array.isArray(row.abilities) ? row.abilities.map(normalizeAbility).filter(function (item) { return Boolean(item.name); }) : [];
  return {
    id:text(row.id) || createId(), name:text(row.name), system:text(row.system), category:text(row.category),
    description:text(row.description), imageUrl:text(row.imageUrl), element:elementTheme(row.element, row.sheetPreset), attributes, resources, abilities,
    phases:Array.isArray(row.phases) ? row.phases.map(normalizePhase).filter(function (item) { return Boolean(item.name); }) : [],
    createdAt:typeof row.createdAt === "number" ? row.createdAt : Date.now()
  };
}

function load(): Creature[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.map(normalizeCreature).filter(function (v): v is Creature { return v !== null && Boolean(v.name); }) : [];
  } catch { return []; }
}
function save(): boolean {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(creatures)); return true; }
  catch (error) { console.error(error); alert("Monster Codex: could not save changes in this browser."); return false; }
}
function storeLanguage(value: Language): void { lang = value; try { localStorage.setItem(LANGUAGE_KEY, value); } catch { /* keep session preference */ } }

function render(): void {
  const app = document.querySelector<HTMLDivElement>("#app");
  if (!app) return;
  const categories = Array.from(new Set(creatures.map(function (c) { return c.category.trim(); }).filter(Boolean))).sort();
  if (selectedCategory !== "Todas" && categories.indexOf(selectedCategory) < 0) selectedCategory = "Todas";
  const visible = creatures.filter(function (c) {
    const matches = [c.name, c.system, c.category, c.description].concat(c.attributes.map(function (a) { return a.label + " " + a.value; }), c.resources.map(function (r) { return r.name; }), c.abilities.map(function (a) { return a.name + " " + a.description; })).join(" ").toLowerCase().indexOf(searchTerm.toLowerCase()) >= 0;
    return matches && (selectedCategory === "Todas" || c.category === selectedCategory);
  });
  let tabs = '<button class="filter-tab' + (selectedCategory === "Todas" ? " is-active" : "") + '" data-category="Todas" type="button">' + tr("all") + '<small>' + creatures.length + '</small></button>';
  categories.forEach(function (cat) {
    const count = creatures.filter(function (c) { return c.category === cat; }).length;
    tabs += '<button class="filter-tab' + (selectedCategory === cat ? " is-active" : "") + '" data-category="' + esc(cat) + '" type="button">' + esc(cat) + '<small>' + count + '</small></button>';
  });
  let rows = "";
  visible.forEach(function (c) {
    const count = c.attributes.length + c.resources.length + c.abilities.length;
    const chip = function (glyph: string, label: string, n: number): string { return n ? '<span class="stat-chip" title="' + esc(label) + '"><i>' + glyph + '</i>' + n + '</span>' : ""; };
    rows += '<article class="creature-card element-' + c.element + '" data-element="' + c.element + '"><div class="card-art">' + portraitMarkup(c, "card-portrait") + '<span class="card-element"><i>' + elementSymbol(c.element) + '</i>' + esc(tr(c.element)) + '</span></div><div class="card-body"><h3>' + esc(c.name) + '</h3><p class="card-meta">' + esc([c.system || tr("unknownSystem"), c.category].filter(Boolean).join(" · ")) + '</p>' + (c.description ? '<p class="card-description">' + esc(c.description) + '</p>' : "") + '<div class="card-stats">' + chip("❖", tr("statAttributes"), c.attributes.length) + chip("▰", tr("statResources"), c.resources.length) + chip("✧", tr("statAbilities"), c.abilities.length) + chip("◐", tr("statPhases"), c.phases.length) + '</div></div><div class="card-actions"><button class="card-open open-sheet" data-id="' + esc(c.id) + '" type="button">' + tr("openSheet") + ' <span>↗</span></button><button class="small-icon edit" data-id="' + esc(c.id) + '" type="button" title="' + tr("edit") + '">✎</button><button class="small-icon duplicate" data-duplicate-id="' + esc(c.id) + '" type="button" title="' + tr("duplicate") + '" aria-label="' + tr("duplicate") + '">⧉</button><button class="small-icon delete" data-id="' + esc(c.id) + '" type="button" title="' + tr("del") + '">×</button></div></article>';
  });
  const empty = visible.length ? rows : (searchTerm || selectedCategory !== "Todas"
    ? '<div class="empty-state"><div class="empty-mark">⌕</div><h3>' + tr("noneFound") + '</h3><p>' + tr("noMatch") + '</p></div>'
    : '<div class="empty-state"><div class="empty-mark">✧</div><h3>' + tr("emptyTitle") + '</h3><p>' + tr("emptyText") + '</p><button class="button button-primary" id="empty-new" type="button">＋ ' + tr("addFirst") + '</button></div>');

  app.innerHTML = '<main class="codex-shell"><header class="masthead"><div class="brand-lockup"><div class="brand-seal"><svg viewBox="0 0 64 64"><path class="seal-outline" d="M32 5 53 17v27L32 59 11 44V17L32 5Z"/><path class="seal-eye" d="M17 31c4.5-7.3 10-11 15-11s10.5 3.7 15 11c-4.5 7.3-10 11-15 11S21.5 38.3 17 31Z"/><circle class="seal-pupil" cx="32" cy="31" r="5.1"/><path class="seal-mark" d="m23 12 4 5m14-5-4 5M32 43v8"/></svg></div><div class="brand-copy"><span class="brand-kicker">' + tr("libraryKicker") + '</span><h1>Monster <span>Codex</span></h1><p class="brand-sub">' + tr("subtitle") + '</p></div></div><div class="masthead-side"><label class="language-picker"><span>' + tr("language") + '</span><select id="language-select"><option value="pt" ' + (lang === "pt" ? "selected" : "") + '>Português</option><option value="es" ' + (lang === "es" ? "selected" : "") + '>Español</option><option value="en" ' + (lang === "en" ? "selected" : "") + '>English</option></select></label><span class="edition">' + VERSION + '</span></div></header><nav class="main-navigation"><button type="button" class="main-nav-button is-current" id="show-library">' + tr("navLibrary") + '</button><button type="button" class="main-nav-button" id="show-encounters">' + tr("navEncounters") + '</button><button type="button" class="main-nav-button" id="show-hud-settings">' + htr("nav") + '</button></nav><section class="library-intro"><div><h2>' + tr("title") + '</h2></div><div class="total-records"><strong>' + creatures.length + '</strong><span>' + tr("records") + '</span></div></section><section class="catalogue-tools"><label class="search-field"><span>⌕</span><input id="search" type="search" placeholder="' + tr("search") + '" value="' + esc(searchTerm) + '" /></label><button class="button button-primary" id="new-creature" type="button">＋ ' + tr("new") + '</button><button class="button button-quiet" id="creature-templates" type="button">' + tr("templatesButton") + '</button></section><nav class="category-tabs">' + tabs + '</nav><section class="catalogue-section"><div class="list-heading"><h2>' + (selectedCategory === "Todas" ? tr("all") : esc(selectedCategory)) + '</h2><span class="result-count">' + visible.length + ' / ' + creatures.length + '</span></div><div class="creature-list">' + empty + '</div></section></main>' +
  '<dialog id="creature-dialog" class="codex-dialog creature-editor-dialog"><form id="creature-form" method="dialog"><div class="dialog-head"><div><h2 id="dialog-title">' + tr("editorNew") + '</h2></div><button type="button" class="dialog-close" id="dialog-close">×</button></div><nav class="editor-tabs"><button type="button" class="editor-tab is-active" data-editor-tab="identity">' + tr("editorIdentity") + '</button><button type="button" class="editor-tab" data-editor-tab="build">' + tr("editorBuild") + '</button><button type="button" class="editor-tab" data-editor-tab="abilities">' + tr("editorAbilities") + '</button><button type="button" class="editor-tab" data-editor-tab="phases">' + tr("editorPhases") + '</button></nav><div class="editor-scroll"><input type="hidden" id="creature-id"/>' +
  '<section class="editor-panel is-active" data-editor-panel="identity"><div class="identity-editor-grid"><div class="portrait-editor"><div id="creature-portrait-preview" class="portrait-preview"><span>✧</span></div><strong>' + tr("portrait") + '</strong><p>' + tr("imageHelp") + '</p><div class="portrait-actions"><button type="button" class="button button-quiet" id="choose-image">' + tr("chooseImage") + '</button><button type="button" class="button button-quiet" id="image-from-token">' + tr("portraitFromToken") + '</button><button type="button" class="button button-quiet" id="image-from-url">' + tr("portraitFromUrl") + '</button><button type="button" class="text-action" id="remove-image">' + tr("removeImage") + '</button></div><div class="portrait-url-row" id="portrait-url-row" hidden><input id="portrait-url" type="url" placeholder="https://..."/><button type="button" class="button button-primary" id="portrait-url-apply">' + tr("portraitApply") + '</button></div><p class="portrait-status" id="portrait-status" role="status"></p></div><div class="identity-fields"><label class="field-label">' + tr("name") + '<input id="name" maxlength="70" required placeholder="' + tr("nameHint") + '"/></label><div class="form-grid"><label class="field-label">' + tr("system") + '<input id="system" maxlength="60" placeholder="' + tr("systemHint") + '"/></label><label class="field-label">' + tr("category") + '<input id="category" maxlength="40" placeholder="' + tr("categoryHint") + '"/></label></div><label class="field-label">' + tr("description") + '<textarea id="description" rows="4" maxlength="500" placeholder="' + tr("descriptionHint") + '"></textarea></label><div class="field-label element-field"><span>' + tr("element") + '</span><input type="hidden" id="creature-element" value="knowledge"/><div class="element-picker" id="element-picker">' + (["blood", "death", "knowledge", "energy"] as ElementTheme[]).map(function (el) { return '<button type="button" class="element-choice element-' + el + '" data-element-choice="' + el + '"><i>' + elementSymbol(el) + '</i><b>' + tr(el) + '</b></button>'; }).join("") + '</div></div></div></div></section>' +
  '<section class="editor-panel" data-editor-panel="build"><section class="form-section"><div class="form-section-heading"><div><h3>' + tr("attributes") + '</h3><p>' + tr("attrHelp") + '</p></div><button type="button" class="add-row" id="add-attribute">＋ ' + tr("add") + '</button></div><div id="attributes-editor" class="collection-editor"></div></section><section class="form-section"><div class="form-section-heading"><div><h3>' + tr("resources") + '</h3><p>' + tr("resourceHelp") + '</p></div><button type="button" class="add-row" id="add-resource">＋ ' + tr("add") + '</button></div><div id="resources-editor" class="collection-editor"></div></section></section>' +
  '<section class="editor-panel" data-editor-panel="abilities"><section class="form-section"><div class="form-section-heading"><div><h3>' + tr("abilities") + '</h3><p>' + tr("abilityHelp") + '</p></div><button type="button" class="add-row" id="add-ability">＋ ' + tr("add") + '</button></div><div id="abilities-editor" class="collection-editor"></div></section></section>' +
  '<section class="editor-panel" data-editor-panel="phases"><section class="form-section"><div class="form-section-heading"><div><h3>' + tr("phases") + '</h3><p>' + tr("phaseHelp") + '</p></div><button type="button" class="add-row" id="add-phase">＋ ' + tr("addPhase") + '</button></div><div id="phases-editor" class="collection-editor"></div></section></section></div><div class="dialog-actions"><button type="button" class="button button-quiet" id="cancel">' + tr("cancel") + '</button><button type="submit" class="button button-primary">' + tr("save") + '</button></div></form></dialog>' +
  '<dialog id="templates-dialog" class="codex-dialog templates-dialog"><div class="dialog-head templates-dialog-head"><div><h2>' + tr("templatesTitle") + '</h2><p class="dialog-subtitle">' + tr("templatesHelp") + '</p></div><button type="button" class="dialog-close" id="templates-close">×</button></div><div class="element-template-grid">' + (["blood", "death", "knowledge", "energy"] as ElementTheme[]).map(function (element) { return '<button type="button" class="element-template-card element-' + element + '" data-template-element="' + element + '"><span class="element-template-mark">' + elementSymbol(element) + '</span><span class="element-template-copy"><strong>' + tr(element) + '</strong><small>' + tr("templateCardHelp") + '</small></span><span class="element-template-arrow">→</span></button>'; }).join("") + '</div><div class="dialog-actions"><button type="button" class="button button-quiet" id="templates-cancel">' + tr("cancel") + '</button></div></dialog>' +
  '<dialog id="sheet-dialog" class="codex-dialog sheet-dialog"><div class="sheet-content"><div class="dialog-head"><div><h2 id="sheet-title">Ficha</h2><p class="dialog-subtitle" id="sheet-subtitle"></p></div><button type="button" class="dialog-close" id="sheet-close">×</button></div><div id="sheet-body" class="sheet-body"></div><div class="dialog-actions sheet-actions"><button type="button" class="button button-quiet" id="sheet-close-bottom">' + tr("close") + '</button><button type="button" class="button button-quiet" id="sheet-link">' + tr("link") + '</button><button type="button" class="button button-quiet" id="sheet-duplicate">' + tr("duplicate") + '</button><button type="button" class="button button-primary" id="sheet-edit">' + tr("edit") + '</button></div></div></dialog>' +
  '<dialog id="hud-settings-dialog" class="codex-dialog hud-settings-dialog"><form method="dialog"><div class="dialog-head"><div><h2>' + htr("title") + '</h2><p class="dialog-subtitle">' + htr("intro") + '</p></div><button type="button" class="dialog-close" id="hud-settings-close">×</button></div><div class="hud-settings-body"><label class="hud-setting-field"><span>' + htr("style") + '</span><select id="hud-style"><option value="elemental">' + htr("elemental") + '</option><option value="minimal">' + htr("minimal") + '</option><option value="custom">' + htr("custom") + '</option></select></label><div class="hud-custom-colors" id="hud-custom-colors"><strong>' + htr("customColors") + '</strong><div class="hud-color-grid"><label>' + htr("healthy") + '<input type="color" id="hud-color-healthy"/></label><label>' + htr("wounded") + '<input type="color" id="hud-color-wounded"/></label><label>' + htr("critical") + '<input type="color" id="hud-color-critical"/></label><label>' + htr("zero") + '<input type="color" id="hud-color-zero"/></label></div></div><label class="hud-setting-field"><span>' + htr("visibility") + '</span><select id="hud-visibility"><option value="gm-only">' + htr("gmOnly") + '</option><option value="status">' + htr("statusOnly") + '</option></select></label><p class="hud-setting-help" id="hud-visibility-help">' + htr("gmOnlyHelp") + '</p><label class="hud-setting-switch"><span><strong>' + htr("followMovement") + '</strong><small>' + htr("followMovementHelp") + '</small></span><input type="checkbox" id="hud-follow-movement"/></label><label class="hud-setting-switch"><span><strong>' + htr("followVisibility") + '</strong><small>' + htr("followVisibilityHelp") + '</small></span><input type="checkbox" id="hud-follow-visibility"/></label><label class="hud-setting-switch"><span><strong>' + htr("deleteWithToken") + '</strong><small>' + htr("deleteWithTokenHelp") + '</small></span><input type="checkbox" id="hud-delete-with-token"/></label><div class="hud-setting-fixed"><strong>' + htr("duplicate") + '</strong><small>' + htr("duplicateHelp") + '</small><span>✓</span></div><p class="hud-settings-readonly" id="hud-settings-readonly" hidden>' + htr("readOnly") + '</p></div><div class="dialog-actions"><button type="button" class="button button-quiet" id="hud-settings-cancel">' + htr("cancel") + '</button><button type="button" class="button button-primary" id="hud-settings-save">' + htr("save") + '</button></div></form></dialog>';

  bindMain();
}


async function openHudSettings(): Promise<void> {
  if (!OBR.isReady) { alert(htr("roomRequired")); return; }
  const dialog = document.querySelector<HTMLDialogElement>("#hud-settings-dialog");
  const visibility = document.querySelector<HTMLSelectElement>("#hud-visibility");
  const movement = document.querySelector<HTMLInputElement>("#hud-follow-movement");
  const visibilityFollow = document.querySelector<HTMLInputElement>("#hud-follow-visibility");
  const remove = document.querySelector<HTMLInputElement>("#hud-delete-with-token");
  const saveButton = document.querySelector<HTMLButtonElement>("#hud-settings-save");
  const readonly = document.querySelector<HTMLElement>("#hud-settings-readonly");
  const style = document.querySelector<HTMLSelectElement>("#hud-style");
  const customColors = document.querySelector<HTMLElement>("#hud-custom-colors");
  const colorInputs = (["healthy","wounded","critical","zero"] as const).map(function (tone) { return document.querySelector<HTMLInputElement>("#hud-color-" + tone); });
  if (!dialog || !visibility || !movement || !visibilityFollow || !remove || !saveButton || !style || colorInputs.some(function (input) { return !input; })) return;
  try {
    const [settings, role] = await Promise.all([getMapHealthHudSettings(), OBR.player.getRole()]);
    const editable = role === "GM";
    visibility.value = settings.visibility;
    movement.checked = settings.followMovement;
    visibilityFollow.checked = settings.followVisibility;
    remove.checked = settings.deleteWithToken;
    style.value = settings.style;
    (["healthy","wounded","critical","zero"] as const).forEach(function (tone, index) { colorInputs[index]!.value = settings.colors[tone]; });
    if (customColors) customColors.hidden = settings.style !== "custom";
    [visibility, movement, visibilityFollow, remove, style].concat(colorInputs as HTMLInputElement[]).forEach(function (input) { input.disabled = !editable; });
    saveButton.hidden = !editable;
    if (readonly) readonly.hidden = editable;
    const help = document.querySelector<HTMLElement>("#hud-visibility-help");
    if (help) help.textContent = htr(settings.visibility === "status" ? "statusOnlyHelp" : "gmOnlyHelp");
    if (!dialog.open) dialog.showModal();
  } catch (error) {
    console.error("Monster Codex: HUD settings could not be opened.", error);
    alert(htr("roomRequired"));
  }
}

function bindMain(): void {
  document.querySelector<HTMLSelectElement>("#language-select")?.addEventListener("change", function (event) {
    const value = (event.target as HTMLSelectElement).value;
    if (value === "pt" || value === "es" || value === "en") { storeLanguage(value); render(); void setupContextMenu(); }
  });
  document.querySelector("#show-encounters")?.addEventListener("click", function () { void renderEncounterManager(creatures, lang, function () { render(); }); });
  document.querySelector("#show-hud-settings")?.addEventListener("click", function () { void openHudSettings(); });
  document.querySelector("#hud-settings-close")?.addEventListener("click", function () { document.querySelector<HTMLDialogElement>("#hud-settings-dialog")?.close(); });
  document.querySelector("#hud-settings-cancel")?.addEventListener("click", function () { document.querySelector<HTMLDialogElement>("#hud-settings-dialog")?.close(); });
  document.querySelector<HTMLSelectElement>("#hud-style")?.addEventListener("change", function (event) { const host = document.querySelector<HTMLElement>("#hud-custom-colors"); if (host) host.hidden = (event.target as HTMLSelectElement).value !== "custom"; });
  document.querySelector<HTMLSelectElement>("#hud-visibility")?.addEventListener("change", function (event) {
    const selected = (event.target as HTMLSelectElement).value;
    const help = document.querySelector<HTMLElement>("#hud-visibility-help");
    if (help) help.textContent = htr(selected === "status" ? "statusOnlyHelp" : "gmOnlyHelp");
  });
  document.querySelector("#hud-settings-save")?.addEventListener("click", async function () {
    const visibility = document.querySelector<HTMLSelectElement>("#hud-visibility")?.value;
    const followMovement = document.querySelector<HTMLInputElement>("#hud-follow-movement")?.checked;
    const followVisibility = document.querySelector<HTMLInputElement>("#hud-follow-visibility")?.checked;
    const deleteWithToken = document.querySelector<HTMLInputElement>("#hud-delete-with-token")?.checked;
    const style = document.querySelector<HTMLSelectElement>("#hud-style")?.value;
    const colors = { healthy:document.querySelector<HTMLInputElement>("#hud-color-healthy")?.value || "#55b982", wounded:document.querySelector<HTMLInputElement>("#hud-color-wounded")?.value || "#d5a34b", critical:document.querySelector<HTMLInputElement>("#hud-color-critical")?.value || "#de665c", zero:document.querySelector<HTMLInputElement>("#hud-color-zero")?.value || "#9a8d9d" };
    try {
      await saveMapHealthHudSettings({ visibility:visibility === "status" ? "status" : "gm-only", followMovement:!!followMovement, followVisibility:!!followVisibility, deleteWithToken:!!deleteWithToken, style:style === "minimal" || style === "custom" ? style : "elemental", colors });
      document.querySelector<HTMLDialogElement>("#hud-settings-dialog")?.close();
      alert(htr("saved"));
    } catch (error) {
      console.error("Monster Codex: HUD settings could not be saved.", error);
      alert(htr("saveError"));
    }
  });
  document.querySelectorAll<HTMLButtonElement>("[data-editor-tab]").forEach(function (button) {
    button.addEventListener("click", function () {
      const tab = button.dataset.editorTab || "identity";
      document.querySelectorAll("[data-editor-tab]").forEach(function (item) { item.classList.toggle("is-active", (item as HTMLElement).dataset.editorTab === tab); });
      document.querySelectorAll("[data-editor-panel]").forEach(function (panel) { panel.classList.toggle("is-active", (panel as HTMLElement).dataset.editorPanel === tab); });
    });
  });
  document.querySelector<HTMLInputElement>("#search")?.addEventListener("input", function (event) {
    searchTerm = (event.target as HTMLInputElement).value;
    const pos = searchTerm.length; render();
    const input = document.querySelector<HTMLInputElement>("#search"); input?.focus(); input?.setSelectionRange(pos, pos);
  });
  document.querySelectorAll<HTMLButtonElement>("[data-category]").forEach(function (button) {
    button.addEventListener("click", function () { selectedCategory = button.dataset.category || "Todas"; render(); });
  });
  const dialog = document.querySelector<HTMLDialogElement>("#creature-dialog");
  const templatesDialog = document.querySelector<HTMLDialogElement>("#templates-dialog");
  document.querySelector("#creature-templates")?.addEventListener("click", function () { if (templatesDialog && !templatesDialog.open) templatesDialog.showModal(); });
  document.querySelector("#templates-close")?.addEventListener("click", function () { templatesDialog?.close(); });
  document.querySelector("#templates-cancel")?.addEventListener("click", function () { templatesDialog?.close(); });
  document.querySelectorAll<HTMLButtonElement>("[data-template-element]").forEach(function (button) {
    button.addEventListener("click", function () {
      const element = button.dataset.templateElement as ElementTheme | undefined;
      if (element !== "blood" && element !== "death" && element !== "knowledge" && element !== "energy") return;
      templatesDialog?.close();
      openEditor(undefined, "template", element);
    });
  });
  document.querySelector("#new-creature")?.addEventListener("click", function () { openEditor(); });
  document.querySelector("#empty-new")?.addEventListener("click", function () { openEditor(); });
  document.querySelector("#dialog-close")?.addEventListener("click", function () { dialog?.close(); });
  document.querySelector("#cancel")?.addEventListener("click", function () { dialog?.close(); });
  function portraitNote(message: string, bad = false): void {
    const note = document.querySelector<HTMLElement>("#portrait-status");
    if (!note) return;
    note.textContent = message; note.classList.toggle("is-error", bad);
  }
  function takePortrait(url: string): void {
    draftImageUrl = url; renderPortraitPreview(); portraitNote(tr("portraitPicked"));
  }
  document.querySelector("#choose-image")?.addEventListener("click", async function () {
    if (!OBR.isReady) { portraitNote(tr("portraitNeedsObr"), true); return; }
    portraitNote("");
    try {
      const chosen = await OBR.assets.downloadImages(false);
      const image = chosen && chosen[0];
      if (!image || !image.image || !image.image.url) { portraitNote(tr("portraitCancelled")); return; }
      takePortrait(image.image.url);
    } catch (error) {
      console.error("Monster Codex: image selection failed.", error);
      portraitNote(tr("portraitPickFail"), true);
    }
  });
  document.querySelector("#image-from-token")?.addEventListener("click", async function () {
    if (!OBR.isReady) { portraitNote(tr("portraitNeedsObr"), true); return; }
    try {
      const selection = await OBR.player.getSelection();
      const items = selection && selection.length ? await OBR.scene.items.getItems(selection) : [];
      const withImage = items.find(function (item) { return (item as unknown as { image?: { url?: string } }).image?.url; }) as unknown as { image: { url: string } } | undefined;
      if (!withImage) { portraitNote(tr("portraitNoToken"), true); return; }
      takePortrait(withImage.image.url);
    } catch (error) { console.error("Monster Codex: token portrait failed.", error); portraitNote(tr("portraitNoToken"), true); }
  });
  document.querySelector("#image-from-url")?.addEventListener("click", function () {
    const row = document.querySelector<HTMLElement>("#portrait-url-row");
    if (row) { row.hidden = !row.hidden; if (!row.hidden) document.querySelector<HTMLInputElement>("#portrait-url")?.focus(); }
  });
  document.querySelector("#portrait-url-apply")?.addEventListener("click", function () {
    const input = document.querySelector<HTMLInputElement>("#portrait-url");
    const value = (input?.value || "").trim();
    if (!/^https?:\/\//i.test(value)) { portraitNote(tr("portraitBadUrl"), true); return; }
    takePortrait(value);
    const row = document.querySelector<HTMLElement>("#portrait-url-row"); if (row) row.hidden = true;
  });
  document.querySelectorAll<HTMLButtonElement>("[data-element-choice]").forEach(function (button) {
    button.addEventListener("click", function () {
      const field = document.querySelector<HTMLInputElement>("#creature-element");
      if (!field) return;
      field.value = button.dataset.elementChoice || "knowledge";
      field.dispatchEvent(new Event("change"));
    });
  });
  document.querySelector("#remove-image")?.addEventListener("click", function () { draftImageUrl = ""; renderPortraitPreview(); });
  document.querySelector<HTMLSelectElement>("#creature-element")?.addEventListener("change", renderPortraitPreview);
  document.querySelector<HTMLInputElement>("#name")?.addEventListener("input", renderPortraitPreview);
  document.querySelectorAll<HTMLButtonElement>("[data-duplicate-id]").forEach(function (button) {
    button.addEventListener("click", function () {
      const source = creatures.find(function (c) { return c.id === button.dataset.duplicateId; });
      if (source) duplicateCreature(source);
    });
  });
  document.querySelectorAll<HTMLButtonElement>(".edit").forEach(function (button) {
    button.addEventListener("click", function () { const found = creatures.find(function (c) { return c.id === button.dataset.id; }); if (found) openEditor(found); });
  });
  document.querySelectorAll<HTMLButtonElement>(".delete").forEach(function (button) {
    button.addEventListener("click", function () {
      const found = creatures.find(function (c) { return c.id === button.dataset.id; });
      if (!found || !confirm(tr("deleteConfirm").replace("{name}", found.name))) return;
      creatures = creatures.filter(function (c) { return c.id !== found.id; }); if (save()) render();
    });
  });
  document.querySelectorAll<HTMLButtonElement>(".open-sheet").forEach(function (button) {
    button.addEventListener("click", function () { openSheet(button.dataset.id || ""); });
  });
  document.querySelector<HTMLFormElement>("#creature-form")?.addEventListener("submit", function (event) { event.preventDefault(); saveEditor(); });
}

function openEditor(creature?: Creature, mode: "new" | "duplicate" | "template" | "edit" = creature ? "edit" : "new", templateElement?: ElementTheme): void {
  const dialog = document.querySelector<HTMLDialogElement>("#creature-dialog");
  const form = document.querySelector<HTMLFormElement>("#creature-form");
  if (!dialog || !form) return;
  form.reset();
  document.querySelector<HTMLInputElement>("#creature-id")!.value = creature?.id || "";
  const selectedElement = creature?.element || templateElement || "knowledge";
  document.querySelector<HTMLInputElement>("#name")!.value = creature?.name || (mode === "template" ? tr("templateName").replace("{element}", tr(selectedElement)) : "");
  document.querySelector<HTMLInputElement>("#system")!.value = creature?.system || "";
  document.querySelector<HTMLInputElement>("#category")!.value = creature?.category || "";
  document.querySelector<HTMLTextAreaElement>("#description")!.value = creature?.description || "";
  document.querySelector<HTMLInputElement>("#creature-element")!.value = selectedElement;
  draftImageUrl = creature?.imageUrl || "";
  const urlRow = document.querySelector<HTMLElement>("#portrait-url-row"); if (urlRow) urlRow.hidden = true;
  const portraitStatus = document.querySelector<HTMLElement>("#portrait-status"); if (portraitStatus) portraitStatus.textContent = "";
  document.querySelector<HTMLElement>("#dialog-title")!.textContent = mode === "duplicate" ? tr("editorDuplicate") : mode === "template" ? tr("editorTemplate") : creature ? tr("editorEdit") : tr("editorNew");
  draftAttributes = creature ? creature.attributes.map(function (v) { return Object.assign({}, v); }) : [];
  draftResources = creature ? creature.resources.map(function (v) { return Object.assign({}, v); }) : (mode === "template" ? [{ id:createId(), name:tr("healthResourceName"), kind:"bar", current:0, maximum:0, value:"", enabled:false, isHealth:true }] : []);
  draftAbilities = creature ? creature.abilities.map(function (v) { return Object.assign({ mode:"info" as const, resourceId:"", cost:0 }, v); }) : [];
  draftPhases = creature ? (creature.phases || []).map(function (v) { return { id:v.id, name:v.name, description:v.description, attributes:(v.attributes || []).map(function (a) { return Object.assign({}, a); }), resources:(v.resources || []).map(function (r) { return Object.assign({}, r); }), abilities:(v.abilities || []).map(function (a) { return Object.assign({}, a); }) }; }) : [];
  renderCollections();
  renderPortraitPreview();
  document.querySelectorAll("[data-editor-tab]").forEach(function (item) { item.classList.toggle("is-active", (item as HTMLElement).dataset.editorTab === "identity"); });
  document.querySelectorAll("[data-editor-panel]").forEach(function (item) { item.classList.toggle("is-active", (item as HTMLElement).dataset.editorPanel === "identity"); });
  if (!dialog.open) dialog.showModal();
}

function renderPortraitPreview(): void {
  const host = document.querySelector<HTMLDivElement>("#creature-portrait-preview");
  if (!host) return;
  const name = document.querySelector<HTMLInputElement>("#name")?.value || "";
  const element = (document.querySelector<HTMLSelectElement>("#creature-element")?.value || "knowledge") as ElementTheme;
  host.className = "portrait-preview element-" + element;
  document.querySelectorAll<HTMLElement>("[data-element-choice]").forEach(function (button) { button.classList.toggle("is-active", button.dataset.elementChoice === element); });
  host.innerHTML = draftImageUrl
    ? '<img src="' + esc(draftImageUrl) + '" alt="' + esc(name) + '"/>'
    : '<span>' + elementSymbol(element) + '</span>';
}

function renderCollections(): void {
  const ah = document.querySelector<HTMLDivElement>("#attributes-editor");
  const rh = document.querySelector<HTMLDivElement>("#resources-editor");
  const bh = document.querySelector<HTMLDivElement>("#abilities-editor");
  if (!ah || !rh || !bh) return;

  ah.innerHTML = draftAttributes.length ? draftAttributes.map(function (v, i) {
    return '<div class="collection-row attribute-row"><input data-attr="label" data-index="' + i + '" value="' + esc(v.label) + '" placeholder="' + tr("attrHint") + '"/><input data-attr="value" data-index="' + i + '" value="' + esc(v.value) + '" placeholder="' + tr("value") + '"/><button type="button" class="remove-row" data-remove-attr="' + i + '">×</button></div>';
  }).join("") : '<p class="collection-empty">' + tr("noAttributes") + '</p>';

  rh.innerHTML = draftResources.length ? draftResources.map(function (v, i) {
    let kindOptions = '<option value="bar" ' + (v.kind === "bar" ? "selected" : "") + '>' + tr("bar") + '</option><option value="number" ' + (v.kind === "number" ? "selected" : "") + '>' + tr("number") + '</option><option value="text" ' + (v.kind === "text" ? "selected" : "") + '>' + tr("text") + '</option><option value="toggle" ' + (v.kind === "toggle" ? "selected" : "") + '>' + tr("toggle") + '</option><option value="list" ' + (v.kind === "list" ? "selected" : "") + '>' + tr("list") + '</option><option value="clock" ' + (v.kind === "clock" ? "selected" : "") + '>' + tr("clock") + '</option>';
    let valueInputs = "";
    if (v.kind === "bar" || v.kind === "clock") valueInputs = '<label class="number-field"><span>' + tr("current") + '</span><input type="number" min="0" data-resource="current" data-index="' + i + '" value="' + v.current + '"/></label><label class="number-field"><span>' + tr("maximum") + '</span><input type="number" min="0" data-resource="maximum" data-index="' + i + '" value="' + v.maximum + '"/></label>';
    else if (v.kind === "number") valueInputs = '<input class="resource-single-value" type="number" data-resource="value" data-index="' + i + '" value="' + esc(v.value) + '" placeholder="' + tr("resourceNumeric") + '"/>';
    else if (v.kind === "text") valueInputs = '<input class="resource-single-value" type="text" data-resource="value" data-index="' + i + '" value="' + esc(v.value) + '" placeholder="' + tr("resourceText") + '"/>';
    else if (v.kind === "list") valueInputs = '<textarea class="resource-list-editor" rows="3" data-resource="value" data-index="' + i + '" placeholder="' + tr("list") + '">' + esc(v.value) + '</textarea>';
    else valueInputs = '<label class="toggle-editor"><input type="checkbox" data-resource="enabled" data-index="' + i + '" ' + (v.enabled ? "checked" : "") + '/><span>' + (v.enabled ? tr("on") : tr("off")) + '</span></label>';
    const healthChoice = v.kind === "bar" ? '<label class="resource-health-choice"><input type="checkbox" data-resource="isHealth" data-index="' + i + '" ' + (v.isHealth ? "checked" : "") + '/><span>' + tr("healthDisplay") + '</span></label>' : "";
    return '<div class="resource-editor-row"><div class="resource-editor-head"><input data-resource="name" data-index="' + i + '" value="' + esc(v.name) + '" placeholder="' + tr("resourceHint") + '"/><label class="resource-kind-label"><span>' + tr("format") + '</span><select data-resource-kind data-index="' + i + '">' + kindOptions + '</select></label><button type="button" class="remove-row" data-remove-resource="' + i + '">×</button></div><div class="resource-editor-values">' + valueInputs + '</div>' + healthChoice + '</div>';
  }).join("") : '<p class="collection-empty">' + tr("noResourcesEditor") + '</p>';

  bh.innerHTML = draftAbilities.length ? draftAbilities.map(function (v, i) {
    const resourceOptions = draftResources.filter(function (r) { return r.kind === "bar" || r.kind === "number" || r.kind === "clock"; }).map(function (r) {
      return '<option value="' + esc(r.id) + '" ' + (v.resourceId === r.id ? "selected" : "") + '>' + esc(r.name) + '</option>';
    }).join("");
    const modeOptions = '<option value="info" ' + (v.mode === "info" ? "selected" : "") + '>' + tr("abilityInfo") + '</option><option value="manual" ' + (v.mode === "manual" ? "selected" : "") + '>' + tr("abilityManual") + '</option><option value="resource" ' + (v.mode === "resource" ? "selected" : "") + '>' + tr("abilityResource") + '</option>';
    const execution = v.mode === "resource" ? '<div class="ability-execution-fields"><label>' + tr("abilityResourceSelect") + '<select data-ability-resource data-index="' + i + '">' + resourceOptions + '</select></label><label>' + tr("abilityCost") + '<input type="number" min="0" data-ability-cost data-index="' + i + '" value="' + num(v.cost) + '"/></label></div>' : "";
    return '<div class="ability-editor-row"><div class="ability-editor-top"><input data-ability="name" data-index="' + i + '" value="' + esc(v.name) + '" placeholder="' + tr("abilityHint") + '"/><button type="button" class="remove-row" data-remove-ability="' + i + '">×</button></div><textarea data-ability="description" data-index="' + i + '" rows="2" placeholder="' + tr("abilityDesc") + '">' + esc(v.description) + '</textarea><label class="ability-mode-label">' + tr("abilityMode") + '<select data-ability-mode data-index="' + i + '">' + modeOptions + '</select></label>' + execution + '</div>';
  }).join("") : '<p class="collection-empty">' + tr("noAbilities") + '</p>';

  const phaseHost = document.querySelector<HTMLDivElement>("#phases-editor");
  if (phaseHost) phaseHost.innerHTML = draftPhases.length ? draftPhases.map(function (v, i) {
    const attrs = v.attributes || [], resources = v.resources || [], abilities = v.abilities || [];
    const attrRows = attrs.map(function (a, j) {
      return '<div class="collection-row attribute-row"><input data-phase-attr="label" data-phase-index="' + i + '" data-index="' + j + '" value="' + esc(a.label) + '" placeholder="' + tr("attrHint") + '"/><input data-phase-attr="value" data-phase-index="' + i + '" data-index="' + j + '" value="' + esc(a.value) + '" placeholder="' + tr("value") + '"/><button type="button" class="remove-row" data-remove-phase-attr="' + i + '" data-index="' + j + '">×</button></div>';
    }).join("");
    const resourceRows = resources.map(function (r, j) {
      const options = (["bar","number","text","toggle","list","clock"] as ResourceKind[]).map(function (k) { return '<option value="' + k + '" ' + (r.kind === k ? "selected" : "") + '>' + tr(k) + '</option>'; }).join("");
      let fields = "";
      if (r.kind === "bar" || r.kind === "clock") fields = '<label class="number-field"><span>' + tr("current") + '</span><input type="number" min="0" data-phase-resource="current" data-phase-index="' + i + '" data-index="' + j + '" value="' + r.current + '"/></label><label class="number-field"><span>' + tr("maximum") + '</span><input type="number" min="0" data-phase-resource="maximum" data-phase-index="' + i + '" data-index="' + j + '" value="' + r.maximum + '"/></label>';
      else if (r.kind === "number" || r.kind === "text") fields = '<input class="resource-single-value" type="' + (r.kind === "number" ? "number" : "text") + '" data-phase-resource="value" data-phase-index="' + i + '" data-index="' + j + '" value="' + esc(r.value) + '"/>';
      else if (r.kind === "list") fields = '<textarea class="resource-list-editor" rows="2" data-phase-resource="value" data-phase-index="' + i + '" data-index="' + j + '">' + esc(r.value) + '</textarea>';
      else fields = '<label class="toggle-editor"><input type="checkbox" data-phase-resource="enabled" data-phase-index="' + i + '" data-index="' + j + '" ' + (r.enabled ? "checked" : "") + '/><span>' + (r.enabled ? tr("on") : tr("off")) + '</span></label>';
      return '<div class="resource-editor-row phase-extra-row"><div class="resource-editor-head"><input data-phase-resource="name" data-phase-index="' + i + '" data-index="' + j + '" value="' + esc(r.name) + '" placeholder="' + tr("resourceHint") + '"/><label class="resource-kind-label"><span>' + tr("format") + '</span><select data-phase-resource-kind data-phase-index="' + i + '" data-index="' + j + '">' + options + '</select></label><button type="button" class="remove-row" data-remove-phase-resource="' + i + '" data-index="' + j + '">×</button></div><div class="resource-editor-values">' + fields + (r.kind === "bar" ? '<label class="toggle-editor"><input type="checkbox" data-phase-resource="isHealth" data-phase-index="' + i + '" data-index="' + j + '" ' + (r.isHealth ? "checked" : "") + '/><span>' + tr("healthDisplay") + '</span></label>' : "") + '</div></div>';
    }).join("");
    const allResources = draftResources.concat(resources);
    const abilityRows = abilities.map(function (a, j) {
      const options = allResources.filter(function (r) { return r.kind === "bar" || r.kind === "number" || r.kind === "clock"; }).map(function (r) {
        return '<option value="' + esc(r.id) + '" ' + (a.resourceId === r.id ? "selected" : "") + '>' + esc(r.name || tr("resourceHint")) + '</option>';
      }).join("");
      const modes = '<option value="info" ' + (a.mode === "info" ? "selected" : "") + '>' + tr("abilityInfo") + '</option><option value="manual" ' + (a.mode === "manual" ? "selected" : "") + '>' + tr("abilityManual") + '</option><option value="resource" ' + (a.mode === "resource" ? "selected" : "") + '>' + tr("abilityResource") + '</option>';
      return '<div class="ability-editor-row phase-extra-row"><div class="ability-editor-top"><input data-phase-ability="name" data-phase-index="' + i + '" data-index="' + j + '" value="' + esc(a.name) + '" placeholder="' + tr("abilityHint") + '"/><button type="button" class="remove-row" data-remove-phase-ability="' + i + '" data-index="' + j + '">×</button></div><textarea data-phase-ability="description" data-phase-index="' + i + '" data-index="' + j + '" rows="2" placeholder="' + tr("abilityDesc") + '">' + esc(a.description) + '</textarea><label class="ability-mode-label">' + tr("abilityMode") + '<select data-phase-ability-mode data-phase-index="' + i + '" data-index="' + j + '">' + modes + '</select></label>' + (a.mode === "resource" ? '<div class="ability-execution-fields"><label>' + tr("abilityResourceSelect") + '<select data-phase-ability-resource data-phase-index="' + i + '" data-index="' + j + '">' + options + '</select></label><label>' + tr("abilityCost") + '<input type="number" min="0" data-phase-ability-cost data-phase-index="' + i + '" data-index="' + j + '" value="' + num(a.cost) + '"/></label></div>' : "") + '</div>';
    }).join("");
    return '<article class="phase-editor-card"><div class="phase-editor-row"><input data-phase="name" data-index="' + i + '" value="' + esc(v.name) + '" placeholder="' + tr("phaseName") + '"/><textarea data-phase="description" data-index="' + i + '" rows="2" placeholder="' + tr("phaseDescription") + '">' + esc(v.description) + '</textarea><button type="button" class="remove-row" data-remove-phase="' + i + '">×</button></div><details class="phase-content-editor"><summary>' + tr("phaseContents") + ' · ' + (attrs.length + resources.length + abilities.length) + '</summary><section><h4>' + tr("attributes") + '</h4>' + (attrRows || '<p class="collection-empty">' + tr("phaseEmpty") + '</p>') + '<button type="button" class="add-row" data-add-phase-attribute="' + i + '">＋ ' + tr("phaseAddAttribute") + '</button></section><section><h4>' + tr("resources") + '</h4>' + (resourceRows || '<p class="collection-empty">' + tr("phaseEmpty") + '</p>') + '<button type="button" class="add-row" data-add-phase-resource="' + i + '">＋ ' + tr("phaseAddResource") + '</button></section><section><h4>' + tr("abilities") + '</h4>' + (abilityRows || '<p class="collection-empty">' + tr("phaseEmpty") + '</p>') + '<button type="button" class="add-row" data-add-phase-ability="' + i + '">＋ ' + tr("phaseAddAbility") + '</button></section></details></article>';
  }).join("") : '<p class="collection-empty">' + tr("noPhases") + '</p>';

  document.querySelectorAll<HTMLInputElement>("[data-attr]").forEach(function (input) {
    input.addEventListener("input", function () { const a = draftAttributes[Number(input.dataset.index)]; if (a) a[input.dataset.attr as "label" | "value"] = input.value; });
  });
  document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("[data-resource]").forEach(function (input) {
    input.addEventListener("input", function () {
      const r = draftResources[Number(input.dataset.index)]; if (!r) return;
      const field = input.dataset.resource;
      if (field === "name" || field === "value") r[field] = input.value;
      else if (field === "enabled") r.enabled = (input as HTMLInputElement).checked;
      else if (field === "isHealth") { r.isHealth = (input as HTMLInputElement).checked; if ((input as HTMLInputElement).checked) draftResources.forEach(function (other) { if (other.id !== r.id) other.isHealth = false; }); renderCollections(); return; }
      else if (field === "current" || field === "maximum") r[field] = num(input.value);
      const label = input.closest(".toggle-editor")?.querySelector("span"); if (label) label.textContent = r.enabled ? tr("on") : tr("off");
    });
  });
  document.querySelectorAll<HTMLSelectElement>("[data-resource-kind]").forEach(function (select) {
    select.addEventListener("change", function () {
      const r = draftResources[Number(select.dataset.index)]; if (!r) return;
      const next = kind(select.value); if (next === "number" && !r.value) r.value = String(r.current);
      r.kind = next; if (next !== "bar") r.isHealth = false; renderCollections();
    });
  });
  document.querySelectorAll<HTMLInputElement>("[data-ability='name']").forEach(function (input) {
    input.addEventListener("input", function () { const a = draftAbilities[Number(input.dataset.index)]; if (a) a.name = input.value; });
  });
  document.querySelectorAll<HTMLTextAreaElement>("[data-ability='description']").forEach(function (input) {
    input.addEventListener("input", function () { const a = draftAbilities[Number(input.dataset.index)]; if (a) a.description = input.value; });
  });
  document.querySelectorAll<HTMLButtonElement>("[data-remove-attr]").forEach(function (b) { b.addEventListener("click", function () { draftAttributes.splice(Number(b.dataset.removeAttr), 1); renderCollections(); }); });
  document.querySelectorAll<HTMLButtonElement>("[data-remove-resource]").forEach(function (b) { b.addEventListener("click", function () { draftResources.splice(Number(b.dataset.removeResource), 1); renderCollections(); }); });
  document.querySelectorAll<HTMLButtonElement>("[data-remove-ability]").forEach(function (b) { b.addEventListener("click", function () { draftAbilities.splice(Number(b.dataset.removeAbility), 1); renderCollections(); }); });
  document.querySelectorAll<HTMLSelectElement>("[data-ability-mode]").forEach(function (select) { select.addEventListener("change", function () { const a = draftAbilities[Number(select.dataset.index)]; if (a) { a.mode = select.value as Ability["mode"]; renderCollections(); } }); });
  document.querySelectorAll<HTMLSelectElement>("[data-ability-resource]").forEach(function (select) { select.addEventListener("change", function () { const a = draftAbilities[Number(select.dataset.index)]; if (a) a.resourceId = select.value; }); });
  document.querySelectorAll<HTMLInputElement>("[data-ability-cost]").forEach(function (input) { input.addEventListener("input", function () { const a = draftAbilities[Number(input.dataset.index)]; if (a) a.cost = num(input.value); }); });
  document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("[data-phase]").forEach(function (input) { input.addEventListener("input", function () { const phase = draftPhases[Number(input.dataset.index)]; if (!phase) return; if (input.dataset.phase === "name") phase.name = input.value; else phase.description = input.value; }); });
  document.querySelectorAll<HTMLInputElement>("[data-phase-attr]").forEach(function (input) { input.addEventListener("input", function () { const attribute = draftPhases[Number(input.dataset.phaseIndex)]?.attributes?.[Number(input.dataset.index)]; if (attribute) attribute[input.dataset.phaseAttr as "label" | "value"] = input.value; }); });
  document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("[data-phase-resource]").forEach(function (input) { input.addEventListener("input", function () { const resource = draftPhases[Number(input.dataset.phaseIndex)]?.resources?.[Number(input.dataset.index)]; if (!resource) return; const field = input.dataset.phaseResource; if (field === "name" || field === "value") resource[field] = input.value; else if (field === "current" || field === "maximum") resource[field] = num(input.value); else if (field === "enabled") resource.enabled = (input as HTMLInputElement).checked; else if (field === "isHealth") resource.isHealth = (input as HTMLInputElement).checked; }); });
  document.querySelectorAll<HTMLSelectElement>("[data-phase-resource-kind]").forEach(function (select) { select.addEventListener("change", function () { const resource = draftPhases[Number(select.dataset.phaseIndex)]?.resources?.[Number(select.dataset.index)]; if (resource) { resource.kind = kind(select.value); if (resource.kind !== "bar") resource.isHealth = false; renderCollections(); } }); });
  document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("[data-phase-ability]").forEach(function (input) { input.addEventListener("input", function () { const ability = draftPhases[Number(input.dataset.phaseIndex)]?.abilities?.[Number(input.dataset.index)]; if (ability) { if (input.dataset.phaseAbility === "name") ability.name = input.value; else ability.description = input.value; } }); });
  document.querySelectorAll<HTMLSelectElement>("[data-phase-ability-mode]").forEach(function (select) { select.addEventListener("change", function () { const ability = draftPhases[Number(select.dataset.phaseIndex)]?.abilities?.[Number(select.dataset.index)]; if (ability) { ability.mode = select.value as Ability["mode"]; renderCollections(); } }); });
  document.querySelectorAll<HTMLSelectElement>("[data-phase-ability-resource]").forEach(function (select) { select.addEventListener("change", function () { const ability = draftPhases[Number(select.dataset.phaseIndex)]?.abilities?.[Number(select.dataset.index)]; if (ability) ability.resourceId = select.value; }); });
  document.querySelectorAll<HTMLInputElement>("[data-phase-ability-cost]").forEach(function (input) { input.addEventListener("input", function () { const ability = draftPhases[Number(input.dataset.phaseIndex)]?.abilities?.[Number(input.dataset.index)]; if (ability) ability.cost = num(input.value); }); });
  document.querySelectorAll<HTMLButtonElement>("[data-remove-phase-attr]").forEach(function (button) { button.addEventListener("click", function () { draftPhases[Number(button.dataset.removePhaseAttr)]?.attributes?.splice(Number(button.dataset.index), 1); renderCollections(); }); });
  document.querySelectorAll<HTMLButtonElement>("[data-remove-phase-resource]").forEach(function (button) { button.addEventListener("click", function () { const phase = draftPhases[Number(button.dataset.removePhaseResource)]; const removed = phase?.resources?.splice(Number(button.dataset.index), 1)[0]; if (removed) (phase?.abilities || []).forEach(function (ability) { if (ability.resourceId === removed.id) ability.resourceId = ""; }); renderCollections(); }); });
  document.querySelectorAll<HTMLButtonElement>("[data-remove-phase-ability]").forEach(function (button) { button.addEventListener("click", function () { draftPhases[Number(button.dataset.removePhaseAbility)]?.abilities?.splice(Number(button.dataset.index), 1); renderCollections(); }); });
  document.querySelectorAll<HTMLButtonElement>("[data-add-phase-attribute]").forEach(function (button) { button.addEventListener("click", function () { const phase = draftPhases[Number(button.dataset.addPhaseAttribute)]; if (phase) { (phase.attributes || (phase.attributes = [])).push({ id:createId(), label:"", value:"" }); renderCollections(); } }); });
  document.querySelectorAll<HTMLButtonElement>("[data-add-phase-resource]").forEach(function (button) { button.addEventListener("click", function () { const phase = draftPhases[Number(button.dataset.addPhaseResource)]; if (phase) { (phase.resources || (phase.resources = [])).push({ id:createId(), name:"", kind:"bar", current:0, maximum:0, value:"", enabled:false, isHealth:false }); renderCollections(); } }); });
  document.querySelectorAll<HTMLButtonElement>("[data-add-phase-ability]").forEach(function (button) { button.addEventListener("click", function () { const phase = draftPhases[Number(button.dataset.addPhaseAbility)]; if (phase) { (phase.abilities || (phase.abilities = [])).push({ id:createId(), name:"", description:"", mode:"info", resourceId:"", cost:0 }); renderCollections(); } }); });
  document.querySelectorAll<HTMLButtonElement>("[data-remove-phase]").forEach(function (button) { button.addEventListener("click", function () { draftPhases.splice(Number(button.dataset.removePhase), 1); renderCollections(); }); });
  document.querySelector<HTMLButtonElement>("#add-attribute")!.onclick = function () { draftAttributes.push({ id:createId(), label:"", value:"" }); renderCollections(); };
  document.querySelector<HTMLButtonElement>("#add-resource")!.onclick = function () { draftResources.push({ id:createId(), name:"", kind:"bar", current:0, maximum:0, value:"", enabled:false, isHealth:!draftResources.some(function (resource) { return resource.isHealth; }) }); renderCollections(); };
  document.querySelector<HTMLButtonElement>("#add-ability")!.onclick = function () { draftAbilities.push({ id:createId(), name:"", description:"", mode:"info", resourceId:"", cost:0 }); renderCollections(); };
  document.querySelector<HTMLButtonElement>("#add-phase")!.onclick = function () { draftPhases.push({ id:createId(), name:"", description:"" }); renderCollections(); };
}

function saveEditor(): void {
  const id = document.querySelector<HTMLInputElement>("#creature-id")!.value;
  const existing = creatures.find(function (c) { return c.id === id; });
  const name = document.querySelector<HTMLInputElement>("#name")!.value.trim();
  if (!name) return;
  const creature: Creature = {
    id:id || createId(), name, system:document.querySelector<HTMLInputElement>("#system")!.value.trim(),
    category:document.querySelector<HTMLInputElement>("#category")!.value.trim(),
    description:document.querySelector<HTMLTextAreaElement>("#description")!.value.trim(),
    attributes:draftAttributes.filter(function (v) { return v.label.trim(); }).map(function (v) { return Object.assign({}, v, { label:v.label.trim(), value:v.value.trim() }); }),
    resources:draftResources.filter(function (v) { return v.name.trim(); }).map(function (v) { return Object.assign({}, v, { name:v.name.trim(), current:num(v.current), maximum:num(v.maximum) }); }),
    abilities:draftAbilities.filter(function (v) { return v.name.trim(); }).map(function (v) { return Object.assign({}, v, { name:v.name.trim(), description:v.description.trim(), cost:num(v.cost) }); }),
    phases:draftPhases.filter(function (v) { return v.name.trim(); }).map(function (v) {
      return {
        id:v.id, name:v.name.trim(), description:v.description.trim(),
        attributes:(v.attributes || []).filter(function (a) { return a.label.trim() || a.value.trim(); }).map(function (a) { return Object.assign({}, a, { label:a.label.trim(), value:a.value.trim() }); }),
        resources:(v.resources || []).filter(function (r) { return r.name.trim(); }).map(function (r) { return Object.assign({}, r, { name:r.name.trim(), current:num(r.current), maximum:num(r.maximum) }); }),
        abilities:(v.abilities || []).filter(function (a) { return a.name.trim(); }).map(function (a) { return Object.assign({}, a, { name:a.name.trim(), description:a.description.trim(), cost:num(a.cost) }); })
      };
    }),
    imageUrl:draftImageUrl,
    element:(document.querySelector<HTMLSelectElement>("#creature-element")?.value || "knowledge") as ElementTheme,
    createdAt:existing?.createdAt || Date.now()
  };
  creatures = existing ? creatures.map(function (c) { return c.id === id ? creature : c; }) : [creature].concat(creatures);
  if (save()) { document.querySelector<HTMLDialogElement>("#creature-dialog")?.close(); selectedCategory = "Todas"; render(); }
}

function stateFor(linked: LinkedInstance, r: Resource): ResourceState {
  return linked.resourceState[r.id] || { current:r.current, maximum:r.maximum, value:r.value, enabled:r.enabled };
}
function showResource(r: Resource, state: ResourceState): string {
  if (r.kind === "bar" || r.kind === "clock") return state.current + " / " + state.maximum;
  if (r.kind === "number") return state.value || "—";
  if (r.kind === "toggle") return state.enabled ? tr("on") : tr("off");
  return state.value || "—";
}
function resourcesForPhase(c: Creature, phase?: Phase): Resource[] { return c.resources.concat(phase?.resources || []); }
function attributesForPhase(c: Creature, phase?: Phase): Attribute[] { return c.attributes.concat(phase?.attributes || []); }
function abilitiesForPhase(c: Creature, phase?: Phase): Ability[] { return c.abilities.concat(phase?.abilities || []); }

function duplicateCreature(source: Creature): void {
  const resourceIds = new Map<string, string>();
  source.resources.forEach(function (resource) { resourceIds.set(resource.id, createId()); });
  (source.phases || []).forEach(function (phase) { (phase.resources || []).forEach(function (resource) { resourceIds.set(resource.id, createId()); }); });
  const cloneResource = function (resource: Resource): Resource { return Object.assign({}, resource, { id:resourceIds.get(resource.id) || createId() }); };
  const duplicate: Creature = {
    ...source, id:createId(), name:source.name + tr("duplicateSuffix"),
    attributes:source.attributes.map(function (attribute) { return Object.assign({}, attribute, { id:createId() }); }),
    resources:source.resources.map(cloneResource),
    abilities:source.abilities.map(function (ability) { return Object.assign({}, ability, { id:createId(), resourceId:resourceIds.get(ability.resourceId) || "" }); }),
    phases:(source.phases || []).map(function (phase) {
      return {
        id:createId(), name:phase.name, description:phase.description,
        attributes:(phase.attributes || []).map(function (attribute) { return Object.assign({}, attribute, { id:createId() }); }),
        resources:(phase.resources || []).map(cloneResource),
        abilities:(phase.abilities || []).map(function (ability) { return Object.assign({}, ability, { id:createId(), resourceId:resourceIds.get(ability.resourceId) || "" }); })
      };
    }),
    createdAt:Date.now()
  };
  openEditor(duplicate, "duplicate");
}

function openSheet(id: string): void {
  const c = creatures.find(function (v) { return v.id === id; });
  const dialog = document.querySelector<HTMLDialogElement>("#sheet-dialog");
  const body = document.querySelector<HTMLDivElement>("#sheet-body");
  if (!c || !dialog || !body) return;
  document.querySelector<HTMLElement>("#sheet-title")!.textContent = c.name;
  document.querySelector<HTMLElement>("#sheet-subtitle")!.textContent = [c.system, c.category].filter(Boolean).join(" · ") || tr("unknownSystem");
  let markup = '<header class="sheet-hero element-' + c.element + '">' + portraitMarkup(c, "sheet-hero-portrait") + '<div><span class="element-name">' + tr(c.element) + '</span><h2>' + esc(c.name) + '</h2><p>' + esc([c.system, c.category].filter(Boolean).join(" · ")) + '</p></div></header>';
  if (c.description) markup += '<section class="sheet-description"><p>' + esc(c.description) + '</p></section>';
  if (c.attributes.length) markup += '<section class="sheet-section"><div class="sheet-section-title"><h3>' + tr("attributes") + '</h3></div><div class="attribute-grid">' + c.attributes.map(function (a) { return '<div class="attribute-item"><span>' + esc(a.label) + '</span><strong>' + esc(a.value || "—") + '</strong></div>'; }).join("") + '</div></section>';
  if (c.resources.length) markup += '<section class="sheet-section"><div class="sheet-section-title"><h3>' + tr("resources") + '</h3></div><div class="sheet-resource-list">' + c.resources.map(function (r) {
    if (r.kind === "bar") return '<div class="sheet-resource is-bar">' + barMarkup(r.name, r.current, r.maximum) + '</div>';
    if (r.kind === "clock") return '<div class="sheet-resource is-bar">' + clockMarkup(r.name, r.current, r.maximum) + '</div>';
    const summary = showResource(r, { current:r.current, maximum:r.maximum, value:r.value, enabled:r.enabled });
    return '<div class="sheet-resource"><div class="resource-label"><strong>' + esc(r.name) + '</strong><span>' + esc(summary) + '</span></div></div>';
  }).join("") + '</div></section>';
  if (c.abilities.length) markup += '<section class="sheet-section"><div class="sheet-section-title"><h3>' + tr("abilities") + '</h3></div><div class="sheet-ability-list">' + c.abilities.map(function (a) { return '<article class="sheet-ability"><h4>' + esc(a.name) + '</h4><p>' + esc(a.description || "—") + '</p></article>'; }).join("") + '</div></section>';
  if (c.phases.length) markup += '<section class="sheet-section"><div class="sheet-section-title"><h3>' + tr("phases") + '</h3></div><div class="sheet-ability-list">' + c.phases.map(function (phase) { return '<article class="sheet-ability"><h4>' + esc(phase.name) + '</h4><p>' + esc(phase.description || "—") + '</p></article>'; }).join("") + '</div></section>';
  body.dataset.element = c.element;
  body.className = "sheet-body element-" + c.element;
  body.innerHTML = markup;
  document.querySelector<HTMLButtonElement>("#sheet-edit")!.onclick = function () { dialog.close(); openEditor(c); };
  document.querySelector<HTMLButtonElement>("#sheet-duplicate")!.onclick = function () { dialog.close(); duplicateCreature(c); };
  document.querySelector<HTMLButtonElement>("#sheet-link")!.onclick = function () { void linkSelectedToken(c); };
  document.querySelector<HTMLButtonElement>("#sheet-close")!.onclick = function () { dialog.close(); };
  document.querySelector<HTMLButtonElement>("#sheet-close-bottom")!.onclick = function () { dialog.close(); };
  if (!dialog.open) dialog.showModal();
}


function initialState(c: Creature): Record<string, ResourceState> {
  const result: Record<string, ResourceState> = {};
  c.resources.forEach(function (r) { result[r.id] = { current:r.current, maximum:r.maximum, value:r.value, enabled:r.enabled }; });
  return result;
}

async function linkSelectedToken(c: Creature): Promise<void> {
  try {
    if (await OBR.player.getRole() !== "GM") { alert(tr("linkFail")); return; }
    const selection = await OBR.player.getSelection();
    if (!selection || selection.length !== 1) { alert(tr("selectOne")); return; }
    const found = await OBR.scene.items.getItems([selection[0]]);
    const token = found[0];
    if (!token || token.layer !== "CHARACTER") { alert(tr("notCharacter")); return; }
    if (token.metadata[META_KEY] !== undefined && !confirm(tr("replace"))) return;
    const linked: LinkedInstance = { schemaVersion:1, instanceId:createId(), template:JSON.parse(JSON.stringify(c)) as Creature, resourceState:initialState(c), phaseId:c.phases[0]?.id };
    await OBR.scene.items.updateItems([token], function (items) {
      items.forEach(function (item) { item.metadata[META_KEY] = linked; });
    });
    alert(tr("linked"));
    document.querySelector<HTMLDialogElement>("#sheet-dialog")?.close();
  } catch (error) { console.error("Monster Codex: link failed", error); alert(tr("linkFail")); }
}

function modalUrl(itemId: string): string {
  const url = new URL(window.location.href);
  url.search = ""; url.hash = "";
  url.searchParams.set("mode", "instance"); url.searchParams.set("itemId", itemId);
  return url.toString();
}
function mapPageUrl(mode: "map-token", itemId?: string): string {
  const url = new URL(window.location.href);
  url.search = ""; url.hash = "";
  url.searchParams.set("mode", mode);
  if (itemId) url.searchParams.set("itemId", itemId);
  return url.toString();
}

async function setupContextMenu(): Promise<void> {
  if (!OBR.isReady) return;
  try {
    await OBR.contextMenu.remove(CONTEXT_ID).catch(function () { return undefined; });
    const icon = new URL("monster-codex-mark.svg", window.location.href).toString();
    await OBR.contextMenu.create({
      id:CONTEXT_ID,
      icons:[{ icon, label:tr("quickControls"), filter:{ max:1, roles:["GM"], every:[
        { key:"layer", value:"CHARACTER" },
        { key:["metadata", META_KEY], value:undefined, operator:"!=" }
      ]}}],
      onClick:async function (context, elementId) {
        const token = context.items[0];
        if (!token || token.metadata[META_KEY] === undefined || !elementId) return;
        await OBR.popover.open({
          id:EXTENSION_ID + "/token-popover/" + token.id,
          url:mapPageUrl("map-token", token.id),
          width:392,
          height:660,
          anchorElementId:elementId,
          anchorOrigin:{ horizontal:"RIGHT", vertical:"CENTER" },
          transformOrigin:{ horizontal:"LEFT", vertical:"CENTER" },
          hidePaper:true
        });
      }
    });
  } catch (error) { console.warn("Monster Codex: quick token controls could not be created.", error); }
}

function renderInstance(linked: LinkedInstance, editable: boolean): string {
  const c = linked.template;
  const activePhase = c.phases.find(function (phase) { return phase.id === linked.phaseId; }) || c.phases[0];
  const resources = resourcesForPhase(c, activePhase);
  const attributesList = attributesForPhase(c, activePhase);
  const abilitiesList = abilitiesForPhase(c, activePhase);
  const phaseMarkup = c.phases.length ? '<section class="phase-current"><label class="field-label">' + tr("currentPhase") + (editable ? '<select id="instance-phase">' + c.phases.map(function (phase) { return '<option value="' + esc(phase.id) + '" ' + (activePhase?.id === phase.id ? "selected" : "") + '>' + esc(phase.name) + '</option>'; }).join("") + '</select><button type="button" class="button button-primary phase-activate" id="instance-activate-phase">' + tr("activatePhase") + '</button>' : '<strong>' + esc(activePhase?.name || "") + '</strong>') + '</label>' + (activePhase?.description ? '<p class="phase-description">' + esc(activePhase.description) + '</p>' : "") + '</section>' : "";
  let resourceMarkup = "";
  if (!resources.length) resourceMarkup = '<p class="collection-empty">' + tr("noResourcesInstance") + '</p>';
  resources.forEach(function (r) {
    const state = stateFor(linked, r);
    let controls = "";
    if (!editable) controls = r.kind === "list"
      ? '<div class="instance-list-read">' + esc(state.value).split(/\r?\n/).filter(Boolean).map(function (line) { return '<span>' + line + '</span>'; }).join("") + '</div>'
      : '<div class="instance-read-value">' + esc(showResource(r, state)) + '</div>';
    else if (r.kind === "bar" || r.kind === "clock") controls = '<div class="instance-bar-controls"><label><span>' + tr("current") + '</span><input type="number" min="0" data-resource-id="' + esc(r.id) + '" data-field="current" value="' + state.current + '"/></label><label><span>' + tr("maximum") + '</span><input type="number" min="0" data-resource-id="' + esc(r.id) + '" data-field="maximum" value="' + state.maximum + '"/></label></div>';
    else if (r.kind === "number") controls = '<input class="instance-text-control" type="number" data-resource-id="' + esc(r.id) + '" data-field="value" value="' + esc(state.value) + '"/>';
    else if (r.kind === "text") controls = '<input class="instance-text-control" type="text" data-resource-id="' + esc(r.id) + '" data-field="value" value="' + esc(state.value) + '"/>';
    else if (r.kind === "list") controls = '<textarea class="resource-list-editor" rows="3" data-resource-id="' + esc(r.id) + '" data-field="value">' + esc(state.value) + '</textarea>';
    else controls = '<label class="instance-toggle"><input type="checkbox" data-resource-id="' + esc(r.id) + '" data-field="enabled" ' + (state.enabled ? "checked" : "") + '/><span>' + (state.enabled ? tr("on") : tr("off")) + '</span></label>';
    const preview = r.kind === "bar" ? barMarkup(r.name, state.current, state.maximum) : r.kind === "clock" ? clockMarkup(r.name, state.current, state.maximum) : '<div class="resource-label"><strong>' + esc(r.name) + '</strong></div>';
    resourceMarkup += '<div class="instance-resource' + (r.kind === "bar" || r.kind === "clock" ? " is-bar" : "") + '">' + preview + controls + '</div>';
  });
  const attributes = attributesList.length ? '<div class="attribute-grid">' + attributesList.map(function (a) { return '<div class="attribute-item"><span>' + esc(a.label) + '</span><strong>' + esc(a.value) + '</strong></div>'; }).join("") + '</div>' : '<p class="collection-empty">' + tr("noAttr") + '</p>';
  const abilities = abilitiesList.length ? '<div class="sheet-ability-list">' + abilitiesList.map(function (a) { return '<article class="sheet-ability"><h4>' + esc(a.name) + '</h4><p>' + esc(a.description || "—") + '</p></article>'; }).join("") + '</div>' : '<p class="collection-empty">' + tr("noAbility") + '</p>';
  return '<main class="instance-shell element-' + c.element + '" data-element="' + c.element + '"><header class="instance-header">' + portraitMarkup(c, "instance-portrait") + '<div class="instance-heading"><span class="element-name">' + tr(c.element) + '</span><h1>' + esc(c.name) + '</h1><p>' + esc([c.system, c.category].filter(Boolean).join(" · ")) + '</p></div></header>' + phaseMarkup + (c.description ? '<section class="sheet-description"><p>' + esc(c.description) + '</p></section>' : '') + '<section class="sheet-section"><div class="sheet-section-title"><h3>' + tr("inGame") + '</h3></div><div class="instance-resource-list">' + resourceMarkup + '</div></section><section class="sheet-section"><div class="sheet-section-title"><h3>' + tr("attributes") + '</h3></div>' + attributes + '</section><section class="sheet-section"><div class="sheet-section-title"><h3>' + tr("abilities") + '</h3></div>' + abilities + '</section>' + (editable ? '' : '<p class="sheet-note">' + tr("gmOnly") + '</p>') + '<div class="instance-footer">' + (editable ? '<button type="button" class="button button-primary" id="instance-save">' + tr("saveState") + '</button>' : '') + '<button type="button" class="button button-quiet" id="instance-close">' + tr("close") + '</button></div></main>';
}


async function openInstancePage(itemId: string): Promise<void> {
  const app = document.querySelector<HTMLDivElement>("#app");
  if (!app) return;
  try {
    const found = await OBR.scene.items.getItems([itemId]);
    const item = found[0];
    if (!item) throw new Error("Token not found");
    const raw = item.metadata[META_KEY];
    if (typeof raw === "object" && raw !== null && typeof (raw as Record<string, unknown>).encounterId === "string") {
      const handled = await renderEncounterInstancePage(itemId, lang, app);
      if (handled) return;
    }
    if (typeof raw !== "object" || raw === null) { app.innerHTML = '<div class="instance-error">' + tr("noLink") + '</div>'; return; }
    const value = raw as Record<string, unknown>;
    const template = normalizeCreature(value.template);
    if (!template) throw new Error("Invalid creature template in token metadata");
    const state = typeof value.resourceState === "object" && value.resourceState !== null ? value.resourceState as Record<string, ResourceState> : {};
    const linked: LinkedInstance = { schemaVersion:1, instanceId:text(value.instanceId) || createId(), template, resourceState:state, phaseId:text(value.phaseId) || template.phases[0]?.id };
    const editable = await OBR.player.getRole() === "GM";
    app.innerHTML = renderInstance(linked, editable);
    document.querySelector("#instance-close")?.addEventListener("click", function () { void OBR.modal.close(EXTENSION_ID + "/instance-sheet"); });
    document.querySelectorAll<HTMLInputElement>("[data-field='enabled']").forEach(function (input) {
      input.addEventListener("change", function () { const label = input.closest(".instance-toggle")?.querySelector("span"); if (label) label.textContent = input.checked ? tr("on") : tr("off"); });
    });
    if (editable) {
      const persistInstance = async function (activatePhase: boolean): Promise<void> {
        const next: Record<string, ResourceState> = Object.assign({}, state);
        const visiblePhase = template.phases.find(function (phase) { return phase.id === linked.phaseId; }) || template.phases[0];
        resourcesForPhase(template, visiblePhase).forEach(function (resource) {
          const old = state[resource.id] || { current:resource.current, maximum:resource.maximum, value:resource.value, enabled:resource.enabled };
          next[resource.id] = { current:old.current, maximum:old.maximum, value:old.value, enabled:old.enabled };
        });
        document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("[data-resource-id]").forEach(function (input) {
          const id = input.dataset.resourceId || "";
          const field = input.dataset.field || "";
          const entry = next[id];
          if (!entry) return;
          if (field === "current" || field === "maximum") entry[field] = num(input.value);
          else if (field === "value") entry.value = input.value;
          else if (field === "enabled") entry.enabled = (input as HTMLInputElement).checked;
        });
        try {
          const phaseId = activatePhase ? (document.querySelector<HTMLSelectElement>("#instance-phase")?.value || linked.phaseId) : linked.phaseId;
          await OBR.scene.items.updateItems([item], function (items) {
            items.forEach(function (sceneItem) {
              const latest = sceneItem.metadata[META_KEY];
              if (typeof latest === "object" && latest !== null) sceneItem.metadata[META_KEY] = Object.assign({}, latest, { resourceState:next, phaseId });
            });
          });
          alert(tr("saved"));
          if (activatePhase) await openInstancePage(itemId);
        } catch (error) { console.error(error); alert(tr("saveFail")); }
      };
      document.querySelector<HTMLButtonElement>("#instance-save")?.addEventListener("click", function () { void persistInstance(false); });
      document.querySelector<HTMLButtonElement>("#instance-activate-phase")?.addEventListener("click", function () { void persistInstance(true); });
    }
  } catch (error) {
    console.error("Monster Codex: unable to open token sheet", error);
    app.innerHTML = '<div class="instance-error">' + tr("noToken") + '<button class="button button-quiet" id="instance-close">' + tr("close") + '</button></div>';
    document.querySelector("#instance-close")?.addEventListener("click", function () { void OBR.modal.close(EXTENSION_ID + "/instance-sheet"); });
  }
}

function start(): void {
  const stored = localStorage.getItem(LANGUAGE_KEY);
  lang = stored === "es" || stored === "en" ? stored : "pt";
  const params = new URLSearchParams(window.location.search);
  const mode = params.get("mode");
  const itemId = params.get("itemId") || "";
  if (mode === "background") {
    document.body.classList.add("background-mode");
    OBR.onReady(function () {
      setupMapHealthHud();
      console.info("Monster Codex " + VERSION + " background HUD connected to Owlbear Rodeo.");
    });
    return;
  }
  if (mode === "instance" && itemId) {
    document.body.classList.add("instance-mode");
    OBR.onReady(function () { document.body.classList.add("obr-ready"); void openInstancePage(itemId); });
    return;
  }
  if (mode === "map-token" && itemId) {
    document.body.classList.add("instance-mode", "map-popover-mode");
    OBR.onReady(function () {
      document.body.classList.add("obr-ready");
      const app = document.querySelector<HTMLDivElement>("#app");
      if (app) void renderMapTokenPopover(itemId, lang, app);
    });
    return;
  }
  creatures = load();
  render();
  OBR.onReady(function () {
    document.body.classList.add("obr-ready");
    void setupContextMenu();
    void removeLegacyCombatPanel();
    console.info("Monster Codex " + VERSION + " connected to Owlbear Rodeo.");
  });
}

start();