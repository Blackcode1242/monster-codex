import OBR from "@owlbear-rodeo/sdk";
import "./style.css";
import "./theme.css";
import { renderEncounterManager, renderEncounterInstancePage } from "./encounters";
import { renderMapTokenPopover, removeLegacyCombatPanel } from "./map-views";
import { barMarkup, clockMarkup, symbolFor, sheetAppearanceVariables } from "./ui";
import { setupMapHealthHud } from "./map-hud";
import { rollDice, formatDiceRoll } from "./dice";
import { normalizeDamageDefense, formatDamageTypes, parseDamageTypes, damageTypeLabel, damageTypeOptions, type DamageDefenseProfile } from "./rules";
import { executeAbility, evaluateCalculatedValue, normalizeCondition, normalizeActiveConditions, applyCondition, removeCondition, type ConditionDefinition, type ActiveCondition } from "./rules-engine";

type Language = "pt" | "es" | "en";
type ResourceKind = "bar" | "number" | "text" | "toggle" | "list" | "clock" | "charges" | "countdown" | "dicePool" | "calculated" | "state";
type Attribute = { id: string; label: string; value: string };
type Resource = { id: string; name: string; kind: ResourceKind; current: number; maximum: number; value: string; enabled: boolean; isHealth: boolean; formula?: string; options?: string[]; roundDecrement?: number; diceSides?: number };
type AbilityMode = "info" | "resource" | "roll" | "effect";
type Ability = { id: string; name: string; description: string; mode: AbilityMode; resourceId: string; cost: number; rollFormula: string; rollOutput: "sum" | "individual"; rollBonus: number; effectTarget: "resource" | "temporaryHp" | "damageReduction" | "condition"; effectResourceId: string; effectOperation: "add" | "set" | "toggle"; effectValue: number; conditionId?: string; effectDurationRounds?: number; trigger: "manual" | "roundStart" | "roundEnd"; target: "self" | "selected" | "all"; actionType?: "action" | "bonus" | "reaction" | "free" };
type ElementTheme = "blood" | "death" | "knowledge" | "energy" | "custom";
type SheetAppearance = { symbol: string; accentColor: string; font: "cinzel" | "serif" | "sans" | "fantasy" | "mono"; border: "ornate" | "clean" | "minimal"; background: "dark" | "parchment" };
type Creature = { id: string; name: string; system: string; category: string; description: string; imageUrl: string; element: ElementTheme; attributes: Attribute[]; resources: Resource[]; abilities: Ability[]; conditions: ConditionDefinition[]; appearance: SheetAppearance; damageReduction: { enabled: boolean; value: number }; damageDefense: DamageDefenseProfile; createdAt: number };
type ResourceState = { current: number; maximum: number; value: string; enabled: boolean };
type LinkedInstance = { schemaVersion: number; instanceId: string; template: Creature; resourceState: Record<string, ResourceState>; activeConditions: ActiveCondition[]; abilityUses: Record<string, number>; damageReduction?: number; temporaryHp?: number };

const VERSION = "0.9.1";
const EXTENSION_ID = "com.blackcode1242.monster-codex";
const STORAGE_KEY = "monster-codex:library:v1";
const LANGUAGE_KEY = "monster-codex:language:v1";
const META_KEY = EXTENSION_ID + "/instance";
const CONTEXT_ID = EXTENSION_ID + "/quick-controls";
let canManageCreatures = false;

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
    abilityMode:"Execução da habilidade", abilityInfo:"Informativa / passiva", abilityResource:"Consumir recurso", abilityResourceSelect:"Recurso utilizado", abilityCost:"Custo",
    element:"Elemento ou aparência", blood:"Sangue", death:"Morte", knowledge:"Conhecimento", energy:"Energia", custom:"Customizável", portrait:"Retrato da criatura", chooseImage:"Escolher imagem", removeImage:"Remover imagem", imageHelp:"Escolha uma imagem disponível nos assets do Owlbear.", editorIdentity:"Identidade", editorBuild:"Estrutura", editorAbilities:"Habilidades",  healthDisplay:"Exibir como vida no mapa", quickControls:"Controles rápidos",
    duplicate:"Duplicar ficha", duplicateSuffix:" (cópia)", editorDuplicate:"Criar cópia da criatura", editorTemplate:"Nova criatura · modelo",
    templatesButton:"Modelos prontos", templatesTitle:"Modelos por elemento", templatesHelp:"Escolha um elemento para iniciar uma ficha-base. Os campos são editáveis e não impõem regras de um sistema específico.",
    templateCardHelp:"Tema visual do elemento e barra de PV pronta para configurar.", templateName:"Nova criatura de {element}", healthResourceName:"PV",
    abilityRoll:"Rolar dados", abilityEffect:"Aplicar efeito", rollFormula:"Fórmula de rolagem", rollOutput:"Exibir resultado", rollSum:"Somar todos os dados", rollIndividual:"Valores individuais", rollBonus:"Bônus adicional", rollHelp:"Ex.: d20, 2d6+3, 2d20kh1 (vantagem), 2d20kl1 (desvantagem).",
    effectTarget:"O que será alterado", effectResource:"Recurso", effectTemporaryHp:"Vida temporária", effectDamageReduction:"Redução de dano", effectOperation:"Operação", effectAdd:"Somar valor", effectSet:"Definir valor", effectToggle:"Alternar", effectValue:"Valor aplicado",
    appearance:"Aparência", appearanceHelp:"Para substituir totalmente as cores do elemento, selecione Customizável. Com um elemento, a paleta dele é preservada; fonte, acabamento e fundo continuam ajustáveis.", symbol:"Símbolo", accentColor:"Cor de destaque", font:"Fonte", border:"Acabamento", background:"Fundo", fontCinzel:"Cinzel", fontSerif:"Serifada", fontSans:"Sem serifa", fontFantasy:"Fantasia", fontMono:"Monoespaçada", borderOrnate:"Ornamentado", borderClean:"Limpo", borderMinimal:"Minimalista", backgroundDark:"Escuro", backgroundParchment:"Pergaminho",
    defense:"Defesa", damageReduction:"Redução fixa", damageReductionHelp:"Valor subtraído após resistência ou vulnerabilidade. Os botões rápidos −5 e −1 continuam sendo ajustes diretos.", damageType:"Tipo de dano", resistances:"Resistências", vulnerabilities:"Vulnerabilidades", immunities:"Imunidades", defenseTypesHelp:"Separe os tipos por vírgula. São aceitos tipos comuns e nomes próprios do seu sistema.", unlink:"Desvincular ficha", unlinkConfirm:"Desvincular a ficha deste token? Os dados desta instância deixarão de ficar associados ao token.", unlinked:"Ficha desvinculada do token.",
    rollError:"Fórmula de rolagem inválida. Confira a sintaxe e tente novamente.", rollResult:"Resultado", useAbility:"Executar", effectApplied:"Efeito aplicado."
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
    abilityMode:"Ejecución de la habilidad", abilityInfo:"Informativa / pasiva",  abilityResource:"Consumir recurso", abilityResourceSelect:"Recurso utilizado", abilityCost:"Coste",
    element:"Elemento o apariencia", blood:"Sangre", death:"Muerte", knowledge:"Conocimiento", energy:"Energía", custom:"Personalizable", portrait:"Retrato de la criatura", chooseImage:"Elegir imagen", removeImage:"Quitar imagen", imageHelp:"Elige una imagen disponible en los assets de Owlbear.", editorIdentity:"Identidad", editorBuild:"Estructura", editorAbilities:"Habilidades",  healthDisplay:"Mostrar como vida en el mapa", quickControls:"Controles rápidos",
    duplicate:"Duplicar ficha", duplicateSuffix:" (copia)", editorDuplicate:"Crear copia de la criatura", editorTemplate:"Nueva criatura · modelo",
    templatesButton:"Modelos listos", templatesTitle:"Modelos por elemento", templatesHelp:"Elige un elemento para iniciar una ficha base. Los campos son editables y no imponen reglas de un sistema específico.",
    templateCardHelp:"Tema visual del elemento y barra de PV lista para configurar.", appearanceHelp:"Para reemplazar por completo los colores del elemento, selecciona Personalizable. Con un elemento, se conserva su paleta; la fuente, el acabado y el fondo siguen siendo ajustables.", templateName:"Nueva criatura de {element}", healthResourceName:"PV", defense:"Defensa", damageReduction:"Reducción fija", damageReductionHelp:"Se resta después de aplicar resistencia o vulnerabilidad. Los botones rápidos son ajustes directos.", damageType:"Tipo de daño", resistances:"Resistencias", vulnerabilities:"Vulnerabilidades", immunities:"Inmunidades", defenseTypesHelp:"Separa los tipos con comas. Se aceptan tipos comunes y nombres propios de tu sistema."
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
    abilityMode:"Ability execution", abilityInfo:"Informational / passive", abilityResource:"Spend a resource", abilityResourceSelect:"Resource used", abilityCost:"Cost",
    element:"Element or appearance", blood:"Blood", death:"Death", knowledge:"Knowledge", energy:"Energy", custom:"Customizable", portrait:"Creature portrait", chooseImage:"Choose image", removeImage:"Remove image", imageHelp:"Choose an image already available in Owlbear assets.", editorIdentity:"Identity", editorBuild:"Structure", editorAbilities:"Abilities",  healthDisplay:"Display as map health", quickControls:"Quick controls",
    duplicate:"Duplicate sheet", duplicateSuffix:" (copy)", editorDuplicate:"Create creature copy", editorTemplate:"New creature · template",
    templatesButton:"Ready templates", templatesTitle:"Templates by element", templatesHelp:"Choose an element to start a base sheet. Fields are editable and do not impose any specific game system rules.",
    templateCardHelp:"Element visual theme and a health bar ready to configure.", appearanceHelp:"To fully replace an element's colors, select Customizable. With an element selected, its palette is preserved; font, finish and background remain adjustable.", templateName:"New {element} creature", healthResourceName:"HP", defense:"Defense", damageReduction:"Flat reduction", damageReductionHelp:"Subtracted after resistance or vulnerability. Quick buttons remain direct adjustments.", damageType:"Damage type", resistances:"Resistances", vulnerabilities:"Vulnerabilities", immunities:"Immunities", defenseTypesHelp:"Separate types with commas. Common types and custom system names are supported."
  }
};

let lang: Language = "pt";
let creatures: Creature[] = [];
let searchTerm = "";
let selectedCategory = "Todas";
let draftAttributes: Attribute[] = [];
let draftResources: Resource[] = [];
let draftAbilities: Ability[] = [];
let draftConditions: ConditionDefinition[] = [];
let draftImageUrl = "";
let draftAppearance: SheetAppearance = { symbol:"", accentColor:"#dcb96b", font:"cinzel", border:"ornate", background:"dark" };

