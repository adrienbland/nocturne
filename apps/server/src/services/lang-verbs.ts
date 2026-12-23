import type { LangTense, LangVerb, LearnLevel } from "@nocturne/shared";

/**
 * Verbs to conjugate. What follows a rule is built by it; what does not is written out in full.
 * English: base|past|participle|French ("a/b": both are right).
 */
const EN = `
be|was/were|been|être
have|had|had|avoir
do|did|done|faire
go|went|gone|aller
say|said|said|dire
get|got|got/gotten|obtenir, devenir
make|made|made|faire, fabriquer
know|knew|known|savoir, connaître
think|thought|thought|penser
take|took|taken|prendre
see|saw|seen|voir
come|came|come|venir
give|gave|given|donner
find|found|found|trouver
tell|told|told|raconter, dire à
become|became|become|devenir
leave|left|left|quitter, partir
feel|felt|felt|ressentir
put|put|put|mettre
bring|brought|brought|apporter
begin|began|begun|commencer
keep|kept|kept|garder
hold|held|held|tenir
write|wrote|written|écrire
stand|stood|stood|être debout
hear|heard|heard|entendre
let|let|let|laisser
mean|meant|meant|signifier
set|set|set|poser, régler
meet|met|met|rencontrer
run|ran|run|courir, exécuter
pay|paid|paid|payer
sit|sat|sat|être assis
speak|spoke|spoken|parler
read|read|read|lire
lead|led|led|mener
grow|grew|grown|grandir, pousser
lose|lost|lost|perdre
fall|fell|fallen|tomber
send|sent|sent|envoyer
build|built|built|construire
understand|understood|understood|comprendre
draw|drew|drawn|dessiner
break|broke|broken|casser
spend|spent|spent|dépenser, passer (du temps)
cut|cut|cut|couper
rise|rose|risen|se lever, monter
drive|drove|driven|conduire
buy|bought|bought|acheter
wear|wore|worn|porter (un vêtement)
choose|chose|chosen|choisir
eat|ate|eaten|manger
drink|drank|drunk|boire
sleep|slept|slept|dormir
teach|taught|taught|enseigner
sell|sold|sold|vendre
catch|caught|caught|attraper
fight|fought|fought|se battre
throw|threw|thrown|lancer, jeter
fly|flew|flown|voler
forget|forgot|forgotten|oublier
hide|hid|hidden|cacher
ride|rode|ridden|monter (à vélo, à cheval)
ring|rang|rung|sonner
sing|sang|sung|chanter
swim|swam|swum|nager
steal|stole|stolen|voler (dérober)
wake|woke|woken|se réveiller
win|won|won|gagner
hit|hit|hit|frapper
hurt|hurt|hurt|blesser, faire mal
cost|cost|cost|coûter
shut|shut|shut|fermer
split|split|split|diviser
bite|bit|bitten|mordre
blow|blew|blown|souffler
freeze|froze|frozen|geler
shake|shook|shaken|secouer
show|showed|shown/showed|montrer
seek|sought|sought|chercher
`;

