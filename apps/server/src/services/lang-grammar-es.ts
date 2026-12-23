/** Spanish grammar, explained in French. Same format as lang-grammar-en.ts. */
export const ES_GRAMMAR = String.raw`
# ser-estar|A1|Ser ou estar|Les deux verbes « être »
> *Ser* dit ce que l'on est : identité, origine, métier, caractère, matière, heure et date. *Soy francés, es de madera, son las tres.*
> *Estar* dit où l'on est et dans quel état : *estoy en casa, está cansada*. Il sert aussi pour l'action en cours : *estoy comiendo*.
+ | ser | estar
+ yo | soy | estoy
+ tú | eres | estás
+ él, ella, usted | es | está
+ nosotros | somos | estamos
+ vosotros | sois | estáis
+ ellos, ustedes | son | están
> Certains adjectifs changent de sens : *es aburrido* (il est ennuyeux), *está aburrido* (il s'ennuie) ; *es listo* (malin), *está listo* (prêt).
> Un événement a lieu avec *ser* : *la fiesta es en mi casa*.
* Mi hermana es enfermera.|Ma sœur est infirmière.
* La sopa está fría.|La soupe est froide.
* Madrid está en el centro de España.|Madrid est au centre de l'Espagne.
? Mis padres ___ de Sevilla.|son; están; somos|L'origine : ser.
? El banco ___ al lado del cine.|está; es; hay|Le lieu où se trouve une chose : estar.
? Hoy Ana ___ muy cansada.|está; es; tiene|Un état du moment : estar.
? La reunión ___ en la sala dos.|es; está; hay|Un événement a lieu : ser.
_ ¿Qué hora ___? (ser)|es|L'heure se dit avec ser.
_ Nosotros ___ en la estación. (estar)|estamos|Le lieu : estar, avec nosotros.
_ Tú ___ muy simpático. (ser)|eres|Le caractère : ser, avec tú.
~ La puerta está cerrada.||La porte est fermée.

# presente|A1|Le présent régulier|Conjuguer -ar, -er, -ir
> On retire la terminaison de l'infinitif et on ajoute celles-ci. Le pronom sujet ne se dit que pour insister : *hablo* suffit.
+ | hablar | comer | vivir
+ yo | hablo | como | vivo
+ tú | hablas | comes | vives
+ él, ella, usted | habla | come | vive
+ nosotros | hablamos | comemos | vivimos
+ vosotros | habláis | coméis | vivís
+ ellos, ustedes | hablan | comen | viven
> Beaucoup de verbes changent de voyelle, sauf avec *nosotros* et *vosotros* : *querer, quiero, queremos* ; *poder, puedo, podemos* ; *pedir, pido, pedimos*.
> *Usted* (vous de politesse) se conjugue comme *él*.
* Vivo en Lyon desde hace dos años.|J'habite à Lyon depuis deux ans.
* ¿Quieres un café?|Tu veux un café ?
* No comemos carne.|Nous ne mangeons pas de viande.
? Mi hermano ___ en un banco.|trabaja; trabajo; trabajan|Mi hermano = él : -a.
? ¿___ usted español?|Habla; Hablas; Hablan|Usted se conjugue comme él.
_ Yo ___ el periódico cada mañana. (leer)|leo|Leer, verbe en -er : -o avec yo.
_ Nosotros ___ en un piso pequeño. (vivir)|vivimos; !vivemos|Verbe en -ir : -imos.
_ ¿Tú ___ venir mañana? (poder)|puedes; !podes|O devient ue : puedes.
_ Los niños ___ mucha agua. (beber)|beben|Ellos, verbe en -er : -en.
? Nosotros ___ salir ahora.|queremos; quieremos; quieren|Avec nosotros, la voyelle ne change pas.
~ Mi abuela cocina muy bien.||Ma grand-mère cuisine très bien.

# articulos|A1|Genre, pluriel et articles|El, la, los, las, un, una
> En général, un nom en *-o* est masculin, un nom en *-a* féminin. Les noms en *-ción* et *-dad* sont féminins : *la estación, la ciudad*.
> Exceptions fréquentes : *el problema, el día, el mapa, el idioma, la mano, la foto*.
> Pluriel : *-s* après une voyelle, *-es* après une consonne. Le *z* devient *c* : *la luz, las luces*.
> *A + el* donne *al*, *de + el* donne *del*.
> *El agua* est féminin malgré son article (devant un *a* tonique) : *el agua fría, las aguas*.
> Il n'y a pas d'article partitif : *quiero pan*, je veux du pain.
* El problema es sencillo.|Le problème est simple.
* Las ciudades grandes son caras.|Les grandes villes sont chères.
* Voy al mercado.|Je vais au marché.
? ___ problema es muy serio.|El; La; Los|Problema est masculin.
? Tengo ___ manos frías.|las; los; el|La mano est féminin.
? Venimos ___ cine.|del; de el; al|De + el = del.
? ___ estación está cerca.|La; El; Un|Les noms en -ción sont féminins.
_ Hay tres ___ en la mesa. (lápiz)|lápices; !lápizes|Z devient c devant -es.
_ Los ___ son muy amables. (profesor)|profesores|Consonne : on ajoute -es.
_ Mañana vamos ___ médico.|al; !a el|A + el = al.
? El agua está ___.|fría; frío; fríos|Agua est féminin, l'adjectif aussi.
~ La foto está en la pared.||La photo est au mur.

# gustar|A1|Gustar|Dire ce que l'on aime
> On ne dit pas « j'aime le café » mais « le café me plaît » : c'est la chose aimée qui commande le verbe.
> *Gusta* avec un nom singulier ou un infinitif, *gustan* avec un pluriel. *Me gusta leer. Me gustan los gatos.*
+ à moi | me gusta
+ à toi | te gusta
+ à lui, à elle, à vous | le gusta
+ à nous | nos gusta
+ à vous (vosotros) | os gusta
+ à eux, à elles | les gusta
> Pour insister ou préciser : *a mí me gusta, a Juan le gusta*.
> Réponses : *a mí también* (moi aussi), *a mí tampoco* (moi non plus).
> *Encantar, interesar, doler, parecer* suivent le même modèle : *me duele la cabeza*.
* Me gusta mucho esta canción.|J'aime beaucoup cette chanson.
* A mis padres les encanta viajar.|Mes parents adorent voyager.
* ¿Te duelen los pies?|Tu as mal aux pieds ?
? Me ___ los libros de historia.|gustan; gusta; gusto|Los libros est un pluriel : gustan.
? A María ___ gusta bailar.|le; la; se|À elle : le.
? A nosotros nos ___ el cine.|gusta; gustamos; gustan|El cine commande : singulier.
_ A mis amigos ___ gusta esquiar.|les; !le|À eux : les.
_ ¿A ti ___ gusta el pescado?|te|À toi : te.
_ Me ___ la cabeza. (doler)|duele; !duelen; !dole|La cabeza, singulier ; o devient ue.
? No me gusta el té. — A mí ___.|tampoco; también; no|Moi non plus : tampoco.
~ A mi hermano le gusta el fútbol.|Le gusta el fútbol a mi hermano.|Mon frère aime le football.

# hay|A1|Hay ou está|Dire qu'une chose existe ou où elle se trouve
> *Hay* (il y a) est invariable et présente une chose inconnue : *hay un parque, hay muchas tiendas*.
> *Está, están* situent une chose que l'on connaît : *el parque está allí*.
> Repère simple : après *hay*, on trouve *un, una, dos, muchos* ou un nom sans article. Jamais *el* ni *la*.
* ¿Hay un supermercado por aquí?|Y a-t-il un supermarché par ici ?
* Los servicios están al fondo.|Les toilettes sont au fond.
? ___ dos farmacias en esta calle.|Hay; Están; Son|Il y a : hay.
? La farmacia ___ en la plaza.|está; hay; es|Une chose précise que l'on situe : está.
? ¿Dónde ___ mis llaves?|están; hay; son|Mis llaves est connu, au pluriel.
? ___ mucha gente en la playa.|Hay; Está; Es|Il y a beaucoup de monde : hay.
_ No ___ leche en la nevera.|hay|Il n'y a pas de lait : hay.
_ Tu móvil ___ encima de la cama.|está|On le situe : estar.
~ Hay un perro en el jardín.|En el jardín hay un perro.|Il y a un chien dans le jardin.
~ El hotel está cerca de la playa.||L'hôtel est près de la plage.

# indefinido|A2|Le passé simple (indefinido)|Raconter un fait passé et terminé
> C'est le passé du récit, avec *ayer, el año pasado, en 2010, hace dos días*. En français, on emploierait le passé composé.
+ | hablar | comer, vivir
+ yo | hablé | comí
+ tú | hablaste | comiste
+ él, ella, usted | habló | comió
+ nosotros | hablamos | comimos
+ vosotros | hablasteis | comisteis
+ ellos, ustedes | hablaron | comieron
> L'accent change tout : *hablo* (je parle), *habló* (il a parlé).
> Radicaux irréguliers, sans accent : *tener, tuve* ; *estar, estuve* ; *hacer, hice, hizo* ; *poder, pude* ; *venir, vine* ; *decir, dije, dijeron*.
> *Ser* et *ir* ont la même forme : *fui, fuiste, fue, fuimos, fuisteis, fueron*.
* Ayer comimos en casa de Lucía.|Hier, nous avons mangé chez Lucía.
* El año pasado fui a Perú.|L'an dernier, je suis allé au Pérou.
? Anoche ___ una película muy buena.|vi; veo; veía|Un fait daté et terminé.
? Ellos ___ tarde a la cena.|llegaron; llegaran; llegan|Ellos, verbe en -ar : -aron.
_ El sábado yo ___ con mis primos. (cenar)|cené; !cene|Yo, verbe en -ar : -é, avec accent.
_ Marta ___ una casa en 2018. (comprar)|compró; !compro|Ella : -ó. Compro voudrait dire « j'achète ».
_ ¿Qué ___ tú ayer? (hacer)|hiciste|Hacer : hice, hiciste, hizo.
_ Mis abuelos ___ a la boda. (ir)|fueron|Ir : fui, fuiste, fue, fuimos, fuisteis, fueron.
? No ___ venir porque estuve enfermo.|pude; puedo; podí|Poder est irrégulier : pude.
~ La semana pasada tuvimos un examen.|Tuvimos un examen la semana pasada.|La semaine dernière, nous avons eu un examen.

# imperfecto|A2|Imparfait ou indefinido|Le décor et l'événement
> L'imparfait décrit, répète, plante le décor : *era pequeño, vivía en un pueblo, todos los días jugaba*.
> L'indefinido fait avancer l'histoire : *un día me caí*.
+ | hablar | comer, vivir
+ yo, él | hablaba | comía
+ tú | hablabas | comías
+ nosotros | hablábamos | comíamos
+ vosotros | hablabais | comíais
+ ellos | hablaban | comían
> Trois irréguliers seulement : *ser, era* ; *ir, iba* ; *ver, veía*.
* Cuando era niño, vivía en el campo.|Quand j'étais enfant, j'habitais à la campagne.
* Dormía cuando sonó el teléfono.|Je dormais quand le téléphone a sonné.
? De pequeña, Eva ___ al parque todos los domingos.|iba; fue; va|Une habitude passée : imparfait.
? Mientras cocinaba, ___ la luz.|se fue; se iba; se va|L'événement qui interrompt : indefinido.
? Antes ___ una panadería aquí.|había; hubo que; hay|Une situation passée qui durait : había.
_ Mi abuelo ___ alto y delgado. (ser)|era; !fue|Une description : imparfait.
_ Todos los veranos nosotros ___ a la playa. (ir)|íbamos; !fuimos|Une habitude : imparfait de ir.
_ Ellos ___ la tele cuando llegué. (ver)|veían; estaban viendo; !vieron|Le décor : imparfait.
? Ayer ___ tres cafés.|tomé; tomaba; tomo|Un nombre précis, un fait fini : indefinido.
~ Llovía mucho cuando salimos de casa.|Cuando salimos de casa llovía mucho.|Il pleuvait beaucoup quand nous sommes sortis de la maison.

# perifrasis|A2|Ir a, tener que, estar + gerundio|Futur proche, obligation, action en cours
> *Ir a* + infinitif : ce que l'on va faire. *Voy a estudiar.* Le *a* est obligatoire.
> *Tener que* + infinitif : devoir. *Tengo que irme.* Impersonnel : *hay que*, il faut.
> *Estar* + gérondif : être en train de. *-ar* donne *-ando*, *-er* et *-ir* donnent *-iendo*. *Leer, leyendo* ; *dormir, durmiendo* ; *decir, diciendo*.
> *Acabar de* + infinitif : venir de. *Acabo de llegar.*
> *Llevar* + durée + gérondif : depuis. *Llevo dos años estudiando español.*
* Vamos a cenar fuera.|Nous allons dîner dehors.
* Hay que reservar mesa.|Il faut réserver une table.
? Mañana voy ___ llamar a Pedro.|a; de; que|Ir a + infinitif.
? ___ que tener paciencia.|Hay; Es; Tiene|Il faut : hay que.
? Acabo ___ hablar con ella.|de; a; que|Acabar de + infinitif.
_ Estoy ___ un correo. (escribir)|escribiendo|-ir donne -iendo.
_ El bebé está ___. (dormir)|durmiendo; !dormiendo|O devient u : durmiendo.
_ Yo ___ que trabajar el sábado. (tener)|tengo|Tener que, avec yo.
? Llevo tres meses ___ aquí.|viviendo; vivir; vivido|Llevar + durée + gérondif.
~ ¿Qué vas a hacer este verano?|¿Este verano qué vas a hacer?|Que vas-tu faire cet été ?

# pronombres|A2|Lo, la, le, se|Remplacer un complément
+ | direct | indirect
+ à moi, à toi | me, te | me, te
+ à lui, à elle, à vous | lo, la | le
+ à nous, à vous | nos, os | nos, os
+ à eux, à elles | los, las | les
> Le pronom se place devant le verbe conjugué : *lo compro*. Il se colle à la fin de l'infinitif, du gérondif et de l'impératif : *comprarlo, comprándolo, cómpralo*.
> Avec deux pronoms, l'indirect vient d'abord : *me lo da*.
> *Le* ou *les* devant *lo, la, los, las* devient *se* : *se lo doy*, je le lui donne.
> Devant une personne, le complément direct prend *a* : *veo a Marta*.
* ¿Las llaves? Las tengo yo.|Les clés ? C'est moi qui les ai.
* Se lo voy a explicar.|Je vais le lui expliquer.
? ¿El libro? ___ leí el año pasado.|Lo; Le; La|Le livre, complément direct masculin : lo.
? ¿Le diste la carta a Juan? — Sí, ___ la di.|se; le; lo|Le + la devient se la.
? Conozco ___ tu hermana.|a; (rien); la|Une personne : a devant le complément direct.
? ¿Las fotos? Voy a ___.|verlas; las ver; verles|Collé à l'infinitif, féminin pluriel.
_ ¿Los zapatos? ___ compré ayer.|Los|Masculin pluriel, direct : los.
_ A mi madre ___ regalé flores.|le; !la|À elle : le.
? ¿Me prestas tu coche? — Sí, te ___ presto.|lo; le; la|El coche : te lo presto.
~ Te lo digo mañana.|Mañana te lo digo.|Je te le dis demain.

# por-para|A2|Por ou para|Cause ou but
> *Para* regarde devant : but, destinataire, destination, délai, opinion. *Es para ti, para aprender, para el lunes, para mí*.
> *Por* regarde derrière ou autour : cause, moyen, échange, durée, passage, moment de la journée. *Por la lluvia, por teléfono, diez euros por el libro, por el parque, por la mañana*.
> Expressions : *por favor, por fin, por eso, por ejemplo, por supuesto*.
* Estudio para ser médica.|J'étudie pour être médecin.
* Gracias por tu ayuda.|Merci pour ton aide.
? Este regalo es ___ mi madre.|para; por; de|Le destinataire : para.
? Gracias ___ venir.|por; para; de|La raison du merci : por.
? Paseamos ___ el centro.|por; para; a|Le passage, le lieu traversé : por.
? El informe es ___ el viernes.|para; por; en|Un délai : para.
_ Te llamo ___ la tarde.|por|Moment de la journée : por la tarde.
_ Ahorro dinero ___ viajar.|para|Un but : para + infinitif.
? Pagué veinte euros ___ la entrada.|por; para; a|Un échange : por.
? No salimos ___ culpa de la lluvia.|por; para; de|La cause : por culpa de.
~ Hago ejercicio para dormir mejor.|Para dormir mejor hago ejercicio.|Je fais de l'exercice pour mieux dormir.

# perfecto|B1|Pretérito perfecto|He hablado : un passé encore proche
> *Haber* au présent + participe : *he, has, ha, hemos, habéis, han* + *hablado, comido, vivido*. Rien ne se glisse entre les deux, et le participe ne s'accorde jamais.
> En Espagne, il s'emploie quand la période n'est pas finie : *hoy, esta semana, este año*, ou avec *ya, todavía no, nunca, alguna vez*. Avec *ayer* ou *la semana pasada*, il faut l'indefinido.
> En Amérique latine, l'indefinido sert souvent dans les deux cas.
> Participes irréguliers : *hecho, dicho, visto, puesto, escrito, abierto, roto, vuelto, muerto*.
* Hoy he desayunado tarde.|Aujourd'hui, j'ai pris mon petit déjeuner tard.
* ¿Has estado alguna vez en Cuba?|As-tu déjà été à Cuba ?
? Esta mañana ___ a Laura (Espagne).|he visto; vería; veía|Ce matin, encore proche : perfecto.
? Ayer ___ el trabajo.|terminé; he terminado; termino|Ayer : indefinido.
? Todavía no ___ comido.|hemos; somos; tenemos|L'auxiliaire est toujours haber.
_ ¿Quién ha ___ la ventana? (abrir)|abierto; !abrido|Participe irrégulier : abierto.
_ Ellos han ___ sus deberes. (hacer)|hecho; !hacido; !hechos|Hecho, et sans accord après haber.
_ Nunca ___ probado el sushi. (yo)|he|Yo he.
? Ana ha ___ muy pronto.|llegado; llegada; llegando|Le participe ne s'accorde pas avec haber.
~ Todavía no he leído ese libro.|No he leído todavía ese libro.; Todavía ese libro no he leído.|Je n'ai pas encore lu ce livre.

# subjuntivo|B1|Le subjonctif présent|Souhaits, doutes, conseils
> On part du *yo* du présent, on échange les voyelles : *-ar* prend des *e*, *-er* et *-ir* prennent des *a*. *Hablo, hable* ; *tengo, tenga* ; *digo, diga*.
+ | hablar | comer | tener
+ yo, él | hable | coma | tenga
+ tú | hables | comas | tengas
+ nosotros | hablemos | comamos | tengamos
+ vosotros | habléis | comáis | tengáis
+ ellos | hablen | coman | tengan
> Irréguliers : *ser, sea* ; *ir, vaya* ; *haber, haya* ; *saber, sepa* ; *estar, esté* ; *dar, dé*.
> Il suit *quiero que, espero que, es importante que, dudo que, no creo que, ojalá*.
> Avec *cuando*, l'avenir se dit au subjonctif, pas au futur : *cuando llegues, llámame*.
> Même sujet dans les deux parties : infinitif. *Quiero salir.*
* Espero que estés bien.|J'espère que tu vas bien.
* No creo que venga.|Je ne crois pas qu'il vienne.
? Quiero que me ___ la verdad.|digas; dices; decir|Querer que + subjonctif.
? Creo que ___ razón.|tienes; tengas; tener|Creer que, à l'affirmatif : indicatif.
? Cuando ___ a casa, te escribo.|llegue; llego; llegaré|Un moment à venir après cuando : subjonctif.
_ Es importante que nosotros ___ juntos. (trabajar)|trabajemos; !trabajamos|-ar prend des e.
_ Ojalá ___ sol mañana. (hacer)|haga; !hace|Ojalá + subjonctif : haga.
_ No creo que Pablo ___ en casa. (estar)|esté; !está; !este|No creo que + subjonctif : esté.
? Espero ___ pronto.|volver; que vuelvo; volviendo|Même sujet : infinitif.
~ Te recomiendo que pruebes la paella.||Je te recommande de goûter la paella.

# futuro-condicional|B1|Futur et conditionnel|Prévoir, supposer, demander poliment
> On garde l'infinitif entier. Futur : *-é, -ás, -á, -emos, -éis, -án*. Conditionnel : *-ía, -ías, -ía, -íamos, -íais, -ían*.
> Mêmes radicaux irréguliers pour les deux : *tendr-, vendr-, pondr-, saldr-, podr-, sabr-, querr-, habr-, har-, dir-*.
> Le futur sert aussi à supposer au présent : *serán las diez*, il doit être dix heures.
> Le conditionnel adoucit une demande ou un conseil : *¿podrías ayudarme?*, *deberías descansar*.
* Mañana lloverá en el norte.|Demain, il pleuvra dans le nord.
* Me gustaría hablar con usted.|J'aimerais vous parler.
? El año que viene ___ un curso de alemán.|haré; hice; hacería|Un projet : futur de hacer.
? ¿___ cerrar la puerta, por favor?|Podría; Podrá que; Pudo|Une demande polie : conditionnel.
? No contesta. ___ ocupado.|Estará; Estaría que; Estuve|Une supposition au présent : futur.
_ Mañana yo ___ temprano. (salir)|saldré; !saliré|Radical saldr-.
_ Yo en tu lugar ___ la verdad. (decir)|diría; !deciría|À ta place, je dirais : dir- + -ía.
_ Nosotros ___ el piso el mes que viene. (vender)|venderemos|Infinitif + -emos.
? Dijo que ___ más tarde.|vendría; vendrá que; venga|Le futur vu du passé : conditionnel.
~ Me encantaría vivir cerca del mar.||J'adorerais vivre près de la mer.

# imperativo|B1|L'impératif|Donner un ordre, un conseil, une recette
> *Tú* : comme *él* au présent. *Habla, come, escribe.* Irréguliers : *di, haz, ve, pon, sal, sé, ten, ven*.
> *Usted* : le subjonctif. *Hable, coma, diga.*
> *Vosotros* : l'infinitif dont le *r* devient *d*. *Hablad, comed.*
> À la forme négative, toujours le subjonctif : *no hables, no coma, no vayáis*.
> Les pronoms se collent à l'ordre affirmatif, avec un accent si besoin (*dímelo*), et passent devant l'ordre négatif (*no me lo digas*).
* Pasa, pasa, siéntate.|Entre, entre, assieds-toi.
* No toques eso.|Ne touche pas à ça.
? ___ aquí, por favor (à un ami).|Ven; Viene; Venga|Tú, irrégulier : ven.
? No ___ tan rápido (à un ami).|hables; habla; hablas|Ordre négatif : subjonctif.
? Señora, ___ aquí, por favor.|firme; firma; firmas|Usted : subjonctif.
_ ___ la mesa, Luis. (poner, tú)|Pon; !Pone|Irrégulier : pon.
_ No ___ nada. (decir, tú)|digas; !di; !dices|Négatif : subjonctif de decir.
_ Chicos, ___ más verdura. (comer, vosotros)|comed; !comeis; !come|Comer donne comed.
? Es un secreto: no ___ a nadie.|se lo digas; dígaselo; díselo|Ordre négatif : les pronoms passent devant.
~ Llámame cuando salgas del trabajo.|Cuando salgas del trabajo llámame.|Appelle-moi quand tu sors du travail.

# si|B2|Les phrases avec si|Du probable à l'irréel
> Possible : *si* + présent, puis futur, présent ou impératif. *Si llueve, nos quedaremos en casa.*
> Peu probable ou imaginaire : *si* + imparfait du subjonctif, puis conditionnel. *Si tuviera dinero, viajaría.*
> Passé imaginaire : *si* + *hubiera* + participe, puis *habría* + participe. *Si lo hubiera sabido, habría venido.*
> L'imparfait du subjonctif part de *ellos* à l'indefinido, sans *-ron* : *tuvieron, tuviera* ; *fueron, fuera* ; *dijeron, dijera*. La terminaison *-se* existe aussi : *tuviese*.
> Jamais de futur, de conditionnel ni de présent du subjonctif juste après *si*.
* Si pudiera, me quedaría más tiempo.|Si je pouvais, je resterais plus longtemps.
* Si hubieras llamado, te habría esperado.|Si tu avais appelé, je t'aurais attendu.
? Si ___ tiempo mañana, iré contigo.|tengo; tenga; tendré|Possible : présent après si.
? Si ___ más joven, aprendería a surfear.|fuera; sería; era|Imaginaire : imparfait du subjonctif.
? Si hubieras estudiado, ___ aprobado.|habrías; hubiste; habías de|Passé imaginaire : conditionnel passé.
_ Si yo ___ rico, compraría un barco. (ser)|fuera; fuese; !sería|Imparfait du subjonctif de ser.
_ Si tuviéramos coche, ___ a verte. (ir)|iríamos|Conditionnel de ir, avec nosotros.
_ Si ellos ___ español, sería más fácil. (hablar)|hablaran; hablasen; !hablaron; !hablan|Sería dans l'autre partie : imparfait du subjonctif.
? Habla como si lo ___ todo.|supiera; sabe; sabría|Como si demande toujours l'imparfait du subjonctif.
~ Si me lo hubieras dicho, te habría ayudado.|Te habría ayudado si me lo hubieras dicho.|Si tu me l'avais dit, je t'aurais aidé.

# se-pasiva|B2|Se et la voix passive|Dire « on »
> « On » se traduit le plus souvent par *se* : *aquí se habla español*. Le verbe s'accorde avec ce qui suit : *se vende una casa, se venden pisos*.
> *La gente* et la troisième personne du pluriel rendent aussi « on » : *dicen que va a nevar*.
> Le passif avec *ser* reste écrit et formel : *el puente fue construido en 1920*. Le participe s'accorde.
> *Estar* + participe donne le résultat : *la tienda está cerrada*.
> Accident sans coupable : *se me ha caído el vaso*, j'ai fait tomber le verre (sans le vouloir).
* Se alquilan habitaciones.|Chambres à louer.
* La novela fue escrita en tres meses.|Le roman a été écrit en trois mois.
? En España se ___ tarde.|cena; cenan; cenar|Aucun nom pluriel ne suit : singulier.
? Se ___ camareros.|buscan; busca a; buscar|Camareros est au pluriel : buscan.
? Las cartas ___ enviadas ayer.|fueron; fue; estaban siendo|Passif avec ser, au pluriel.
_ La catedral fue ___ en el siglo XIII. (construir)|construida; !construido|Accord avec la catedral.
_ Se ___ olvidó la cartera en casa. (à moi)|me|Oubli involontaire : se me olvidó.
? La cena ya está ___.|preparada; preparado; preparando|Un résultat : estar + participe accordé.
_ ¿Cómo se ___ esto en español? (decir)|dice|Comment dit-on : cómo se dice.
~ Se han vendido todas las entradas.|Todas las entradas se han vendido.|On a vendu toutes les entrées.

# conectores|B2|Aunque, sin embargo, para que|Lier ses idées et choisir le mode
> *Aunque* + indicatif : un fait. *Aunque llueve, salgo* (il pleut). *Aunque* + subjonctif : une hypothèse. *Aunque llueva, saldré* (même s'il pleut).
> *Para que, antes de que, sin que, a menos que, con tal de que* : toujours le subjonctif.
> *Sin embargo, no obstante* : cependant. *Por lo tanto, así que* : donc. *Ya que, puesto que* : puisque.
> *Pero* ajoute une réserve, *sino* corrige une négation : *no es rojo, sino azul*. Devant un verbe conjugué, *sino que*.
> Faux ami : *entonces* veut dire « alors », pas « cependant ».
* Te lo explico para que lo entiendas.|Je te l'explique pour que tu le comprennes.
* No es difícil, sino largo.|Ce n'est pas difficile, mais long.
? No vive en Madrid, ___ en Toledo.|sino; pero; sin|On corrige une négation : sino.
? Es caro, ___ muy bueno.|pero; sino; sino que|Une réserve, sans négation à corriger : pero.
? Te presto el libro para que lo ___.|leas; lees; leer|Para que + subjonctif.
? Estaba enfermo; ___, fue a trabajar.|sin embargo; por lo tanto; ya que|Une opposition : sin embargo.
_ Salid antes de que ___ tarde. (ser)|sea; !es|Antes de que + subjonctif.
_ Aunque ___ mañana, iremos a la montaña. (llover, hypothèse)|llueva; !llueve|Même s'il pleuvait : subjonctif.
? No solo canta, ___ también baila.|sino que; sino; pero que|Devant un verbe conjugué : sino que.
~ No salimos ya que llueve mucho.|Ya que llueve mucho no salimos.|Nous ne sortons pas, puisqu'il pleut beaucoup.
`;