const extra: Record<Language, Record<string, string>> = {
  pt: {
    portraitFromToken:"Usar token selecionado", portraitFromUrl:"Colar link da imagem", portraitApply:"Usar",
    portraitNeedsObr:"Abra a extensão dentro de uma sala do Owlbear para escolher imagens dos seus recursos.",
    portraitPicked:"Retrato definido.", portraitCancelled:"Nenhuma imagem foi escolhida.",
    portraitPickFail:"O seletor do Owlbear não respondeu. Tente \"Usar token selecionado\" ou cole o link da imagem.",
    portraitNoToken:"Selecione no mapa um token que tenha imagem e tente de novo.", portraitBadUrl:"Cole um link que comece com https://",
    chosenElement:"Elemento da criatura", statAttributes:"Atributos", statResources:"Recursos", statAbilities:"Habilidades", statConditions:"Condições",
    libraryKicker:"BESTIÁRIO DO MESTRE", openSheet:"Abrir ficha", vitality:"Vitalidade",
    conditions:"Condições", conditionsHelp:"Defina estados com efeitos recorrentes, bônus, penalidades e restrições de ações.", noConditions:"Nenhuma condição definida.",
    conditionName:"Nome da condição", conditionDescription:"Descrição e efeitos narrativos", conditionIcon:"Ícone", durationRounds:"Duração (rodadas; 0 = permanente)", stacking:"Acúmulo", stackRefresh:"Renovar duração", stackAdd:"Acumular", stackReplace:"Substituir",
    rollModifier:"Bônus / penalidade em rolagens", incomingDamageModifier:"Modificador de dano recebido (+ reduz / − aumenta)", blockedActionTypes:"Tipos de ação impedidos", noBlockedActions:"Nenhum", actionType:"Tipo de ação", actionStandard:"Ação", actionBonus:"Ação bônus", actionReaction:"Reação", actionFree:"Ação livre", allActions:"Todas as ações",
    periodicEffect:"Efeito por rodada (ao fechar a rodada)", periodicNone:"Sem efeito recorrente", periodicDamage:"Dano contínuo", periodicHealing:"Cura por rodada", periodicResource:"Barra de vida afetada", periodicAmount:"Quantidade fixa", periodicFormula:"Fórmula de dados (opcional)", periodicDamageType:"Tipo de dano", periodicHelp:"Use quantidade fixa ou fórmula (ex.: 1d6+2). O efeito é aplicado antes de a duração da condição diminuir.", noHealthResource:"Cadastre uma barra de vida para usar dano ou cura recorrente.",
   
    linkedState:"Estado associado", stateValue:"Valor do estado", stateOptions:"Opções do seletor", stateOptionsHint:"Normal, Alerta, Exposto", initialState:"Estado inicial", calculatedFormula:"Fórmula calculada", calculatedHelp:"Use @{ID do recurso} ou @{nome do atributo}, com +, -, *, / e parênteses.",
    roundDecrement:"Redução por rodada", diceSides:"Faces do dado", trigger:"Gatilho", triggerManual:"Manual", triggerRoundStart:"Início da rodada", triggerRoundEnd:"Fim da rodada", none:"Nenhum", effectCondition:"Aplicar condição", actionStandard:"Ação", actionBonus:"Ação bônus", actionReaction:"Reação", actionFree:"Ação livre", allActions:"Todas as ações",
    activeConditions:"Condições ativas", noActiveConditions:"Nenhuma condição ativa.", applyCondition:"Aplicar condição", removeCondition:"Remover condição", roundsShort:"rod.", rollOneDie:"Rolar e gastar 1 dado", dicePoolEmpty:"Não há dados restantes.",
    charges:"Cargas", countdown:"Contador regressivo", dicePool:"Reserva de dados", calculated:"Valor calculado", state:"Seletor de estado"
  },
  es: {
    portraitFromToken:"Usar token seleccionado", portraitFromUrl:"Pegar enlace de imagen", portraitApply:"Usar",
    portraitNeedsObr:"Abre la extensión dentro de una sala de Owlbear para elegir imágenes de tus recursos.",
    portraitPicked:"Retrato definido.", portraitCancelled:"No se eligió ninguna imagen.",
    portraitPickFail:"El selector de Owlbear no respondió. Prueba \"Usar token seleccionado\" o pega el enlace de la imagen.",
    portraitNoToken:"Selecciona en el mapa un token con imagen e inténtalo de nuevo.", portraitBadUrl:"Pega un enlace que empiece con https://",
    chosenElement:"Elemento de la criatura", statAttributes:"Atributos", statResources:"Recursos", statAbilities:"Habilidades", statConditions:"Condições",
    libraryKicker:"BESTIARIO DEL DIRECTOR", openSheet:"Abrir ficha", vitality:"Vitalidad",
    conditions:"Condiciones", conditionsHelp:"Define estados con efectos recurrentes, bonificaciones, penalizaciones y restricciones de acciones.", noConditions:"No hay condiciones definidas.",
    conditionName:"Nombre de la condición", conditionDescription:"Descripción y efectos narrativos", conditionIcon:"Icono", durationRounds:"Duración (rondas; 0 = permanente)", stacking:"Acumulación", stackRefresh:"Renovar duración", stackAdd:"Acumular", stackReplace:"Reemplazar",
    rollModifier:"Bonificación / penalización en tiradas", incomingDamageModifier:"Modificador del daño recibido (+ reduce / − aumenta)", blockedActionTypes:"Tipos de acción impedidos", noBlockedActions:"Ninguno", actionType:"Tipo de acción", actionStandard:"Acción", actionBonus:"Acción adicional", actionReaction:"Reacción", actionFree:"Acción gratuita", allActions:"Todas las acciones",
    periodicEffect:"Efecto por ronda (al cerrar la ronda)", periodicNone:"Sin efecto recurrente", periodicDamage:"Daño continuo", periodicHealing:"Curación por ronda", periodicResource:"Barra de vida afectada", periodicAmount:"Cantidad fija", periodicFormula:"Fórmula de dados (opcional)", periodicDamageType:"Tipo de daño", periodicHelp:"Usa una cantidad fija o fórmula (ej.: 1d6+2). El efecto se aplica antes de que disminuya la duración.", noHealthResource:"Configura una barra de vida para usar daño o curación recurrente.",
    
    linkedState:"Estado asociado", stateValue:"Valor del estado", stateOptions:"Opciones del selector", stateOptionsHint:"Normal, Alerta, Expuesto", initialState:"Estado inicial", calculatedFormula:"Fórmula calculada", calculatedHelp:"Usa @{ID del recurso} o @{nombre del atributo}, con +, -, *, / y paréntesis.",
    roundDecrement:"Reducción por ronda", diceSides:"Caras del dado", trigger:"Disparador", triggerManual:"Manual", triggerRoundStart:"Inicio de ronda", triggerRoundEnd:"Fin de ronda", none:"Ninguno", effectCondition:"Aplicar condición", actionStandard:"Acción", actionBonus:"Acción adicional", actionReaction:"Reacción", actionFree:"Acción gratuita", allActions:"Todas las acciones",
    activeConditions:"Condiciones activas", noActiveConditions:"No hay condiciones activas.", applyCondition:"Aplicar condición", removeCondition:"Quitar condición", roundsShort:"rondas", rollOneDie:"Tirar y gastar 1 dado", dicePoolEmpty:"No quedan dados.",
    charges:"Cargas", countdown:"Cuenta regresiva", dicePool:"Reserva de dados", calculated:"Valor calculado", state:"Selector de estado"
  },
  en: {
    portraitFromToken:"Use selected token", portraitFromUrl:"Paste image link", portraitApply:"Use",
    portraitNeedsObr:"Open the extension inside an Owlbear room to pick images from your assets.",
    portraitPicked:"Portrait set.", portraitCancelled:"No image was chosen.",
    portraitPickFail:"The Owlbear picker did not respond. Try \"Use selected token\" or paste the image link.",
    portraitNoToken:"Select a token with an image on the map and try again.", portraitBadUrl:"Paste a link starting with https://",
    chosenElement:"Creature element", statAttributes:"Attributes", statResources:"Resources", statAbilities:"Abilities", statConditions:"Conditions",
    libraryKicker:"GAME MASTER BESTIARY", openSheet:"Open sheet", vitality:"Vitality",
    conditions:"Conditions", conditionsHelp:"Define states with recurring effects, bonuses, penalties and action restrictions.", noConditions:"No conditions defined.",
    conditionName:"Condition name", conditionDescription:"Description and narrative effects", conditionIcon:"Icon", durationRounds:"Duration (rounds; 0 = permanent)", stacking:"Stacking", stackRefresh:"Refresh duration", stackAdd:"Stack", stackReplace:"Replace",
    rollModifier:"Roll bonus / penalty", incomingDamageModifier:"Incoming damage modifier (+ reduces / − increases)", blockedActionTypes:"Blocked action types", noBlockedActions:"None", actionType:"Action type", actionStandard:"Action", actionBonus:"Bonus action", actionReaction:"Reaction", actionFree:"Free action", allActions:"All actions",
    periodicEffect:"Per-round effect (at round end)", periodicNone:"No recurring effect", periodicDamage:"Damage over time", periodicHealing:"Healing per round", periodicResource:"Affected health bar", periodicAmount:"Fixed amount", periodicFormula:"Dice formula (optional)", periodicDamageType:"Damage type", periodicHelp:"Use a fixed amount or formula (e.g. 1d6+2). The effect applies before condition duration decreases.", noHealthResource:"Configure a health bar to use recurring damage or healing.",
    
    linkedState:"Linked state", stateValue:"State value", stateOptions:"Selector options", stateOptionsHint:"Normal, Alert, Exposed", initialState:"Initial state", calculatedFormula:"Calculated formula", calculatedHelp:"Use @{resource ID} or @{attribute name}, with +, -, *, / and parentheses.",
    roundDecrement:"Decrease per round", diceSides:"Die sides", trigger:"Trigger", triggerManual:"Manual", triggerRoundStart:"Round start", triggerRoundEnd:"Round end", none:"None", effectCondition:"Apply condition", actionStandard:"Action", actionBonus:"Bonus action", actionReaction:"Reaction", actionFree:"Free action", allActions:"All actions",
    activeConditions:"Active conditions", noActiveConditions:"No active conditions.", applyCondition:"Apply condition", removeCondition:"Remove condition", roundsShort:"rnd.", rollOneDie:"Roll and spend 1 die", dicePoolEmpty:"No dice remaining.",
    charges:"Charges", countdown:"Countdown", dicePool:"Dice pool", calculated:"Calculated value", state:"State selector"
  }
};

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
function kind(value: unknown): ResourceKind { return value === "number" || value === "text" || value === "toggle" || value === "list" || value === "clock" || value === "charges" || value === "countdown" || value === "dicePool" || value === "calculated" || value === "state" ? value : "bar"; }
function elementTheme(value: unknown, legacy?: unknown): ElementTheme {
  if (value === "blood" || value === "death" || value === "knowledge" || value === "energy" || value === "custom") return value;
  if (legacy === "field") return "blood";
  if (legacy === "minimal") return "death";
  return "knowledge";
}
function elementSymbol(value: ElementTheme): string { return symbolFor(value); }
function appearanceFromFields(element: ElementTheme): SheetAppearance {
  return {
    symbol:(document.querySelector<HTMLInputElement>("#appearance-symbol")?.value || "").trim().slice(0,4) || elementSymbol(element),
    accentColor:document.querySelector<HTMLInputElement>("#appearance-color")?.value || "#dcb96b",
    font:(document.querySelector<HTMLSelectElement>("#appearance-font")?.value || "cinzel") as SheetAppearance["font"],
    border:(document.querySelector<HTMLSelectElement>("#appearance-border")?.value || "ornate") as SheetAppearance["border"],
    background:(document.querySelector<HTMLSelectElement>("#appearance-background")?.value || "dark") as SheetAppearance["background"]
  };
}
function portraitMarkup(c: Pick<Creature, "name" | "imageUrl" | "element" | "appearance">, className = "entry-portrait"): string {
  return c.imageUrl
    ? '<img class="' + className + '" src="' + esc(c.imageUrl) + '" alt="' + esc(c.name) + '"/>'
    : '<div class="' + className + ' element-portrait element-' + c.element + '">' + (c.element === "custom" ? esc(c.appearance.symbol) : elementSymbol(c.element)) + '</div>';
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
    isHealth:typeof row.isHealth === "boolean" ? row.isHealth : false,
    formula:text(row.formula), options:Array.isArray(row.options) ? row.options.filter((item): item is string => typeof item === "string") : typeof row.options === "string" ? row.options.split(",").map((item) => item.trim()).filter(Boolean) : [],
    roundDecrement:Math.max(1, num(row.roundDecrement) || 1), diceSides:Math.max(2, num(row.diceSides) || 6)
  };
}
function normalizeAbility(value: unknown): Ability {
  const row = (value || {}) as Record<string, unknown>;
  const mode: AbilityMode = row.mode === "resource" || row.mode === "roll" || row.mode === "effect" ? row.mode : "info";
  const effectTarget = row.effectTarget === "temporaryHp" || row.effectTarget === "damageReduction" || row.effectTarget === "condition" ? row.effectTarget : "resource";
  const effectOperation = row.effectOperation === "set" || row.effectOperation === "toggle" ? row.effectOperation : "add";
  return {
    id:text(row.id) || createId(), name:text(row.name), description:text(row.description), mode,
    resourceId:text(row.resourceId), cost:num(row.cost),
    rollFormula:text(row.rollFormula), rollOutput:row.rollOutput === "individual" ? "individual" : "sum", rollBonus:num(row.rollBonus),
    effectTarget, effectResourceId:text(row.effectResourceId), effectOperation, effectValue:num(row.effectValue),
    conditionId:text(row.conditionId), effectDurationRounds:Math.max(0, num(row.effectDurationRounds)),
    trigger:row.trigger === "roundStart" || row.trigger === "roundEnd" ? row.trigger : "manual",
    target:row.target === "all" || row.target === "selected" ? row.target : "self",
    actionType:row.actionType === "bonus" || row.actionType === "reaction" || row.actionType === "free" ? row.actionType : "action"
  };
}
function normalizeCreature(value: unknown): Creature | null {
  if (typeof value !== "object" || value === null) return null;
  const row = value as Record<string, unknown>;
  const legacyPhases = Array.isArray(row.phases) ? row.phases.filter((item) => typeof item === "object" && item !== null) as Array<Record<string, unknown>> : [];
  const uniqueById = <T extends { id: string }>(items: T[]): T[] => Array.from(new Map(items.map((item) => [item.id, item])).values());
  const attributes: Attribute[] = uniqueById((Array.isArray(row.attributes) ? row.attributes : []).concat(legacyPhases.flatMap((phase) => Array.isArray(phase.attributes) ? phase.attributes : [])).map(normalizeAttribute).filter(function (item) { return Boolean(item.label || item.value); }));
  const resources: Resource[] = uniqueById((Array.isArray(row.resources) ? row.resources : []).concat(legacyPhases.flatMap((phase) => Array.isArray(phase.resources) ? phase.resources : [])).map(normalizeResource).filter(function (item) { return Boolean(item.name); }));
  if (!resources.some(function (resource) { return resource.isHealth; })) {
    const health = resources.find(function (resource) {
      return resource.kind === "bar" && /^(pv|hp|vida|vitalidade|pontos?\s+de\s+vida|health)$/i.test(resource.name.trim());
    }) || resources.find(function (resource) { return resource.kind === "bar"; });
    if (health) health.isHealth = true;
  }
  const abilities: Ability[] = uniqueById((Array.isArray(row.abilities) ? row.abilities : []).concat(legacyPhases.flatMap((phase) => Array.isArray(phase.abilities) ? phase.abilities : [])).map(normalizeAbility).filter(function (item) { return Boolean(item.name); }));
  const conditions: ConditionDefinition[] = Array.isArray(row.conditions) ? row.conditions.map(normalizeCondition).filter(function (item) { return Boolean(item.name); }) : [];
  const element = elementTheme(row.element, row.sheetPreset);
  const rawAppearance = (typeof row.appearance === "object" && row.appearance !== null ? row.appearance : {}) as Record<string, unknown>;
  const accent = text(rawAppearance.accentColor);
  const font = ["cinzel","serif","sans","fantasy","mono"].includes(text(rawAppearance.font)) ? text(rawAppearance.font) as SheetAppearance["font"] : "cinzel";
  const border = ["ornate","clean","minimal"].includes(text(rawAppearance.border)) ? text(rawAppearance.border) as SheetAppearance["border"] : "ornate";
  const background = rawAppearance.background === "parchment" ? "parchment" : "dark";
  const appearance: SheetAppearance = { symbol:text(rawAppearance.symbol).slice(0,4) || symbolFor(element), accentColor:/^#[0-9a-f]{6}$/i.test(accent) ? accent : "#dcb96b", font, border, background };
  const rawReduction = typeof row.damageReduction === "object" && row.damageReduction !== null ? row.damageReduction as Record<string, unknown> : {};
  const damageDefense = normalizeDamageDefense(row.damageDefense);
  return {
    id:text(row.id) || createId(), name:text(row.name), system:text(row.system), category:text(row.category),
    description:text(row.description), imageUrl:text(row.imageUrl), element, attributes, resources, abilities, conditions,
    appearance, damageReduction:{ enabled:Boolean(rawReduction.enabled), value:num(rawReduction.value) }, damageDefense,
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
    rows += '<article class="creature-card element-' + c.element + '"' + (c.element === "custom" ? ' style="' + sheetAppearanceVariables(c.appearance, true) + '"' : "") + ' data-element="' + c.element + '"><div class="card-art">' + portraitMarkup(c, "card-portrait") + '<span class="card-element"><i>' + (c.element === "custom" ? esc(c.appearance.symbol) : elementSymbol(c.element)) + '</i>' + esc(tr(c.element)) + '</span></div><div class="card-body"><h3>' + esc(c.name) + '</h3><p class="card-meta">' + esc([c.system || tr("unknownSystem"), c.category].filter(Boolean).join(" · ")) + '</p>' + (c.description ? '<p class="card-description">' + esc(c.description) + '</p>' : "") + '<div class="card-stats">' + chip("❖", tr("statAttributes"), c.attributes.length) + chip("▰", tr("statResources"), c.resources.length) + chip("✧", tr("statAbilities"), c.abilities.length) + chip("✧", tr("statConditions"), c.conditions.length) + '</div></div><div class="card-actions"><button class="card-open open-sheet" data-id="' + esc(c.id) + '" type="button">' + tr("openSheet") + ' <span>↗</span></button>' + (canManageCreatures ? '<button class="small-icon edit" data-id="' + esc(c.id) + '" type="button" title="' + tr("edit") + '">✎</button><button class="small-icon duplicate" data-duplicate-id="' + esc(c.id) + '" type="button" title="' + tr("duplicate") + '" aria-label="' + tr("duplicate") + '">⧉</button><button class="small-icon delete" data-id="' + esc(c.id) + '" type="button" title="' + tr("del") + '">×</button>' : '') + '</div></article>';
  });
  const empty = visible.length ? rows : (searchTerm || selectedCategory !== "Todas"
    ? '<div class="empty-state"><div class="empty-mark">⌕</div><h3>' + tr("noneFound") + '</h3><p>' + tr("noMatch") + '</p></div>'
    : '<div class="empty-state"><div class="empty-mark">✧</div><h3>' + tr("emptyTitle") + '</h3><p>' + tr("emptyText") + '</p>' + (canManageCreatures ? '<button class="button button-primary" id="empty-new" type="button">＋ ' + tr("addFirst") + '</button>' : '') + '</div>');

  app.innerHTML = '<main class="codex-shell"><header class="masthead"><div class="brand-lockup"><div class="brand-seal"><svg viewBox="0 0 64 64"><path class="seal-outline" d="M32 5 53 17v27L32 59 11 44V17L32 5Z"/><path class="seal-eye" d="M17 31c4.5-7.3 10-11 15-11s10.5 3.7 15 11c-4.5 7.3-10 11-15 11S21.5 38.3 17 31Z"/><circle class="seal-pupil" cx="32" cy="31" r="5.1"/><path class="seal-mark" d="m23 12 4 5m14-5-4 5M32 43v8"/></svg></div><div class="brand-copy"><span class="brand-kicker">' + tr("libraryKicker") + '</span><h1>Monster <span>Codex</span></h1><p class="brand-sub">' + tr("subtitle") + '</p></div></div><div class="masthead-side"><label class="language-picker"><span>' + tr("language") + '</span><select id="language-select"><option value="pt" ' + (lang === "pt" ? "selected" : "") + '>Português</option><option value="es" ' + (lang === "es" ? "selected" : "") + '>Español</option><option value="en" ' + (lang === "en" ? "selected" : "") + '>English</option></select></label><span class="edition">' + VERSION + '</span></div></header><nav class="main-navigation"><button type="button" class="main-nav-button is-current" id="show-library">' + tr("navLibrary") + '</button>' + (canManageCreatures ? '<button type="button" class="main-nav-button" id="show-encounters">' + tr("navEncounters") + '</button>' : '') + '</nav><section class="library-intro"><div><h2>' + tr("title") + '</h2></div><div class="total-records"><strong>' + creatures.length + '</strong><span>' + tr("records") + '</span></div></section><section class="catalogue-tools"><label class="search-field"><span>⌕</span><input id="search" type="search" placeholder="' + tr("search") + '" value="' + esc(searchTerm) + '" /></label>' + (canManageCreatures ? '<button class="button button-primary" id="new-creature" type="button">＋ ' + tr("new") + '</button><button class="button button-quiet" id="creature-templates" type="button">' + tr("templatesButton") + '</button>' : '') + '</section><nav class="category-tabs">' + tabs + '</nav><section class="catalogue-section"><div class="list-heading"><h2>' + (selectedCategory === "Todas" ? tr("all") : esc(selectedCategory)) + '</h2><span class="result-count">' + visible.length + ' / ' + creatures.length + '</span></div><div class="creature-list">' + empty + '</div></section></main>' +
  '<dialog id="creature-dialog" class="codex-dialog creature-editor-dialog"><form id="creature-form" method="dialog"><div class="dialog-head"><div><h2 id="dialog-title">' + tr("editorNew") + '</h2></div><button type="button" class="dialog-close" id="dialog-close">×</button></div><nav class="editor-tabs"><button type="button" class="editor-tab is-active" data-editor-tab="identity">' + tr("editorIdentity") + '</button><button type="button" class="editor-tab" data-editor-tab="build">' + tr("editorBuild") + '</button><button type="button" class="editor-tab" data-editor-tab="abilities">' + tr("editorAbilities") + '</button><button type="button" class="editor-tab" data-editor-tab="appearance">' + tr("appearance") + '</button></nav><div class="editor-scroll"><input type="hidden" id="creature-id"/>' +
  '<section class="editor-panel is-active" data-editor-panel="identity"><div class="identity-editor-grid"><div class="portrait-editor"><div id="creature-portrait-preview" class="portrait-preview"><span>✧</span></div><strong>' + tr("portrait") + '</strong><p>' + tr("imageHelp") + '</p><div class="portrait-actions"><button type="button" class="button button-quiet" id="choose-image">' + tr("chooseImage") + '</button><button type="button" class="button button-quiet" id="image-from-token">' + tr("portraitFromToken") + '</button><button type="button" class="button button-quiet" id="image-from-url">' + tr("portraitFromUrl") + '</button><button type="button" class="text-action" id="remove-image">' + tr("removeImage") + '</button></div><div class="portrait-url-row" id="portrait-url-row" hidden><input id="portrait-url" type="url" placeholder="https://..."/><button type="button" class="button button-primary" id="portrait-url-apply">' + tr("portraitApply") + '</button></div><p class="portrait-status" id="portrait-status" role="status"></p></div><div class="identity-fields"><label class="field-label">' + tr("name") + '<input id="name" maxlength="70" required placeholder="' + tr("nameHint") + '"/></label><div class="form-grid"><label class="field-label">' + tr("system") + '<input id="system" maxlength="60" placeholder="' + tr("systemHint") + '"/></label><label class="field-label">' + tr("category") + '<input id="category" maxlength="40" placeholder="' + tr("categoryHint") + '"/></label></div><label class="field-label">' + tr("description") + '<textarea id="description" rows="4" maxlength="500" placeholder="' + tr("descriptionHint") + '"></textarea></label><div class="field-label element-field"><span>' + tr("element") + '</span><input type="hidden" id="creature-element" value="knowledge"/><div class="element-picker" id="element-picker">' + (["blood", "death", "knowledge", "energy", "custom"] as ElementTheme[]).map(function (el) { return '<button type="button" class="element-choice element-' + el + '" data-element-choice="' + el + '"><i>' + elementSymbol(el) + '</i><b>' + tr(el) + '</b></button>'; }).join("") + '</div></div></div></div></section>' +
  '<section class="editor-panel" data-editor-panel="build"><section class="form-section defense-editor"><div class="form-section-heading"><div><h3>' + tr("defense") + '</h3><p>' + tr("damageReductionHelp") + '</p></div></div><div class="defense-editor-fields"><label class="toggle-editor"><input id="damage-reduction-enabled" type="checkbox"/><span>' + tr("damageReduction") + '</span></label><label class="field-label">' + tr("damageReduction") + '<input id="damage-reduction-value" type="number" min="0" step="1" value="0"/></label></div><div class="damage-defense-grid"><label class="field-label">' + tr("resistances") + '<input id="damage-resistances" type="text" placeholder="fire, physical, veneno"/></label><label class="field-label">' + tr("vulnerabilities") + '<input id="damage-vulnerabilities" type="text" placeholder="cold, psychic"/></label><label class="field-label">' + tr("immunities") + '<input id="damage-immunities" type="text" placeholder="poison, fire"/></label></div><p class="field-help damage-defense-help">' + tr("defenseTypesHelp") + '</p></section><section class="form-section"><div class="form-section-heading"><div><h3>' + tr("attributes") + '</h3><p>' + tr("attrHelp") + '</p></div><button type="button" class="add-row" id="add-attribute">＋ ' + tr("add") + '</button></div><div id="attributes-editor" class="collection-editor"></div></section><section class="form-section"><div class="form-section-heading"><div><h3>' + tr("resources") + '</h3><p>' + tr("resourceHelp") + '</p></div><button type="button" class="add-row" id="add-resource">＋ ' + tr("add") + '</button></div><div id="resources-editor" class="collection-editor"></div></section></section>' +
  '<section class="editor-panel" data-editor-panel="abilities"><section class="form-section"><div class="form-section-heading"><div><h3>' + tr("abilities") + '</h3><p>' + tr("abilityHelp") + '</p></div><button type="button" class="add-row" id="add-ability">＋ ' + tr("add") + '</button></div><div id="abilities-editor" class="collection-editor"></div></section><section class="form-section"><div class="form-section-heading"><div><h3>' + tr("conditions") + '</h3><p>' + tr("conditionsHelp") + '</p></div><button type="button" class="add-row" id="add-condition">＋ ' + tr("add") + '</button></div><div id="conditions-editor" class="collection-editor"></div></section></section>' +
   '<section class="editor-panel appearance-editor-panel" data-editor-panel="appearance"><section class="form-section"><div class="form-section-heading"><div><h3>' + tr("appearance") + '</h3><p>' + tr("appearanceHelp") + '</p></div></div><div class="appearance-editor-grid"><label class="field-label">' + tr("symbol") + '<input id="appearance-symbol" maxlength="4" placeholder="✧"/></label><label class="field-label">' + tr("accentColor") + '<input id="appearance-color" type="color" value="#dcb96b"/></label><label class="field-label">' + tr("font") + '<select id="appearance-font"><option value="cinzel">' + tr("fontCinzel") + '</option><option value="serif">' + tr("fontSerif") + '</option><option value="sans">' + tr("fontSans") + '</option><option value="fantasy">' + tr("fontFantasy") + '</option><option value="mono">' + tr("fontMono") + '</option></select></label><label class="field-label">' + tr("border") + '<select id="appearance-border"><option value="ornate">' + tr("borderOrnate") + '</option><option value="clean">' + tr("borderClean") + '</option><option value="minimal">' + tr("borderMinimal") + '</option></select></label><label class="field-label">' + tr("background") + '<select id="appearance-background"><option value="dark">' + tr("backgroundDark") + '</option><option value="parchment">' + tr("backgroundParchment") + '</option></select></label></div></section></section></div><div class="dialog-actions"><button type="button" class="button button-quiet" id="cancel">' + tr("cancel") + '</button><button type="submit" class="button button-primary">' + tr("save") + '</button></div></form></dialog>' +
  '<dialog id="templates-dialog" class="codex-dialog templates-dialog"><div class="dialog-head templates-dialog-head"><div><h2>' + tr("templatesTitle") + '</h2><p class="dialog-subtitle">' + tr("templatesHelp") + '</p></div><button type="button" class="dialog-close" id="templates-close">×</button></div><div class="element-template-grid">' + (["blood", "death", "knowledge", "energy"] as ElementTheme[]).map(function (element) { return '<button type="button" class="element-template-card element-' + element + '" data-template-element="' + element + '"><span class="element-template-mark">' + elementSymbol(element) + '</span><span class="element-template-copy"><strong>' + tr(element) + '</strong><small>' + tr("templateCardHelp") + '</small></span><span class="element-template-arrow">→</span></button>'; }).join("") + '</div><div class="dialog-actions"><button type="button" class="button button-quiet" id="templates-cancel">' + tr("cancel") + '</button></div></dialog>' +
  '<dialog id="sheet-dialog" class="codex-dialog sheet-dialog"><div class="sheet-content"><div class="dialog-head"><div><h2 id="sheet-title">Ficha</h2><p class="dialog-subtitle" id="sheet-subtitle"></p></div><button type="button" class="dialog-close" id="sheet-close">×</button></div><div id="sheet-body" class="sheet-body"></div><div class="dialog-actions sheet-actions"><button type="button" class="button button-quiet" id="sheet-close-bottom">' + tr("close") + '</button><button type="button" class="button button-quiet" id="sheet-link">' + tr("link") + '</button><button type="button" class="button button-quiet" id="sheet-duplicate">' + tr("duplicate") + '</button><button type="button" class="button button-primary" id="sheet-edit">' + tr("edit") + '</button></div></div></dialog>';

  bindMain();
}