/** infinitive|French|present|indefinido|present subjunctive|stem of the future|participle */
const ES = `
hablar|parler|hablo,hablas,habla,hablamos,habláis,hablan|hablé,hablaste,habló,hablamos,hablasteis,hablaron|hable,hables,hable,hablemos,habléis,hablen|hablar|hablado
comer|manger|como,comes,come,comemos,coméis,comen|comí,comiste,comió,comimos,comisteis,comieron|coma,comas,coma,comamos,comáis,coman|comer|comido
vivir|vivre, habiter|vivo,vives,vive,vivimos,vivís,viven|viví,viviste,vivió,vivimos,vivisteis,vivieron|viva,vivas,viva,vivamos,viváis,vivan|vivir|vivido
ser|être (identité)|soy,eres,es,somos,sois,son|fui,fuiste,fue,fuimos,fuisteis,fueron|sea,seas,sea,seamos,seáis,sean|ser|sido
estar|être (état, lieu)|estoy,estás,está,estamos,estáis,están|estuve,estuviste,estuvo,estuvimos,estuvisteis,estuvieron|esté,estés,esté,estemos,estéis,estén|estar|estado
tener|avoir|tengo,tienes,tiene,tenemos,tenéis,tienen|tuve,tuviste,tuvo,tuvimos,tuvisteis,tuvieron|tenga,tengas,tenga,tengamos,tengáis,tengan|tendr|tenido
hacer|faire|hago,haces,hace,hacemos,hacéis,hacen|hice,hiciste,hizo,hicimos,hicisteis,hicieron|haga,hagas,haga,hagamos,hagáis,hagan|har|hecho
ir|aller|voy,vas,va,vamos,vais,van|fui,fuiste,fue,fuimos,fuisteis,fueron|vaya,vayas,vaya,vayamos,vayáis,vayan|ir|ido
poder|pouvoir|puedo,puedes,puede,podemos,podéis,pueden|pude,pudiste,pudo,pudimos,pudisteis,pudieron|pueda,puedas,pueda,podamos,podáis,puedan|podr|podido
querer|vouloir, aimer|quiero,quieres,quiere,queremos,queréis,quieren|quise,quisiste,quiso,quisimos,quisisteis,quisieron|quiera,quieras,quiera,queramos,queráis,quieran|querr|querido
decir|dire|digo,dices,dice,decimos,decís,dicen|dije,dijiste,dijo,dijimos,dijisteis,dijeron|diga,digas,diga,digamos,digáis,digan|dir|dicho
venir|venir|vengo,vienes,viene,venimos,venís,vienen|vine,viniste,vino,vinimos,vinisteis,vinieron|venga,vengas,venga,vengamos,vengáis,vengan|vendr|venido
poner|mettre|pongo,pones,pone,ponemos,ponéis,ponen|puse,pusiste,puso,pusimos,pusisteis,pusieron|ponga,pongas,ponga,pongamos,pongáis,pongan|pondr|puesto
salir|sortir|salgo,sales,sale,salimos,salís,salen|salí,saliste,salió,salimos,salisteis,salieron|salga,salgas,salga,salgamos,salgáis,salgan|saldr|salido
saber|savoir|sé,sabes,sabe,sabemos,sabéis,saben|supe,supiste,supo,supimos,supisteis,supieron|sepa,sepas,sepa,sepamos,sepáis,sepan|sabr|sabido
ver|voir|veo,ves,ve,vemos,veis,ven|vi,viste,vio,vimos,visteis,vieron|vea,veas,vea,veamos,veáis,vean|ver|visto
dar|donner|doy,das,da,damos,dais,dan|di,diste,dio,dimos,disteis,dieron|dé,des,dé,demos,deis,den|dar|dado
traer|apporter|traigo,traes,trae,traemos,traéis,traen|traje,trajiste,trajo,trajimos,trajisteis,trajeron|traiga,traigas,traiga,traigamos,traigáis,traigan|traer|traído
oír|entendre|oigo,oyes,oye,oímos,oís,oyen|oí,oíste,oyó,oímos,oísteis,oyeron|oiga,oigas,oiga,oigamos,oigáis,oigan|oir|oído
conocer|connaître|conozco,conoces,conoce,conocemos,conocéis,conocen|conocí,conociste,conoció,conocimos,conocisteis,conocieron|conozca,conozcas,conozca,conozcamos,conozcáis,conozcan|conocer|conocido
pedir|demander|pido,pides,pide,pedimos,pedís,piden|pedí,pediste,pidió,pedimos,pedisteis,pidieron|pida,pidas,pida,pidamos,pidáis,pidan|pedir|pedido
dormir|dormir|duermo,duermes,duerme,dormimos,dormís,duermen|dormí,dormiste,durmió,dormimos,dormisteis,durmieron|duerma,duermas,duerma,durmamos,durmáis,duerman|dormir|dormido
sentir|sentir|siento,sientes,siente,sentimos,sentís,sienten|sentí,sentiste,sintió,sentimos,sentisteis,sintieron|sienta,sientas,sienta,sintamos,sintáis,sientan|sentir|sentido
volver|revenir|vuelvo,vuelves,vuelve,volvemos,volvéis,vuelven|volví,volviste,volvió,volvimos,volvisteis,volvieron|vuelva,vuelvas,vuelva,volvamos,volváis,vuelvan|volver|vuelto
empezar|commencer|empiezo,empiezas,empieza,empezamos,empezáis,empiezan|empecé,empezaste,empezó,empezamos,empezasteis,empezaron|empiece,empieces,empiece,empecemos,empecéis,empiecen|empezar|empezado
pensar|penser|pienso,piensas,piensa,pensamos,pensáis,piensan|pensé,pensaste,pensó,pensamos,pensasteis,pensaron|piense,pienses,piense,pensemos,penséis,piensen|pensar|pensado
encontrar|trouver|encuentro,encuentras,encuentra,encontramos,encontráis,encuentran|encontré,encontraste,encontró,encontramos,encontrasteis,encontraron|encuentre,encuentres,encuentre,encontremos,encontréis,encuentren|encontrar|encontrado
jugar|jouer|juego,juegas,juega,jugamos,jugáis,juegan|jugué,jugaste,jugó,jugamos,jugasteis,jugaron|juegue,juegues,juegue,juguemos,juguéis,jueguen|jugar|jugado
seguir|suivre, continuer|sigo,sigues,sigue,seguimos,seguís,siguen|seguí,seguiste,siguió,seguimos,seguisteis,siguieron|siga,sigas,siga,sigamos,sigáis,sigan|seguir|seguido
leer|lire|leo,lees,lee,leemos,leéis,leen|leí,leíste,leyó,leímos,leísteis,leyeron|lea,leas,lea,leamos,leáis,lean|leer|leído
caer|tomber|caigo,caes,cae,caemos,caéis,caen|caí,caíste,cayó,caímos,caísteis,cayeron|caiga,caigas,caiga,caigamos,caigáis,caigan|caer|caído
construir|construire|construyo,construyes,construye,construimos,construís,construyen|construí,construiste,construyó,construimos,construisteis,construyeron|construya,construyas,construya,construyamos,construyáis,construyan|construir|construido
conducir|conduire|conduzco,conduces,conduce,conducimos,conducís,conducen|conduje,condujiste,condujo,condujimos,condujisteis,condujeron|conduzca,conduzcas,conduzca,conduzcamos,conduzcáis,conduzcan|conducir|conducido
perder|perdre|pierdo,pierdes,pierde,perdemos,perdéis,pierden|perdí,perdiste,perdió,perdimos,perdisteis,perdieron|pierda,pierdas,pierda,perdamos,perdáis,pierdan|perder|perdido
contar|compter, raconter|cuento,cuentas,cuenta,contamos,contáis,cuentan|conté,contaste,contó,contamos,contasteis,contaron|cuente,cuentes,cuente,contemos,contéis,cuenten|contar|contado
buscar|chercher|busco,buscas,busca,buscamos,buscáis,buscan|busqué,buscaste,buscó,buscamos,buscasteis,buscaron|busque,busques,busque,busquemos,busquéis,busquen|buscar|buscado
llegar|arriver|llego,llegas,llega,llegamos,llegáis,llegan|llegué,llegaste,llegó,llegamos,llegasteis,llegaron|llegue,llegues,llegue,lleguemos,lleguéis,lleguen|llegar|llegado
escribir|écrire|escribo,escribes,escribe,escribimos,escribís,escriben|escribí,escribiste,escribió,escribimos,escribisteis,escribieron|escriba,escribas,escriba,escribamos,escribáis,escriban|escribir|escrito
abrir|ouvrir|abro,abres,abre,abrimos,abrís,abren|abrí,abriste,abrió,abrimos,abristeis,abrieron|abra,abras,abra,abramos,abráis,abran|abrir|abierto
elegir|choisir|elijo,eliges,elige,elegimos,elegís,eligen|elegí,elegiste,eligió,elegimos,elegisteis,eligieron|elija,elijas,elija,elijamos,elijáis,elijan|elegir|elegido
`;