function bindMain(): void {
  document.querySelector<HTMLSelectElement>("#language-select")?.addEventListener("change", function (event) {
    const value = (event.target as HTMLSelectElement).value;
    if (value === "pt" || value === "es" || value === "en") { storeLanguage(value); render(); void setupContextMenu(); }
  });
  document.querySelector("#show-encounters")?.addEventListener("click", function () { void renderEncounterManager(creatures, lang, function () { render(); }); });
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
      const previous = field.value as ElementTheme;
      const next = (button.dataset.elementChoice || "knowledge") as ElementTheme;
      if (next === "custom" && previous !== "custom") {
        const symbolField = document.querySelector<HTMLInputElement>("#appearance-symbol");
        if (symbolField && (!symbolField.value || symbolField.value === elementSymbol(previous))) symbolField.value = "✧";
      }
      field.value = next;
      field.dispatchEvent(new Event("change"));
    });
  });
  document.querySelector("#remove-image")?.addEventListener("click", function () { draftImageUrl = ""; renderPortraitPreview(); });
  document.querySelector<HTMLInputElement>("#creature-element")?.addEventListener("change", renderPortraitPreview);
  document.querySelectorAll<HTMLInputElement | HTMLSelectElement>("#appearance-symbol, #appearance-color, #appearance-font, #appearance-border, #appearance-background").forEach(function (field) {
    field.addEventListener("input", renderPortraitPreview);
    field.addEventListener("change", renderPortraitPreview);
  });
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
      if (!canManageCreatures) return;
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
  if (!canManageCreatures) return;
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
  draftAppearance = creature?.appearance ? Object.assign({}, creature.appearance) : { symbol:elementSymbol(selectedElement), accentColor:"#dcb96b", font:"cinzel", border:"ornate", background:"dark" };
  const appearanceFields: Record<string, string> = {
    "#appearance-symbol":draftAppearance.symbol, "#appearance-color":draftAppearance.accentColor,
    "#appearance-font":draftAppearance.font, "#appearance-border":draftAppearance.border, "#appearance-background":draftAppearance.background
  };
  Object.keys(appearanceFields).forEach(function (selector) { const field = document.querySelector<HTMLInputElement | HTMLSelectElement>(selector); if (field) field.value = appearanceFields[selector]; });
  const reduction = creature?.damageReduction || { enabled:false, value:0 };
  const reductionEnabled = document.querySelector<HTMLInputElement>("#damage-reduction-enabled");
  const reductionValue = document.querySelector<HTMLInputElement>("#damage-reduction-value");
  if (reductionEnabled) reductionEnabled.checked = reduction.enabled;
  if (reductionValue) reductionValue.value = String(reduction.value);
  const damageDefense = normalizeDamageDefense(creature?.damageDefense);
  document.querySelector<HTMLInputElement>("#damage-resistances")!.value = formatDamageTypes(damageDefense.resistances);
  document.querySelector<HTMLInputElement>("#damage-vulnerabilities")!.value = formatDamageTypes(damageDefense.vulnerabilities);
  document.querySelector<HTMLInputElement>("#damage-immunities")!.value = formatDamageTypes(damageDefense.immunities);
  const urlRow = document.querySelector<HTMLElement>("#portrait-url-row"); if (urlRow) urlRow.hidden = true;
  const portraitStatus = document.querySelector<HTMLElement>("#portrait-status"); if (portraitStatus) portraitStatus.textContent = "";
  document.querySelector<HTMLElement>("#dialog-title")!.textContent = mode === "duplicate" ? tr("editorDuplicate") : mode === "template" ? tr("editorTemplate") : creature ? tr("editorEdit") : tr("editorNew");
  draftAttributes = creature ? creature.attributes.map(function (v) { return Object.assign({}, v); }) : [];
  draftResources = creature ? creature.resources.map(function (v) { return Object.assign({}, v); }) : (mode === "template" ? [{ id:createId(), name:tr("healthResourceName"), kind:"bar", current:0, maximum:0, value:"", enabled:false, isHealth:true }] : []);
  draftAbilities = creature ? creature.abilities.map(function (v) { return Object.assign({ mode:"info" as const, resourceId:"", cost:0, rollFormula:"", rollOutput:"sum" as const, rollBonus:0, effectTarget:"resource" as const, effectResourceId:"", effectOperation:"add" as const, effectValue:0, trigger:"manual" as const, target:"self" as const, actionType:"action" as const }, v); }) : [];
  draftConditions = creature ? creature.conditions.map(function (v) { return Object.assign({}, v, { blockedActionTypes:(v.blockedActionTypes || []).slice(), periodicEffect:v.periodicEffect ? Object.assign({}, v.periodicEffect) : undefined }); }) : [];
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
  host.removeAttribute("style");
  if (element === "custom") host.setAttribute("style", sheetAppearanceVariables(appearanceFromFields(element), true));
  document.querySelectorAll<HTMLElement>("[data-element-choice]").forEach(function (button) { button.classList.toggle("is-active", button.dataset.elementChoice === element); });
  host.innerHTML = draftImageUrl
    ? '<img src="' + esc(draftImageUrl) + '" alt="' + esc(name) + '"/>'
    : '<span>' + (element === "custom" ? esc(appearanceFromFields(element).symbol) : elementSymbol(element)) + '</span>';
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
    const kinds: ResourceKind[] = ["bar","number","text","toggle","list","clock","charges","countdown","dicePool","calculated","state"];
    const kindOptions = kinds.map(function (k) { return '<option value="' + k + '" ' + (v.kind === k ? "selected" : "") + '>' + tr(k) + '</option>'; }).join("");
    let valueInputs = "";
    if (v.kind === "bar" || v.kind === "clock" || v.kind === "charges" || v.kind === "countdown" || v.kind === "dicePool") {
      valueInputs = '<label class="number-field"><span>' + tr("current") + '</span><input type="number" min="0" data-resource="current" data-index="' + i + '" value="' + v.current + '"/></label><label class="number-field"><span>' + tr("maximum") + '</span><input type="number" min="0" data-resource="maximum" data-index="' + i + '" value="' + v.maximum + '"/></label>';
      if (v.kind === "countdown") valueInputs += '<label class="number-field"><span>' + tr("roundDecrement") + '</span><input type="number" min="1" data-resource="roundDecrement" data-index="' + i + '" value="' + (v.roundDecrement || 1) + '"/></label>';
      if (v.kind === "dicePool") valueInputs += '<label class="number-field"><span>' + tr("diceSides") + '</span><input type="number" min="2" max="1000" data-resource="diceSides" data-index="' + i + '" value="' + (v.diceSides || 6) + '"/></label>';
    } else if (v.kind === "calculated") {
      valueInputs = '<label class="field-label">' + tr("calculatedFormula") + '<input data-resource="formula" data-index="' + i + '" value="' + esc(v.formula || "") + '" placeholder="@{forca} + @{bonus}"/></label><small>' + tr("calculatedHelp") + '</small>';
    } else if (v.kind === "state") {
      valueInputs = '<label class="field-label">' + tr("stateOptions") + '<input data-resource="options" data-index="' + i + '" value="' + esc((v.options || []).join(", ")) + '" placeholder="' + tr("stateOptionsHint") + '"/></label><label class="field-label">' + tr("initialState") + '<input data-resource="value" data-index="' + i + '" value="' + esc(v.value) + '"/></label>';
    } else if (v.kind === "number") valueInputs = '<input class="resource-single-value" type="number" data-resource="value" data-index="' + i + '" value="' + esc(v.value) + '" placeholder="' + tr("resourceNumeric") + '"/>';
    else if (v.kind === "text") valueInputs = '<input class="resource-single-value" type="text" data-resource="value" data-index="' + i + '" value="' + esc(v.value) + '" placeholder="' + tr("resourceText") + '"/>';
    else if (v.kind === "list") valueInputs = '<textarea class="resource-list-editor" rows="3" data-resource="value" data-index="' + i + '" placeholder="' + tr("list") + '">' + esc(v.value) + '</textarea>';
    else valueInputs = '<label class="toggle-editor"><input type="checkbox" data-resource="enabled" data-index="' + i + '" ' + (v.enabled ? "checked" : "") + '/><span>' + (v.enabled ? tr("on") : tr("off")) + '</span></label>';
    const healthChoice = v.kind === "bar" ? '<label class="resource-health-choice"><input type="checkbox" data-resource="isHealth" data-index="' + i + '" ' + (v.isHealth ? "checked" : "") + '/><span>' + tr("healthDisplay") + '</span></label>' : "";
    return '<div class="resource-editor-row"><div class="resource-editor-head"><input data-resource="name" data-index="' + i + '" value="' + esc(v.name) + '" placeholder="' + tr("resourceHint") + '"/><label class="resource-kind-label"><span>' + tr("format") + '</span><select data-resource-kind data-index="' + i + '">' + kindOptions + '</select></label><button type="button" class="remove-row" data-remove-resource="' + i + '">×</button></div><div class="resource-editor-values">' + valueInputs + '</div>' + healthChoice + '</div>';
  }).join("") : '<p class="collection-empty">' + tr("noResourcesEditor") + '</p>';

  bh.innerHTML = draftAbilities.length ? draftAbilities.map(function (v, i) {
    const resourceOptions = draftResources.filter(function (r) { return ["bar","number","clock","charges","countdown","dicePool"].includes(r.kind); }).map(function (r) {
      return '<option value="' + esc(r.id) + '" ' + (v.resourceId === r.id ? "selected" : "") + '>' + esc(r.name) + '</option>';
    }).join("");
    const modeOptions = '<option value="info" ' + (v.mode === "info" ? "selected" : "") + '>' + tr("abilityInfo") + '</option><option value="resource" ' + (v.mode === "resource" ? "selected" : "") + '>' + tr("abilityResource") + '</option><option value="roll" ' + (v.mode === "roll" ? "selected" : "") + '>' + tr("abilityRoll") + '</option><option value="effect" ' + (v.mode === "effect" ? "selected" : "") + '>' + tr("abilityEffect") + '</option>';
    const effectResourceOptions = draftResources.filter(function (r) { return ["bar","number","clock","toggle","charges","countdown","dicePool","state"].includes(r.kind); }).map(function (r) { return '<option value="' + esc(r.id) + '" ' + (v.effectResourceId === r.id ? "selected" : "") + '>' + esc(r.name) + '</option>'; }).join("");
    const costFields = v.mode !== "info" ? '<div class="ability-execution-fields"><label>' + tr("abilityResourceSelect") + '<select data-ability-resource data-index="' + i + '"><option value="">' + tr("none") + '</option>' + resourceOptions + '</select></label><label>' + tr("abilityCost") + '<input type="number" min="0" data-ability-cost data-index="' + i + '" value="' + num(v.cost) + '"/></label></div>' : "";
    const rollFields = '<div class="ability-execution-fields ability-roll-fields"><label>' + tr("rollFormula") + '<input data-ability-roll-formula data-index="' + i + '" value="' + esc(v.rollFormula) + '" placeholder="2d6+3"/></label><label>' + tr("rollOutput") + '<select data-ability-roll-output data-index="' + i + '"><option value="sum" ' + (v.rollOutput === "sum" ? "selected" : "") + '>' + tr("rollSum") + '</option><option value="individual" ' + (v.rollOutput === "individual" ? "selected" : "") + '>' + tr("rollIndividual") + '</option></select></label><label>' + tr("rollBonus") + '<input type="number" data-ability-roll-bonus data-index="' + i + '" value="' + num(v.rollBonus) + '"/></label><small>' + tr("rollHelp") + '</small></div>';
    const conditionOptions = draftConditions.map(function (condition) { return '<option value="' + esc(condition.id) + '" ' + (v.conditionId === condition.id ? "selected" : "") + '>' + esc(condition.name) + '</option>'; }).join("");
    const effectFields = v.mode === "effect" ? '<div class="ability-execution-fields ability-effect-fields"><label>' + tr("effectTarget") + '<select data-ability-effect-target data-index="' + i + '"><option value="resource" ' + (v.effectTarget === "resource" ? "selected" : "") + '>' + tr("effectResource") + '</option><option value="temporaryHp" ' + (v.effectTarget === "temporaryHp" ? "selected" : "") + '>' + tr("effectTemporaryHp") + '</option><option value="damageReduction" ' + (v.effectTarget === "damageReduction" ? "selected" : "") + '>' + tr("effectDamageReduction") + '</option><option value="condition" ' + (v.effectTarget === "condition" ? "selected" : "") + '>' + tr("effectCondition") + '</option></select></label>' +
      (v.effectTarget === "condition" ? '<label>' + tr("conditions") + '<select data-ability-condition data-index="' + i + '">' + conditionOptions + '</select></label><label>' + tr("durationRounds") + '<input type="number" min="0" data-ability-condition-duration data-index="' + i + '" value="' + (v.effectDurationRounds ?? 0) + '"/></label>' : "") +
      (v.effectTarget === "resource" ? '<label>' + tr("effectResource") + '<select data-ability-effect-resource data-index="' + i + '">' + effectResourceOptions + '</select></label>' : "") +
      (v.effectTarget !== "condition" ? '<label>' + tr("effectOperation") + '<select data-ability-effect-operation data-index="' + i + '"><option value="add" ' + (v.effectOperation === "add" ? "selected" : "") + '>' + tr("effectAdd") + '</option><option value="set" ' + (v.effectOperation === "set" ? "selected" : "") + '>' + tr("effectSet") + '</option>' + (v.effectTarget === "resource" ? '<option value="toggle" ' + (v.effectOperation === "toggle" ? "selected" : "") + '>' + tr("effectToggle") + '</option>' : "") + '</select></label><label>' + tr("effectValue") + '<input type="number" data-ability-effect-value data-index="' + i + '" value="' + num(v.effectValue) + '"/></label>' : "") + '</div>' : "";
    const triggerOptions = [["manual",tr("triggerManual")],["roundStart",tr("triggerRoundStart")],["roundEnd",tr("triggerRoundEnd")]].map(function (item) { return '<option value="' + item[0] + '" ' + (v.trigger === item[0] ? "selected" : "") + '>' + item[1] + '</option>'; }).join("");
    const actionOptions = [["action",tr("actionStandard")],["bonus",tr("actionBonus")],["reaction",tr("actionReaction")],["free",tr("actionFree")]].map(function (item) { return '<option value="' + item[0] + '" ' + ((v.actionType || "action") === item[0] ? "selected" : "") + '>' + item[1] + '</option>'; }).join("");
    const execution = v.mode === "resource" ? costFields : v.mode === "roll" ? costFields + rollFields : v.mode === "effect" ? costFields + rollFields + effectFields : "";
    return '<div class="ability-editor-row"><div class="ability-editor-top"><input data-ability="name" data-index="' + i + '" value="' + esc(v.name) + '" placeholder="' + tr("abilityHint") + '"/><button type="button" class="remove-row" data-remove-ability="' + i + '">×</button></div><textarea data-ability="description" data-index="' + i + '" rows="2" placeholder="' + tr("abilityDesc") + '">' + esc(v.description) + '</textarea><label class="ability-mode-label">' + tr("abilityMode") + '<select data-ability-mode data-index="' + i + '">' + modeOptions + '</select></label>' + execution + '<div class="ability-execution-fields"><label>' + tr("actionType") + '<select data-ability-action-type data-index="' + i + '">' + actionOptions + '</select></label><label>' + tr("trigger") + '<select data-ability-trigger data-index="' + i + '">' + triggerOptions + '</select></label></div></div>';
  }).join("") : '<p class="collection-empty">' + tr("noAbilities") + '</p>';

  const conditionsHost = document.querySelector<HTMLDivElement>("#conditions-editor");
  if (conditionsHost) conditionsHost.innerHTML = draftConditions.length ? draftConditions.map(function (condition, index) {
    const stateResources = draftResources.filter(function (resource) { return resource.kind === "state"; });
    const stateOptions = stateResources.map(function (resource) { return '<option value="' + esc(resource.id) + '" ' + (condition.stateResourceId === resource.id ? "selected" : "") + '>' + esc(resource.name) + '</option>'; }).join("");
    const healthResources = draftResources.filter(function (resource) { return resource.kind === "bar"; });
    const defaultHealth = healthResources.find(function (resource) { return resource.isHealth; }) || healthResources[0];
    const periodic = condition.periodicEffect;
    const periodicResourceId = (healthResources.find(function (resource) { return resource.id === periodic?.resourceId; }) || defaultHealth)?.id || "";
    const periodicOptions = healthResources.map(function (resource) { return '<option value="' + esc(resource.id) + '" ' + (periodicResourceId === resource.id ? "selected" : "") + '>' + esc(resource.name) + '</option>'; }).join("");
    const periodicTypeOptions = '<option value="none" ' + (!periodic ? "selected" : "") + '>' + tr("periodicNone") + '</option><option value="damage" ' + (periodic?.type === "damage" ? "selected" : "") + '>' + tr("periodicDamage") + '</option><option value="healing" ' + (periodic?.type === "healing" ? "selected" : "") + '>' + tr("periodicHealing") + '</option>';
    const blocked = condition.blockedActionTypes || [];
    const blockedOptions = [["action",tr("actionStandard")],["bonus",tr("actionBonus")],["reaction",tr("actionReaction")],["free",tr("actionFree")],["all",tr("allActions")]].map(function (item) {
      return '<option value="' + item[0] + '" ' + (blocked.includes(item[0] as "action"|"bonus"|"reaction"|"free"|"all") ? "selected" : "") + '>' + item[1] + '</option>';
    }).join("");
    const periodicFields = periodic ? '<div class="ability-execution-fields"><label>' + tr("periodicResource") + '<select data-condition="periodicResourceId" data-index="' + index + '">' + periodicOptions + '</select></label><label>' + tr("periodicAmount") + '<input type="number" min="0" data-condition="periodicAmount" data-index="' + index + '" value="' + num(periodic.amount) + '"/></label><label>' + tr("periodicFormula") + '<input data-condition="periodicFormula" data-index="' + index + '" value="' + esc(periodic.formula || "") + '" placeholder="1d6+2"/></label>' + (periodic.type === "damage" ? '<label>' + tr("periodicDamageType") + '<select data-condition="periodicDamageType" data-index="' + index + '">' + damageTypeOptions(lang, periodic.damageType || "") + '</select></label>' : "") + '</div>' : "";
    return '<article class="condition-editor-row"><div class="condition-editor-head"><input data-condition="name" data-index="' + index + '" value="' + esc(condition.name) + '" placeholder="' + tr("conditionName") + '"/><input class="condition-icon-input" data-condition="icon" data-index="' + index + '" value="' + esc(condition.icon) + '" maxlength="4" aria-label="' + tr("conditionIcon") + '"/><button type="button" class="remove-row" data-remove-condition="' + index + '">×</button></div><textarea data-condition="description" data-index="' + index + '" rows="2" placeholder="' + tr("conditionDescription") + '">' + esc(condition.description) + '</textarea>' +
      '<div class="ability-execution-fields"><label>' + tr("durationRounds") + '<input type="number" min="0" data-condition="durationRounds" data-index="' + index + '" value="' + condition.durationRounds + '"/></label><label>' + tr("stacking") + '<select data-condition="stacking" data-index="' + index + '"><option value="refresh" ' + (condition.stacking === "refresh" ? "selected" : "") + '>' + tr("stackRefresh") + '</option><option value="stack" ' + (condition.stacking === "stack" ? "selected" : "") + '>' + tr("stackAdd") + '</option><option value="replace" ' + (condition.stacking === "replace" ? "selected" : "") + '>' + tr("stackReplace") + '</option></select></label></div>' +
      '<div class="ability-execution-fields"><label>' + tr("rollModifier") + '<input type="number" data-condition="rollModifier" data-index="' + index + '" value="' + num(condition.rollModifier) + '"/></label><label>' + tr("incomingDamageModifier") + '<input type="number" data-condition="incomingDamageModifier" data-index="' + index + '" value="' + num(condition.incomingDamageModifier) + '"/></label></div>' +
      '<label class="condition-blocked-actions">' + tr("blockedActionTypes") + '<select multiple size="4" data-condition="blockedActionTypes" data-index="' + index + '">' + blockedOptions + '</select></label>' +
      '<div class="ability-execution-fields"><label>' + tr("linkedState") + '<select data-condition="stateResourceId" data-index="' + index + '"><option value="">' + tr("none") + '</option>' + stateOptions + '</select></label><label>' + tr("stateValue") + '<input data-condition="stateValue" data-index="' + index + '" value="' + esc(condition.stateValue || "") + '"/></label></div>' +
      '<div class="condition-periodic-editor"><label>' + tr("periodicEffect") + '<select data-condition="periodicType" data-index="' + index + '" ' + (!healthResources.length ? "disabled" : "") + '>' + periodicTypeOptions + '</select></label>' + periodicFields + (!healthResources.length ? '<small>' + tr("noHealthResource") + '</small>' : '<small>' + tr("periodicHelp") + '</small>') + '</div></article>';
  }).join("") : '<p class="collection-empty">' + tr("noConditions") + '</p>';

  document.querySelectorAll<HTMLInputElement>("[data-attr]").forEach(function (input) {
    input.addEventListener("input", function () { const a = draftAttributes[Number(input.dataset.index)]; if (a) a[input.dataset.attr as "label" | "value"] = input.value; });
  });
  document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("[data-resource]").forEach(function (input) {
    input.addEventListener("input", function () {
      const r = draftResources[Number(input.dataset.index)]; if (!r) return;
      const field = input.dataset.resource;
      if (field === "name" || field === "value" || field === "formula") (r as unknown as Record<string, unknown>)[field] = input.value;
      else if (field === "options") r.options = input.value.split(",").map(function (item) { return item.trim(); }).filter(Boolean);
      else if (field === "roundDecrement") r.roundDecrement = Math.max(1, num(input.value));
      else if (field === "diceSides") r.diceSides = Math.max(2, num(input.value));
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
      if (next === "state" && !(r.options || []).length) r.options = ["Normal","Alterado"];
      if (next === "state" && !r.value) r.value = (r.options || [])[0] || "";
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
  document.querySelectorAll<HTMLSelectElement>("[data-ability-condition]").forEach(function (select) { select.addEventListener("change", function () { const a = draftAbilities[Number(select.dataset.index)]; if (a) a.conditionId = select.value; }); });
  document.querySelectorAll<HTMLInputElement>("[data-ability-condition-duration]").forEach(function (input) { input.addEventListener("input", function () { const a = draftAbilities[Number(input.dataset.index)]; if (a) a.effectDurationRounds = Math.max(0, num(input.value)); }); });
  document.querySelectorAll<HTMLSelectElement>("[data-ability-trigger]").forEach(function (select) { select.addEventListener("change", function () { const a = draftAbilities[Number(select.dataset.index)]; if (a) a.trigger = select.value as Ability["trigger"]; }); });
  document.querySelectorAll<HTMLSelectElement>("[data-ability-action-type]").forEach(function (select) { select.addEventListener("change", function () { const a = draftAbilities[Number(select.dataset.index)]; if (a) a.actionType = select.value as Ability["actionType"]; }); });
  document.querySelectorAll<HTMLInputElement>("[data-ability-cost]").forEach(function (input) { input.addEventListener("input", function () { const a = draftAbilities[Number(input.dataset.index)]; if (a) a.cost = num(input.value); }); });
  document.querySelectorAll<HTMLInputElement>("[data-ability-roll-formula]").forEach(function (input) { input.addEventListener("input", function () { const a = draftAbilities[Number(input.dataset.index)]; if (a) a.rollFormula = input.value; }); });
  document.querySelectorAll<HTMLSelectElement>("[data-ability-roll-output]").forEach(function (input) { input.addEventListener("change", function () { const a = draftAbilities[Number(input.dataset.index)]; if (a) a.rollOutput = input.value === "individual" ? "individual" : "sum"; }); });
  document.querySelectorAll<HTMLInputElement>("[data-ability-roll-bonus]").forEach(function (input) { input.addEventListener("input", function () { const a = draftAbilities[Number(input.dataset.index)]; if (a) a.rollBonus = Number(input.value) || 0; }); });
  document.querySelectorAll<HTMLSelectElement>("[data-ability-effect-target]").forEach(function (input) { input.addEventListener("change", function () { const a = draftAbilities[Number(input.dataset.index)]; if (a) { a.effectTarget = input.value as Ability["effectTarget"]; a.effectOperation = a.effectTarget === "resource" ? a.effectOperation : (a.effectOperation === "toggle" ? "add" : a.effectOperation); renderCollections(); } }); });
  document.querySelectorAll<HTMLSelectElement>("[data-ability-effect-resource]").forEach(function (input) { input.addEventListener("change", function () { const a = draftAbilities[Number(input.dataset.index)]; if (a) a.effectResourceId = input.value; }); });
  document.querySelectorAll<HTMLSelectElement>("[data-ability-effect-operation]").forEach(function (input) { input.addEventListener("change", function () { const a = draftAbilities[Number(input.dataset.index)]; if (a) { a.effectOperation = input.value as Ability["effectOperation"]; renderCollections(); } }); });
  document.querySelectorAll<HTMLInputElement>("[data-ability-effect-value]").forEach(function (input) { input.addEventListener("input", function () { const a = draftAbilities[Number(input.dataset.index)]; if (a) a.effectValue = num(input.value); }); });
  document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>("[data-condition]").forEach(function (input) {
    const update = function (): void {
      const condition = draftConditions[Number(input.dataset.index)]; if (!condition) return;
      const field = input.dataset.condition || "";
      if (field === "name" || field === "description" || field === "icon" || field === "stateValue" || field === "stateResourceId") (condition as unknown as Record<string, string>)[field] = input.value;
      else if (field === "durationRounds") condition.durationRounds = Math.max(0, num(input.value));
      else if (field === "stacking") condition.stacking = input.value as ConditionDefinition["stacking"];
      else if (field === "rollModifier") condition.rollModifier = num(input.value);
      else if (field === "incomingDamageModifier") condition.incomingDamageModifier = num(input.value);
      else if (field === "blockedActionTypes" && input instanceof HTMLSelectElement) condition.blockedActionTypes = Array.from(input.selectedOptions).map(function (option) { return option.value as "action"|"bonus"|"reaction"|"free"|"all"; });
      else if (field === "periodicType") {
        const type = input.value;
        if (type === "none") condition.periodicEffect = undefined;
        else {
          const existing = condition.periodicEffect;
          const defaultHealth = draftResources.find(function (resource) { return resource.kind === "bar" && resource.isHealth; }) || draftResources.find(function (resource) { return resource.kind === "bar"; });
          condition.periodicEffect = {
            type:type as "damage"|"healing",
            resourceId:existing?.resourceId || defaultHealth?.id || "",
            amount:existing?.amount ?? 1,
            formula:existing?.formula || "",
            damageType:existing?.damageType || ""
          };
        }
        renderCollections();
        return;
      } else if (field === "periodicResourceId" && condition.periodicEffect) condition.periodicEffect.resourceId = input.value;
      else if (field === "periodicAmount" && condition.periodicEffect) condition.periodicEffect.amount = Math.max(0, num(input.value));
      else if (field === "periodicFormula" && condition.periodicEffect) condition.periodicEffect.formula = input.value;
      else if (field === "periodicDamageType" && condition.periodicEffect) condition.periodicEffect.damageType = input.value;
    };
    input.addEventListener(input instanceof HTMLSelectElement ? "change" : "input", update);
  });
  document.querySelectorAll<HTMLButtonElement>("[data-remove-condition]").forEach(function (button) {
    button.addEventListener("click", function () { draftConditions.splice(Number(button.dataset.removeCondition), 1); renderCollections(); });
  });
  document.querySelector<HTMLButtonElement>("#add-condition")?.addEventListener("click", function () {
    draftConditions.push({ id:createId(), name:"", description:"", icon:"✦", durationRounds:1, stacking:"refresh", stateResourceId:"", stateValue:"", rollModifier:0, incomingDamageModifier:0, blockedActionTypes:[] });
    renderCollections();
  });
  document.querySelector<HTMLButtonElement>("#add-attribute")!.onclick = function () { draftAttributes.push({ id:createId(), label:"", value:"" }); renderCollections(); };
  document.querySelector<HTMLButtonElement>("#add-resource")!.onclick = function () { draftResources.push({ id:createId(), name:"", kind:"bar", current:0, maximum:0, value:"", enabled:false, isHealth:!draftResources.some(function (resource) { return resource.isHealth; }) }); renderCollections(); };
  document.querySelector<HTMLButtonElement>("#add-ability")!.onclick = function () { draftAbilities.push({ id:createId(), name:"", description:"", mode:"info", resourceId:"", cost:0, rollFormula:"", rollOutput:"sum", rollBonus:0, effectTarget:"resource", effectResourceId:"", effectOperation:"add", effectValue:0, trigger:"manual", target:"self", actionType:"action" }); renderCollections(); };
}

function saveEditor(): void {
  if (!canManageCreatures) return;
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
    conditions:draftConditions.filter(function (condition) { return condition.name.trim(); }).map(function (condition) { return Object.assign({}, condition, { name:condition.name.trim(), description:condition.description.trim(), periodicEffect:condition.periodicEffect ? Object.assign({}, condition.periodicEffect) : undefined, blockedActionTypes:(condition.blockedActionTypes || []).slice() }); }),
    imageUrl:draftImageUrl,
    element:(document.querySelector<HTMLSelectElement>("#creature-element")?.value || "knowledge") as ElementTheme,
    appearance:appearanceFromFields((document.querySelector<HTMLInputElement>("#creature-element")?.value || "knowledge") as ElementTheme),
    damageReduction:{ enabled:Boolean(document.querySelector<HTMLInputElement>("#damage-reduction-enabled")?.checked), value:num(document.querySelector<HTMLInputElement>("#damage-reduction-value")?.value) },
     damageDefense:{ resistances:parseDamageTypes(document.querySelector<HTMLInputElement>("#damage-resistances")?.value), vulnerabilities:parseDamageTypes(document.querySelector<HTMLInputElement>("#damage-vulnerabilities")?.value), immunities:parseDamageTypes(document.querySelector<HTMLInputElement>("#damage-immunities")?.value) },
    createdAt:existing?.createdAt || Date.now()
  };
  creatures = existing ? creatures.map(function (c) { return c.id === id ? creature : c; }) : [creature].concat(creatures);
  if (save()) { document.querySelector<HTMLDialogElement>("#creature-dialog")?.close(); selectedCategory = "Todas"; render(); }
}

function stateFor(linked: LinkedInstance, r: Resource): ResourceState {
  return linked.resourceState[r.id] || { current:r.current, maximum:r.maximum, value:r.value, enabled:r.enabled };
}
function showResource(r: Resource, state: ResourceState): string {
  if (r.kind === "bar" || r.kind === "clock" || r.kind === "charges" || r.kind === "countdown" || r.kind === "dicePool") return state.current + " / " + state.maximum;
  if (r.kind === "number") return state.value || "—";
  if (r.kind === "toggle") return state.enabled ? tr("on") : tr("off");
  return state.value || "—";
}
function sheetPresentation(c: Creature): string {
  const appearance = c.appearance || { symbol:elementSymbol(c.element), accentColor:"#dcb96b", font:"cinzel", border:"ornate", background:"dark" };
  return 'style="' + sheetAppearanceVariables(appearance, c.element === "custom") + '" data-sheet-border="' + esc(appearance.border) + '" data-sheet-background="' + esc(appearance.background) + '"';
}
function damageDefenseMarkup(profile: DamageDefenseProfile, compact = false): string {
  const groups: Array<{ key: string; values: string[]; css: string }> = [
    { key:"resistances", values:profile.resistances, css:"is-resistance" },
    { key:"vulnerabilities", values:profile.vulnerabilities, css:"is-vulnerability" },
    { key:"immunities", values:profile.immunities, css:"is-immunity" }
  ];
  const entries = groups.filter(function (group) { return group.values.length > 0; });
  if (!entries.length) return "";
  return '<div class="damage-defense-summary' + (compact ? ' is-compact' : '') + '">' + entries.map(function (group) {
    return '<div class="damage-defense-row ' + group.css + '"><strong>' + tr(group.key) + '</strong><span>' + group.values.map(function (value) { return esc(damageTypeLabel(value, lang)); }).join(", ") + '</span></div>';
  }).join("") + '</div>';
}

function abilityButton(ability: Ability, prefix = "instance"): string {
  if (ability.mode !== "resource" && ability.mode !== "roll" && ability.mode !== "effect") return "";
  return '<button type="button" class="ability-action-button" data-' + prefix + '-ability="' + esc(ability.id) + '">' + tr("useAbility") + '</button>' +
    (ability.mode === "roll" ? '<output class="ability-roll-result" data-roll-output="' + esc(ability.id) + '"></output>' : "");
}

function duplicateCreature(source: Creature): void {
  if (!canManageCreatures) return;
  const resourceIds = new Map<string, string>();
  source.resources.forEach(function (resource) { resourceIds.set(resource.id, createId()); });
  const cloneResource = function (resource: Resource): Resource { return Object.assign({}, resource, { id:resourceIds.get(resource.id) || createId() }); };
  const duplicate: Creature = {
    ...source, id:createId(), name:source.name + tr("duplicateSuffix"),
    attributes:source.attributes.map(function (attribute) { return Object.assign({}, attribute, { id:createId() }); }),
    resources:source.resources.map(cloneResource),
    abilities:source.abilities.map(function (ability) { return Object.assign({}, ability, { id:createId(), resourceId:resourceIds.get(ability.resourceId) || "", effectResourceId:resourceIds.get(ability.effectResourceId) || "", conditionId:ability.conditionId ? ability.conditionId : undefined }); }),
    conditions:source.conditions.map(function (condition) { return Object.assign({}, condition, { id:createId(), stateResourceId:resourceIds.get(condition.stateResourceId || "") || "", periodicEffect:condition.periodicEffect ? Object.assign({}, condition.periodicEffect, { resourceId:resourceIds.get(condition.periodicEffect.resourceId) || "" }) : undefined }); }),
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
  ["#sheet-edit","#sheet-duplicate","#sheet-link"].forEach(function (selector) {
    const button = document.querySelector<HTMLElement>(selector);
    if (button) button.hidden = !canManageCreatures;
  });
  document.querySelector<HTMLElement>("#sheet-subtitle")!.textContent = [c.system, c.category].filter(Boolean).join(" · ") || tr("unknownSystem");
  let markup = '<header class="sheet-hero element-' + c.element + '" data-glyph="' + esc(c.appearance.symbol) + '">' + portraitMarkup(c, "sheet-hero-portrait") + '<div><span class="element-name">' + esc(c.appearance.symbol) + ' ' + tr(c.element) + '</span><h2>' + esc(c.name) + '</h2><p>' + esc([c.system, c.category].filter(Boolean).join(" · ")) + '</p></div></header>';
  if (c.description) markup += '<section class="sheet-description"><p>' + esc(c.description) + '</p></section>';
  if (c.attributes.length) markup += '<section class="sheet-section"><div class="sheet-section-title"><h3>' + tr("attributes") + '</h3></div><div class="attribute-grid">' + c.attributes.map(function (a) { return '<div class="attribute-item"><span>' + esc(a.label) + '</span><strong>' + esc(a.value || "—") + '</strong></div>'; }).join("") + '</div></section>';
  if (c.resources.length) markup += '<section class="sheet-section"><div class="sheet-section-title"><h3>' + tr("resources") + '</h3></div><div class="sheet-resource-list">' + c.resources.map(function (r) {
    if (r.kind === "bar") return '<div class="sheet-resource is-bar">' + barMarkup(r.name, r.current, r.maximum) + '</div>';
    if (r.kind === "clock") return '<div class="sheet-resource is-bar">' + clockMarkup(r.name, r.current, r.maximum) + '</div>';
    const summary = showResource(r, { current:r.current, maximum:r.maximum, value:r.value, enabled:r.enabled });
    return '<div class="sheet-resource"><div class="resource-label"><strong>' + esc(r.name) + '</strong><span>' + esc(summary) + '</span></div></div>';
  }).join("") + '</div></section>';
  if (c.abilities.length) markup += '<section class="sheet-section"><div class="sheet-section-title"><h3>' + tr("abilities") + '</h3></div><div class="sheet-ability-list">' + c.abilities.map(function (a) { return '<article class="sheet-ability"><h4>' + esc(a.name) + '</h4><p>' + esc(a.description || "—") + '</p></article>'; }).join("") + '</div></section>';
  if (c.conditions.length) markup += '<section class="sheet-section"><div class="sheet-section-title"><h3>' + tr("conditions") + '</h3></div><div class="condition-chip-list">' + c.conditions.map(function (condition) { return '<span class="condition-chip"><i>' + esc(condition.icon) + '</i>' + esc(condition.name) + '</span>'; }).join("") + '</div></section>';
  if (damageDefenseMarkup(c.damageDefense)) markup += '<section class="sheet-section"><div class="sheet-section-title"><h3>' + tr("defense") + '</h3></div>' + damageDefenseMarkup(c.damageDefense) + '</section>';
  body.dataset.element = c.element;
  body.className = "sheet-body sheet-customized element-" + c.element;
  body.setAttribute("style", sheetPresentation(c).match(/style="([^"]+)"/)?.[1] || "");
  body.dataset.sheetBorder = c.appearance.border;
  body.dataset.sheetBackground = c.appearance.background;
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
    const linked: LinkedInstance = { schemaVersion:1, instanceId:createId(), template:JSON.parse(JSON.stringify(c)) as Creature, resourceState:initialState(c), activeConditions:[], abilityUses:{}, damageReduction:c.damageReduction?.enabled ? c.damageReduction.value : 0, temporaryHp:0 };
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
      icons:[{
        icon,
        label:tr("quickControls"),
        filter:{ max:1, roles:["GM"], every:[{ key:"layer", value:"CHARACTER" }] }
      }],
      // Owl Trackers-style context embed: controls stay inside the token context menu.
      embed:{ url:mapPageUrl("map-token"), height:500 }
    });
  } catch (error) {
    console.warn("Monster Codex: token context controls could not be created.", error);
  }
}