/** infinitive|French|present|past with ich|participle with its auxiliary|konjunktiv II with ich, when it is in use */
const DE = `
sein|être|bin,bist,ist,sind,seid,sind|war|ist gewesen|wäre
haben|avoir|habe,hast,hat,haben,habt,haben|hatte|hat gehabt|hätte
werden|devenir|werde,wirst,wird,werden,werdet,werden|wurde|ist geworden|würde
können|pouvoir|kann,kannst,kann,können,könnt,können|konnte|hat gekonnt|könnte
müssen|devoir|muss,musst,muss,müssen,müsst,müssen|musste|hat gemusst|müsste
wollen|vouloir|will,willst,will,wollen,wollt,wollen|wollte|hat gewollt|
dürfen|avoir le droit de|darf,darfst,darf,dürfen,dürft,dürfen|durfte|hat gedurft|dürfte
mögen|aimer bien|mag,magst,mag,mögen,mögt,mögen|mochte|hat gemocht|möchte
machen|faire|mache,machst,macht,machen,macht,machen|machte|hat gemacht|
arbeiten|travailler|arbeite,arbeitest,arbeitet,arbeiten,arbeitet,arbeiten|arbeitete|hat gearbeitet|
gehen|aller (à pied)|gehe,gehst,geht,gehen,geht,gehen|ging|ist gegangen|ginge
fahren|aller (en véhicule), conduire|fahre,fährst,fährt,fahren,fahrt,fahren|fuhr|ist gefahren|
kommen|venir|komme,kommst,kommt,kommen,kommt,kommen|kam|ist gekommen|käme
sehen|voir|sehe,siehst,sieht,sehen,seht,sehen|sah|hat gesehen|
geben|donner|gebe,gibst,gibt,geben,gebt,geben|gab|hat gegeben|gäbe
nehmen|prendre|nehme,nimmst,nimmt,nehmen,nehmt,nehmen|nahm|hat genommen|
sprechen|parler|spreche,sprichst,spricht,sprechen,sprecht,sprechen|sprach|hat gesprochen|
essen|manger|esse,isst,isst,essen,esst,essen|aß|hat gegessen|
trinken|boire|trinke,trinkst,trinkt,trinken,trinkt,trinken|trank|hat getrunken|
lesen|lire|lese,liest,liest,lesen,lest,lesen|las|hat gelesen|
schreiben|écrire|schreibe,schreibst,schreibt,schreiben,schreibt,schreiben|schrieb|hat geschrieben|
schlafen|dormir|schlafe,schläfst,schläft,schlafen,schlaft,schlafen|schlief|hat geschlafen|
finden|trouver|finde,findest,findet,finden,findet,finden|fand|hat gefunden|
bleiben|rester|bleibe,bleibst,bleibt,bleiben,bleibt,bleiben|blieb|ist geblieben|
stehen|être debout|stehe,stehst,steht,stehen,steht,stehen|stand|hat gestanden|
liegen|être couché, être posé|liege,liegst,liegt,liegen,liegt,liegen|lag|hat gelegen|
sitzen|être assis|sitze,sitzt,sitzt,sitzen,sitzt,sitzen|saß|hat gesessen|
wissen|savoir|weiß,weißt,weiß,wissen,wisst,wissen|wusste|hat gewusst|wüsste
denken|penser|denke,denkst,denkt,denken,denkt,denken|dachte|hat gedacht|
bringen|apporter|bringe,bringst,bringt,bringen,bringt,bringen|brachte|hat gebracht|
kennen|connaître|kenne,kennst,kennt,kennen,kennt,kennen|kannte|hat gekannt|
helfen|aider|helfe,hilfst,hilft,helfen,helft,helfen|half|hat geholfen|
treffen|rencontrer|treffe,triffst,trifft,treffen,trefft,treffen|traf|hat getroffen|
laufen|courir, marcher|laufe,läufst,läuft,laufen,lauft,laufen|lief|ist gelaufen|
tragen|porter|trage,trägst,trägt,tragen,tragt,tragen|trug|hat getragen|
verlieren|perdre|verliere,verlierst,verliert,verlieren,verliert,verlieren|verlor|hat verloren|
vergessen|oublier|vergesse,vergisst,vergisst,vergessen,vergesst,vergessen|vergaß|hat vergessen|
beginnen|commencer|beginne,beginnst,beginnt,beginnen,beginnt,beginnen|begann|hat begonnen|
verstehen|comprendre|verstehe,verstehst,versteht,verstehen,versteht,verstehen|verstand|hat verstanden|
lassen|laisser, faire faire|lasse,lässt,lässt,lassen,lasst,lassen|ließ|hat gelassen|
fliegen|voler, prendre l'avion|fliege,fliegst,fliegt,fliegen,fliegt,fliegen|flog|ist geflogen|
rufen|appeler, crier|rufe,rufst,ruft,rufen,ruft,rufen|rief|hat gerufen|
schwimmen|nager|schwimme,schwimmst,schwimmt,schwimmen,schwimmt,schwimmen|schwamm|ist geschwommen|
anrufen|téléphoner à|rufe an,rufst an,ruft an,rufen an,ruft an,rufen an|rief an|hat angerufen|
aufstehen|se lever|stehe auf,stehst auf,steht auf,stehen auf,steht auf,stehen auf|stand auf|ist aufgestanden|
ankommen|arriver|komme an,kommst an,kommt an,kommen an,kommt an,kommen an|kam an|ist angekommen|
anfangen|commencer|fange an,fängst an,fängt an,fangen an,fangt an,fangen an|fing an|hat angefangen|
`;

const rows = (s: string) =>
  s
    .trim()
    .split("\n")
    .map((l) => l.split("|"));
const tense = (id: string, name: string, level: LearnLevel, persons: string[], forms: string[]): LangTense => ({ id, name, level, forms: forms.map((form, i) => ({ person: persons[i]!, form })) });

const ES_P = ["yo", "tú", "él, ella", "nosotros", "vosotros", "ellos, ellas"];
const ES_IMPERFECT: Record<string, string[]> = {
  ser: ["era", "eras", "era", "éramos", "erais", "eran"],
  ir: ["iba", "ibas", "iba", "íbamos", "ibais", "iban"],
  ver: ["veía", "veías", "veía", "veíamos", "veíais", "veían"],
};
const esVerb = ([infinitive, french, present, past, subjunctive, stem, participle]: string[]): LangVerb => {
  const root = infinitive!.slice(0, -2);
  const ends = (base: string, l: string) => l.split(",").map((e) => base + e);
  return {
    infinitive: infinitive!,
    french: french!,
    tenses: [
      tense("presente", "Présent", "A1", ES_P, present!.split(",")),
      tense("indefinido", "Passé simple (indefinido)", "A2", ES_P, past!.split(",")),
      tense("imperfecto", "Imparfait", "A2", ES_P, ES_IMPERFECT[infinitive!] ?? ends(root, infinitive!.endsWith("ar") ? "aba,abas,aba,ábamos,abais,aban" : "ía,ías,ía,íamos,íais,ían")),
      tense("perfecto", "Passé composé (perfecto)", "B1", ES_P, ["he", "has", "ha", "hemos", "habéis", "han"].map((h) => `${h} ${participle}`)),
      tense("futuro", "Futur", "B1", ES_P, ends(stem!, "é,ás,á,emos,éis,án")),
      tense("condicional", "Conditionnel", "B1", ES_P, ends(stem!, "ía,ías,ía,íamos,íais,ían")),
      tense("subjuntivo", "Subjonctif présent", "B1", ES_P, subjunctive!.split(",")),
    ],
  };
};