function renderInstance(linked: LinkedInstance, editable: boolean): string {
  const c = linked.template;
  const resources = c.resources || [];
  let resourceMarkup = "";
  if (!resources.length) resourceMarkup = '<p class="collection-empty">' + tr("noResourcesInstance") + '</p>';
  resources.forEach(function (r) {
    const state = stateFor(linked, r);
    const counted = r.kind === "bar" || r.kind === "clock" || r.kind === "charges" || r.kind === "countdown" || r.kind === "dicePool";
    const calculated = r.kind === "calculated" ? evaluateCalculatedValue(r.formula || "", resources, linked.resourceState, c.attributes) : null;
    let preview = '<div class="resource-label"><strong>' + esc(r.name) + '</strong></div>';
    let controls = "";
    if (r.kind === "bar") preview = barMarkup(r.name, state.current, state.maximum);
    else if (r.kind === "clock") preview = clockMarkup(r.name, state.current, state.maximum);
    else if (r.kind === "charges" || r.kind === "countdown" || r.kind === "dicePool") {
      preview = '<div class="resource-label"><strong>' + esc(r.name) + '</strong><span>' + state.current + ' / ' + state.maximum + (r.kind === "dicePool" ? ' · d' + (r.diceSides || 6) : "") + '</span></div>';
    } else if (r.kind === "calculated") {
      preview = '<div class="resource-label"><strong>' + esc(r.name) + '</strong><span class="calculated-value">' + (calculated === null ? "—" : String(calculated)) + '</span></div>';
    } else preview = '<div class="resource-label"><strong>' + esc(r.name) + '</strong></div>';

    if (r.kind === "state") {
      const options = (r.options || []).map(function (option) { return '<option value="' + esc(option) + '" ' + (state.value === option ? "selected" : "") + '>' + esc(option) + '</option>'; }).join("");
      controls = editable
        ? '<select class="instance-text-control" data-resource-id="' + esc(r.id) + '" data-field="value">' + options + '</select>'
        : '<div class="instance-read-value">' + esc(state.value || "—") + '</div>';
    } else if (counted) {
      controls = editable ? '<div class="instance-bar-controls"><label><span>' + tr("current") + '</span><input type="number" min="0" data-resource-id="' + esc(r.id) + '" data-field="current" value="' + state.current + '"/></label><label><span>' + tr("maximum") + '</span><input type="number" min="0" data-resource-id="' + esc(r.id) + '" data-field="maximum" value="' + state.maximum + '"/></label></div>' : '<div class="instance-read-value">' + showResource(r, state) + '</div>';
      if (editable && r.kind === "dicePool") controls += '<button type="button" class="button button-quiet dice-pool-roll" data-resource-roll="' + esc(r.id) + '">' + tr("rollOneDie") + ' · d' + (r.diceSides || 6) + '</button><output class="ability-roll-result" data-resource-roll-output="' + esc(r.id) + '"></output>';
    } else if (r.kind === "calculated") {
      controls = '<small class="field-help">' + tr("calculatedHelp") + '</small>';
    } else if (!editable) {
      controls = r.kind === "list"
        ? '<div class="instance-list-read">' + esc(state.value).split(/\r?\n/).filter(Boolean).map(function (line) { return '<span>' + esc(line) + '</span>'; }).join("") + '</div>'
        : '<div class="instance-read-value">' + esc(showResource(r, state)) + '</div>';
    } else if (r.kind === "number") controls = '<input class="instance-text-control" type="number" data-resource-id="' + esc(r.id) + '" data-field="value" value="' + esc(state.value) + '"/>';
    else if (r.kind === "text") controls = '<input class="instance-text-control" type="text" data-resource-id="' + esc(r.id) + '" data-field="value" value="' + esc(state.value) + '"/>';
    else if (r.kind === "list") controls = '<textarea class="resource-list-editor" rows="3" data-resource-id="' + esc(r.id) + '" data-field="value">' + esc(state.value) + '</textarea>';
    else controls = '<label class="instance-toggle"><input type="checkbox" data-resource-id="' + esc(r.id) + '" data-field="enabled" ' + (state.enabled ? "checked" : "") + '/><span>' + (state.enabled ? tr("on") : tr("off")) + '</span></label>';
    resourceMarkup += '<div class="instance-resource' + (counted ? " is-bar" : "") + '">' + preview + controls + '</div>';
  });

  const attributes = c.attributes.length ? '<div class="attribute-grid">' + c.attributes.map(function (item) { return '<div class="attribute-item"><span>' + esc(item.label) + '</span><strong>' + esc(item.value || "—") + '</strong></div>'; }).join("") + '</div>' : '<p class="collection-empty">' + tr("noAttr") + '</p>';
  const abilities = c.abilities.length ? '<div class="sheet-ability-list">' + c.abilities.map(function (ability) {
    return '<article class="sheet-ability"><h4>' + esc(ability.name) + '</h4><p>' + esc(ability.description || "—") + '</p>' + (editable && ability.trigger === "manual" ? abilityButton(ability) : "") + (ability.trigger !== "manual" ? '<small class="field-help">' + tr(ability.trigger === "roundStart" ? "triggerRoundStart" : "triggerRoundEnd") + '</small>' : "") + '<output class="instance-action-output" data-action-output="' + esc(ability.id) + '"></output></article>';
  }).join("") + '</div>' : '<p class="collection-empty">' + tr("noAbility") + '</p>';

  const activeConditions = linked.activeConditions || [];
  const conditionMarkup = activeConditions.length
    ? '<div class="condition-chip-list">' + activeConditions.map(function (condition) {
      return '<span class="condition-chip"><i>' + esc(condition.icon) + '</i>' + esc(condition.name) + (condition.stacks > 1 ? ' ×' + condition.stacks : '') + (condition.remainingRounds !== null ? ' · ' + condition.remainingRounds + ' ' + tr("roundsShort") : "") + (editable ? '<button type="button" data-remove-active-condition="' + esc(condition.id) + '" aria-label="' + tr("removeCondition") + '">×</button>' : '') + '</span>';
    }).join("") + '</div>' : '<p class="collection-empty">' + tr("noActiveConditions") + '</p>';
  const conditionChoices = c.conditions.map(function (condition) { return '<option value="' + esc(condition.id) + '">' + esc(condition.icon + " " + condition.name) + '</option>'; }).join("");
  const conditionActions = editable && c.conditions.length
    ? '<div class="instance-condition-actions"><select id="instance-condition-choice">' + conditionChoices + '</select><button type="button" class="button button-quiet" id="instance-add-condition">' + tr("applyCondition") + '</button></div>'
    : "";
  const conditionSection = '<section class="sheet-section"><div class="sheet-section-title"><h3>' + tr("activeConditions") + '</h3></div>' + conditionMarkup + conditionActions + '</section>';
  const defense = '<section class="sheet-section instance-defense"><div class="sheet-section-title"><h3>' + tr("defense") + '</h3></div><div class="instance-defense-fields"><label>' + tr("effectTemporaryHp") + '<input type="number" min="0" data-instance-temporary-hp value="' + num(linked.temporaryHp) + '" ' + (editable ? "" : "disabled") + '/></label><label>' + tr("damageReduction") + '<input type="number" min="0" data-instance-damage-reduction value="' + num(linked.damageReduction ?? (c.damageReduction.enabled ? c.damageReduction.value : 0)) + '" ' + (editable ? "" : "disabled") + '/></label></div>' + damageDefenseMarkup(c.damageDefense) + '</section>';
  const appearance = sheetPresentation(c);
  return '<main class="instance-shell sheet-customized element-' + c.element + '" ' + appearance + ' data-element="' + c.element + '"><header class="instance-header" data-glyph="' + esc(c.appearance.symbol) + '">' + portraitMarkup(c, "instance-portrait") + '<div class="instance-heading"><span class="element-name">' + esc(c.appearance.symbol) + ' ' + tr(c.element) + '</span><h1>' + esc(c.name) + '</h1><p>' + esc([c.system, c.category].filter(Boolean).join(" · ")) + '</p></div></header>' + (c.description ? '<section class="sheet-description"><p>' + esc(c.description) + '</p></section>' : '') + '<section class="sheet-section"><div class="sheet-section-title"><h3>' + tr("inGame") + '</h3></div><div class="instance-resource-list">' + resourceMarkup + '</div></section>' + conditionSection + defense + '<section class="sheet-section"><div class="sheet-section-title"><h3>' + tr("attributes") + '</h3></div>' + attributes + '</section><section class="sheet-section"><div class="sheet-section-title"><h3>' + tr("abilities") + '</h3></div>' + abilities + '</section>' + (editable ? '' : '<p class="sheet-note">' + tr("gmOnly") + '</p>') + '<div class="instance-footer">' + (editable ? '<button type="button" class="button button-primary" id="instance-save">' + tr("saveState") + '</button><button type="button" class="button button-quiet" id="instance-unlink">' + tr("unlink") + '</button>' : '') + '<button type="button" class="button button-quiet" id="instance-close">' + tr("close") + '</button></div></main>';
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
    const linked: LinkedInstance = {
      schemaVersion:1,
      instanceId:text(value.instanceId) || createId(),
      template,
      resourceState:typeof value.resourceState === "object" && value.resourceState !== null ? value.resourceState as Record<string, ResourceState> : {},
      activeConditions:normalizeActiveConditions(value.activeConditions),
      abilityUses:typeof value.abilityUses === "object" && value.abilityUses !== null ? value.abilityUses as Record<string, number> : {},
      damageReduction:num(value.damageReduction ?? (template.damageReduction?.enabled ? template.damageReduction.value : 0)),
      temporaryHp:num(value.temporaryHp)
    };
    const editable = await OBR.player.getRole() === "GM";
    app.innerHTML = renderInstance(linked, editable);
    document.querySelector("#instance-close")?.addEventListener("click", function () { void OBR.modal.close(EXTENSION_ID + "/instance-sheet"); });

    const saveLinked = async function (showNotice = true, readForm = true): Promise<void> {
      const next: Record<string, ResourceState> = Object.assign({}, linked.resourceState);
      if (readForm) document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>("[data-resource-id]").forEach(function (input) {
        const id = input.dataset.resourceId || "";
        const resource = template.resources.find(function (item) { return item.id === id; });
        if (!resource) return;
        const state = Object.assign({}, next[id] || { current:resource.current, maximum:resource.maximum, value:resource.value, enabled:resource.enabled });
        const field = input.dataset.field || "";
        if (field === "current" || field === "maximum") state[field] = num(input.value);
        else if (field === "value") state.value = input.value;
        else if (field === "enabled") state.enabled = (input as HTMLInputElement).checked;
        next[id] = state;
      });
      linked.resourceState = next;
      if (readForm) {
        linked.damageReduction = num(document.querySelector<HTMLInputElement>("[data-instance-damage-reduction]")?.value ?? linked.damageReduction);
        linked.temporaryHp = num(document.querySelector<HTMLInputElement>("[data-instance-temporary-hp]")?.value ?? linked.temporaryHp);
      }
      await OBR.scene.items.updateItems([item], function (items) {
        items.forEach(function (sceneItem) {
          const latest = sceneItem.metadata[META_KEY];
          if (typeof latest === "object" && latest !== null) sceneItem.metadata[META_KEY] = Object.assign({}, latest, {
            resourceState:linked.resourceState, activeConditions:linked.activeConditions, abilityUses:linked.abilityUses,
            damageReduction:linked.damageReduction, temporaryHp:linked.temporaryHp
          });
        });
      });
      if (showNotice) alert(tr("saved"));
    };

    if (editable) {
      const syncLinkedField = function (input: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement): void {
        const id = input.dataset.resourceId || "";
        const resource = template.resources.find(function (item) { return item.id === id; });
        if (resource) {
          const state = Object.assign({}, linked.resourceState[id] || { current:resource.current, maximum:resource.maximum, value:resource.value, enabled:resource.enabled });
          const field = input.dataset.field || "";
          if (field === "current" || field === "maximum") state[field] = num(input.value);
          else if (field === "value") state.value = input.value;
          else if (field === "enabled") state.enabled = (input as HTMLInputElement).checked;
          linked.resourceState[id] = state;
        }
      };
      document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>("[data-resource-id]").forEach(function (input) {
        input.addEventListener("input", function () { syncLinkedField(input); });
        input.addEventListener("change", function () { syncLinkedField(input); });
      });
      document.querySelector<HTMLInputElement>("[data-instance-temporary-hp]")?.addEventListener("input", function (input) { linked.temporaryHp = num((input.currentTarget as HTMLInputElement).value); });
      document.querySelector<HTMLInputElement>("[data-instance-damage-reduction]")?.addEventListener("input", function (input) { linked.damageReduction = num((input.currentTarget as HTMLInputElement).value); });
      document.querySelector<HTMLButtonElement>("#instance-save")?.addEventListener("click", function () {
        void saveLinked().then(function () { void openInstancePage(itemId); }).catch(function (error) { console.error(error); alert(tr("saveFail")); });
      });
      document.querySelector<HTMLButtonElement>("#instance-unlink")?.addEventListener("click", async function () {
        if (!confirm(tr("unlinkConfirm"))) return;
        try {
          await OBR.scene.items.updateItems([item], function (items) { items.forEach(function (sceneItem) { delete sceneItem.metadata[META_KEY]; }); });
          alert(tr("unlinked"));
          void OBR.modal.close(EXTENSION_ID + "/instance-sheet");
        } catch (error) { console.error(error); alert(tr("saveFail")); }
      });
      document.querySelectorAll<HTMLButtonElement>("[data-instance-ability]").forEach(function (button) {
        button.addEventListener("click", function () {
          const ability = template.abilities.find(function (entry) { return entry.id === button.dataset.instanceAbility; });
          if (!ability) return;
          const result = executeAbility(ability, template, linked, 1);
          const output = document.querySelector<HTMLOutputElement>('[data-action-output="' + ability.id + '"]');
          if (!result.ok) { if (output) output.textContent = result.message; else alert(result.message); return; }
          void saveLinked(false, false).then(function () {
            void openInstancePage(itemId).then(function () {
              const refreshedOutput = document.querySelector<HTMLOutputElement>('[data-action-output="' + ability.id + '"]');
              if (refreshedOutput) refreshedOutput.textContent = result.message;
            });
          }).catch(function (error) { console.error(error); alert(tr("saveFail")); });
        });
      });
      document.querySelector<HTMLButtonElement>("#instance-add-condition")?.addEventListener("click", function () {
        const id = document.querySelector<HTMLSelectElement>("#instance-condition-choice")?.value || "";
        const definition = template.conditions.find(function (condition) { return condition.id === id; });
        if (!definition) return;
        applyCondition(linked, definition, 1);
        void saveLinked(false, false).then(function () { void openInstancePage(itemId); }).catch(function (error) { console.error(error); alert(tr("saveFail")); });
      });
      document.querySelectorAll<HTMLButtonElement>("[data-remove-active-condition]").forEach(function (button) {
        button.addEventListener("click", function () {
          if (!removeCondition(linked, button.dataset.removeActiveCondition || "")) return;
          void saveLinked(false, false).then(function () { void openInstancePage(itemId); }).catch(function (error) { console.error(error); alert(tr("saveFail")); });
        });
      });
      document.querySelectorAll<HTMLButtonElement>("[data-resource-roll]").forEach(function (button) {
        button.addEventListener("click", function () {
          const resource = template.resources.find(function (entry) { return entry.id === button.dataset.resourceRoll; });
          if (!resource || resource.kind !== "dicePool") return;
          const state = Object.assign({}, linked.resourceState[resource.id] || { current:resource.current, maximum:resource.maximum, value:resource.value, enabled:resource.enabled });
          if (state.current < 1) { alert(tr("dicePoolEmpty")); return; }
          try {
            const roll = rollDice("1d" + (resource.diceSides || 6));
            state.current = Math.max(0, state.current - 1);
            linked.resourceState[resource.id] = state;
            void saveLinked(false, false).then(function () {
              void openInstancePage(itemId).then(function () {
                const output = document.querySelector<HTMLOutputElement>('[data-resource-roll-output="' + resource.id + '"]');
                if (output) output.textContent = formatDiceRoll(roll, "sum");
              });
            }).catch(function (error) { console.error(error); alert(tr("saveFail")); });
          } catch (error) { alert(tr("rollError")); }
        });
      });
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
  if (mode === "map-token") {
    document.body.classList.add("instance-mode", "map-popover-mode");
    creatures = load();
    OBR.onReady(function () {
      document.body.classList.add("obr-ready");
      const app = document.querySelector<HTMLDivElement>("#app");
      if (!app) return;
      const renderSelection = async function (): Promise<void> {
        const selection = await OBR.player.getSelection();
        if (!selection || selection.length !== 1) {
          app.innerHTML = '<main class="mc-card"><p class="mc-message">Selecione um único token de personagem.</p></main>';
          return;
        }
        await renderMapTokenPopover(selection[0], lang, app, creatures);
      };
      void renderSelection();
      OBR.player.onChange(function () { void renderSelection(); });
    });
    return;
  }
  creatures = load();
  render();
  OBR.onReady(async function () {
    document.body.classList.add("obr-ready");
    canManageCreatures = await OBR.player.getRole() === "GM";
    render();
    void setupContextMenu();
    void removeLegacyCombatPanel();
    console.info("Monster Codex " + VERSION + " connected to Owlbear Rodeo.");
  });
}

start();