const DE_P = ["ich", "du", "er, sie, es", "wir", "ihr", "sie, Sie"];
const DE_PAST_P = ["ich", "er, sie, es", "wir", "sie, Sie"];
const AUX: Record<string, string[]> = { hat: ["habe", "hast", "hat", "haben", "habt", "haben"], ist: ["bin", "bist", "ist", "sind", "seid", "sind"] };
/** "rief an": the ending goes before the particle. "machte" takes n, "ging" takes en. */
const dePlural = (ich: string) => {
  const [verb, ...rest] = ich.split(" ");
  return [`${verb}${verb!.endsWith("e") ? "n" : "en"}`, ...rest].join(" ");
};
const deVerb = ([infinitive, french, present, past, perfect, unreal]: string[]): LangVerb => {
  const [aux, participle] = perfect!.split(" ") as [string, string];
  return {
    infinitive: infinitive!,
    french: french!,
    tenses: [
      tense("praesens", "Présent", "A1", DE_P, present!.split(",")),
      tense("perfekt", "Parfait", "A2", DE_P, AUX[aux]!.map((a) => `${a} ${participle}`)),
      tense("praeteritum", "Prétérit", "B1", DE_PAST_P, [past!, past!, dePlural(past!), dePlural(past!)]),
      ...(unreal ? [tense("konjunktiv", "Subjonctif II", "B1", DE_PAST_P, [unreal, unreal, `${unreal}n`, `${unreal}n`])] : []),
    ],
  };
};

const enVerb = ([infinitive, past, participle, french]: string[]): LangVerb => ({
  infinitive: infinitive!,
  french: french!,
  tenses: [tense("past", "Prétérit", "A2", [""], [past!]), tense("participle", "Participe passé", "A2", [""], [participle!])],
});

export const VERBS: Record<string, LangVerb[]> = { en: rows(EN).map(enVerb), es: rows(ES).map(esVerb), de: rows(DE).map(deVerb) };
