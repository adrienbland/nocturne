/** German grammar, explained in French. Same format as lang-grammar-en.ts. */
export const DE_GRAMMAR = String.raw`
# praesens|A1|Le présent|Conjuguer un verbe au présent
> On retire *-en* de l'infinitif et on ajoute : *-e, -st, -t, -en, -t, -en*.
+ | lernen | sein | haben
+ ich | lerne | bin | habe
+ du | lernst | bist | hast
+ er, sie, es | lernt | ist | hat
+ wir | lernen | sind | haben
+ ihr | lernt | seid | habt
+ sie, Sie | lernen | sind | haben
> Radical en *-t* ou *-d* : on glisse un *e*. *Du arbeitest, er arbeitet.*
> Beaucoup de verbes forts changent de voyelle avec *du* et *er* : *fahren, du fährst* ; *sprechen, er spricht* ; *lesen, er liest*.
> *Sie*, avec une majuscule, est le « vous » de politesse. *Ihr* s'adresse à plusieurs personnes que l'on tutoie.
* Ich wohne in Köln.|J'habite à Cologne.
* Er liest jeden Abend.|Il lit chaque soir.
* Sprechen Sie Französisch?|Parlez-vous français ?
? Meine Schwester ___ in Berlin.|arbeitet; arbeite; arbeiten|Meine Schwester = sie : -et après un t.
? ___ ihr aus Frankreich?|Seid; Sind; Bist|Ihr seid.
? Du ___ sehr schnell.|fährst; fahrst; fährt|A devient ä avec du et er.
_ Ich ___ Hunger. (haben)|habe|Ich habe.
_ Wir ___ heute Deutsch. (lernen)|lernen|Wir : la même forme que l'infinitif.
_ Er ___ gut Englisch. (sprechen)|spricht; !sprecht|E devient i avec er.
_ Wie ___ du? (heißen)|heißt|Radical en ß : du heißt.
~ Meine Eltern wohnen in Hamburg.||Mes parents habitent à Hambourg.

# artikel|A1|Der, die, das|Le genre des noms, au nominatif
> Trois genres : *der* (masculin), *die* (féminin), *das* (neutre), et *die* pour tous les pluriels. Le genre s'apprend avec le nom.
> Quelques repères : *-ung, -heit, -keit, -schaft, -ion* sont féminins ; *-chen* est neutre ; les jours, les mois et les saisons sont masculins.
> Tous les noms prennent une majuscule.
+ | masculin | féminin | neutre | pluriel
+ le, la, les | der | die | das | die
+ un, une | ein | eine | ein | (rien)
+ aucun | kein | keine | kein | keine
+ mon, ma, mes | mein | meine | mein | meine
* Der Tisch ist alt.|La table est vieille.
* Das ist eine gute Frage.|C'est une bonne question.
* Meine Kinder sind müde.|Mes enfants sont fatigués.
? ___ Wohnung ist zu klein.|Die; Der; Das|Les noms en -ung sont féminins.
? ___ Mädchen spielt im Garten.|Das; Die; Der|Les noms en -chen sont neutres, même Mädchen.
? Das ist ___ Bruder.|mein; meine; meinen|Bruder est masculin, au nominatif : mein.
? Wo sind ___ Schlüssel?|die; der; das|Un pluriel : die.
_ ___ Sommer in Italien ist heiß. (le)|Der|Les saisons sont masculines.
_ Das ist ___ Katze. (une)|eine; !ein|Katze est féminin : eine.
_ ___ Buch liegt auf dem Tisch. (le)|Das|Buch est neutre : das.
~ Das Haus ist sehr schön.||La maison est très belle.

# akkusativ|A1|L'accusatif|Le complément direct
> Le complément direct se met à l'accusatif. Seul le masculin change : *der, den* ; *ein, einen* ; *kein, keinen* ; *mein, meinen*.
+ | masculin | féminin | neutre | pluriel
+ nominatif | der, ein | die, eine | das, ein | die
+ accusatif | den, einen | die, eine | das, ein | die
> Pronoms : *ich, mich* ; *du, dich* ; *er, ihn* ; *wir, uns* ; *ihr, euch* ; *sie* et *es* ne changent pas.
> Toujours l'accusatif après *für, durch, ohne, gegen, um*.
> *Es gibt* (il y a) demande aussi l'accusatif : *es gibt einen Park*.
* Ich trinke einen Kaffee.|Je bois un café.
* Siehst du den Mann dort?|Tu vois l'homme là-bas ?
* Das Geschenk ist für dich.|Le cadeau est pour toi.
? Ich kaufe ___ Apfel.|einen; ein; eine|Apfel est masculin, complément direct : einen.
? Wir haben ___ Auto.|ein; einen; eine|Auto est neutre : pas de changement.
? Ich sehe ___ jeden Tag (lui).|ihn; er; ihm|Er devient ihn.
? Hier gibt es ___ Bahnhof.|einen; ein; einem|Es gibt + accusatif, Bahnhof est masculin.
_ Kennst du ___ Lehrer von Anna? (der)|den; !der|Der devient den.
_ Ich gehe nicht ohne ___. (du)|dich; !du; !dir|Ohne + accusatif : dich.
_ Er hat ___ Zeit. (kein)|keine; !kein|Zeit est féminin : keine.
~ Der Hund sieht den Vogel.||Le chien voit l'oiseau.

# wortstellung|A1|La place du verbe|Construire une phrase et poser une question
> Dans une phrase simple, le verbe conjugué est toujours en deuxième position. Si l'on commence par autre chose que le sujet, le sujet passe derrière le verbe : *Heute lerne ich Deutsch*.
> Question avec un mot interrogatif : verbe en deuxième position. *Wo wohnst du?* Question par oui ou non : verbe en tête. *Wohnst du hier?*
> Les compléments suivent souvent l'ordre temps, manière, lieu : *Ich fahre morgen mit dem Zug nach Bonn*.
* Am Montag habe ich keine Zeit.|Lundi, je n'ai pas le temps.
* Kommst du morgen mit?|Tu viens avec nous demain ?
? Morgen ___ nach Hause.|fahre ich; ich fahre; fahren ich|Morgen occupe la première place : le verbe suit.
? ___ aus Spanien?|Kommt er; Er kommt aus; Kommen er|Question par oui ou non : le verbe d'abord.
? Wann ___?|beginnt der Film; der Film beginnt; beginnen der Film|Après wann, le verbe.
~ Heute Abend gehen wir ins Kino.|Wir gehen heute Abend ins Kino.|Ce soir, nous allons au cinéma.
~ Ich fahre morgen mit dem Bus zur Arbeit.|Morgen fahre ich mit dem Bus zur Arbeit.|Demain, je vais au travail en bus.
~ Warum lernst du Deutsch?||Pourquoi apprends-tu l'allemand ?
~ Am Wochenende schläft mein Bruder lange.|Mein Bruder schläft am Wochenende lange.|Le week-end, mon frère dort longtemps.

# negation|A1|Nicht ou kein|Dire non
> *Kein* nie un nom qui aurait *ein*, ou pas d'article : *ich habe kein Auto, ich trinke keinen Kaffee*. Il se décline comme *ein*.
> *Nicht* nie tout le reste : un verbe, un adjectif, un nom précis. Il se place devant ce qu'il nie, ou en fin de phrase quand il nie le verbe : *ich verstehe nicht, das ist nicht teuer*.
> *Doch* répond « si » à une question négative.
> *Nicht mehr* : ne... plus. *Noch nicht* : pas encore. *Nichts* : rien. *Niemand* : personne.
* Ich arbeite heute nicht.|Je ne travaille pas aujourd'hui.
* Wir haben kein Brot mehr.|Nous n'avons plus de pain.
* Magst du keinen Käse? — Doch!|Tu n'aimes pas le fromage ? — Si !
? Ich habe ___ Zeit.|keine; nicht; kein|Un nom sans article : keine, au féminin.
? Das Wasser ist ___ kalt.|nicht; kein; keine|Un adjectif : nicht.
? Er kommt ___ mit.|nicht; kein; keinen|On nie le verbe : nicht.
? Kommst du nicht mit? — ___, ich komme!|Doch; Ja; Nein|On contredit une négation : doch.
_ Ich habe ___ Hund. (kein)|keinen; !kein|Hund est masculin, à l'accusatif.
_ Sie ist noch ___ da. (pas encore)|nicht|Pas encore : noch nicht.
_ Ich sehe ___, es ist zu dunkel. (rien)|nichts; !nicht|Rien : nichts.
~ Das ist nicht mein Koffer.||Ce n'est pas ma valise.

# perfekt|A2|Le parfait|Raconter à l'oral
> *Haben* ou *sein* conjugué en deuxième position, participe tout à la fin : *Ich habe gestern Fußball gespielt*.
> Verbes faibles : *ge...t* (*gemacht, gekauft*). Verbes forts : *ge...en*, souvent avec une autre voyelle (*geschrieben, getrunken*).
> Pas de *ge-* pour les verbes en *-ieren* (*studiert*) ni avec *be-, ver-, er-, ent-, ge-, zer-* (*bezahlt, vergessen*).
> *Sein* pour un déplacement ou un changement d'état : *gehen, fahren, kommen, aufstehen, sterben, werden*, ainsi que *sein* et *bleiben*.
> Verbe séparable : le *ge* se glisse au milieu. *Angerufen, eingekauft.*
* Wir haben gut gegessen.|Nous avons bien mangé.
* Sie ist nach Wien gefahren.|Elle est allée à Vienne.
? Ich ___ gestern früh aufgestanden.|bin; habe; war|Changement d'état : sein.
? Er hat seine Schlüssel ___.|vergessen; gevergessen; vergesst|Pas de ge- après ver-.
? Wir ___ einen Film gesehen.|haben; sind; werden|Sehen a un complément direct : haben.
_ Was hast du am Wochenende ___? (machen)|gemacht|Verbe faible : ge...t.
_ Sie hat den ganzen Kaffee ___. (trinken)|getrunken; !getrinkt|Trinken, getrunken.
_ Ich habe in Leipzig ___. (studieren)|studiert; !gestudiert|Verbe en -ieren : pas de ge-.
_ Er hat mich gestern ___. (anrufen)|angerufen; !geanrufen|Verbe séparable : ge au milieu.
~ Wir sind mit dem Zug gekommen.|Mit dem Zug sind wir gekommen.|Nous sommes venus en train.

# dativ|A2|Le datif|À qui, avec qui, chez qui
+ | masculin | féminin | neutre | pluriel
+ le, la, les | dem | der | dem | den + n
+ un, une | einem | einer | einem | (rien) + n
+ mon, ma, mes | meinem | meiner | meinem | meinen + n
> Pronoms : *mir, dir, ihm, ihr, uns, euch, ihnen, Ihnen*.
> Le datif marque le destinataire : *Ich gebe dem Kind einen Apfel*.
> Toujours le datif après *aus, bei, mit, nach, seit, von, zu, gegenüber*.
> Contractions : *zu dem, zum* ; *zu der, zur* ; *von dem, vom* ; *bei dem, beim* ; *in dem, im*.
> Verbes suivis du datif : *helfen, danken, gefallen, gehören, antworten*.
* Ich helfe meiner Mutter.|J'aide ma mère.
* Wie geht es Ihnen?|Comment allez-vous ?
* Er wohnt bei seinen Freunden.|Il habite chez ses amis.
? Ich fahre mit ___ Bus.|dem; den; der|Mit + datif, Bus est masculin.
? Das Buch gehört ___ (moi).|mir; mich; mein|Gehören + datif : mir.
? Sie spricht mit ___ Lehrerin.|der; die; dem|Mit + datif, féminin : der.
? Wir spielen mit den ___.|Kindern; Kinder; Kindes|Datif pluriel : on ajoute un n.
_ Kannst du ___ helfen? (ich)|mir; !mich|Helfen + datif : mir.
_ Ich gebe ___ Kind ein Glas Milch. (das)|dem; !das|Le destinataire, neutre : dem.
_ Ich gehe heute ___ Arzt. (zu dem)|zum|Zu + dem = zum.
_ Seit ___ Jahr lerne ich Deutsch. (ein)|einem; !ein|Seit + datif, Jahr est neutre.
~ Das Kleid gefällt mir sehr gut.|Mir gefällt das Kleid sehr gut.|La robe me plaît beaucoup.

# modalverben|A2|Les verbes de modalité|Pouvoir, vouloir, devoir
> Le verbe de modalité est conjugué en deuxième position, l'autre verbe reste à l'infinitif, tout à la fin, sans *zu* : *Ich muss heute arbeiten*.
+ | können | müssen | wollen | dürfen | sollen
+ ich, er | kann | muss | will | darf | soll
+ du | kannst | musst | willst | darfst | sollst
+ wir, sie | können | müssen | wollen | dürfen | sollen
+ ihr | könnt | müsst | wollt | dürft | sollt
> *Können* : être capable, avoir la possibilité. *Dürfen* : avoir le droit. *Müssen* : être obligé. *Sollen* : devoir, parce que quelqu'un le demande.
> *Nicht dürfen* interdit, *nicht müssen* dit seulement que ce n'est pas nécessaire.
> *Ich möchte* (je voudrais) est plus poli que *ich will*.
* Darf ich hier sitzen?|Est-ce que je peux m'asseoir ici ?
* Er will Arzt werden.|Il veut devenir médecin.
? Hier ___ man nicht rauchen.|darf; muss; will|Une interdiction : nicht dürfen.
? Du ___ morgen nicht arbeiten, es ist Sonntag.|musst; darfst; sollst zu|Ce n'est pas nécessaire : nicht müssen.
? Ich kann gut ___.|schwimmen; zu schwimmen; schwimme|Infinitif sans zu.
_ Ich ___ heute lange arbeiten. (müssen)|muss; !müss|Ich muss, sans tréma au singulier.
_ ___ du mir helfen? (können)|Kannst|Du kannst.
_ Er ___ nicht mitkommen. (wollen)|will; !willt|Er will, sans t.
? Ich ___ bitte einen Tee.|möchte; mag zu; muss|Une demande polie : ich möchte.
~ Wir müssen morgen früh aufstehen.|Morgen müssen wir früh aufstehen.; Morgen früh müssen wir aufstehen.|Nous devons nous lever tôt demain.

# trennbar|A2|Les verbes séparables|Aufstehen, anrufen, mitkommen
> La particule accentuée se détache et va à la fin : *aufstehen, ich stehe um sieben auf*.
> Particules séparables : *ab, an, auf, aus, ein, mit, nach, vor, zu, zurück, weg*. Jamais séparées : *be-, ent-, er-, ge-, ver-, zer-*.
> À l'infinitif, tout reste collé : *Ich muss früh aufstehen*. Avec *zu*, celui-ci se glisse au milieu : *aufzustehen*.
> Au participe, c'est *ge* : *aufgestanden*.
* Der Zug kommt um zehn an.|Le train arrive à dix heures.
* Machst du bitte das Fenster zu?|Tu fermes la fenêtre, s'il te plaît ?
? Ich rufe dich morgen ___.|an; auf; mit|Appeler : anrufen.
? Wann ___ du auf?|stehst; aufstehst; steht|Du stehst... auf.
? Wir ___ im Supermarkt ein.|kaufen; einkaufen; kauft|La particule ein est à la fin.
_ Der Film fängt um acht ___. (anfangen)|an|La particule an se détache.
_ Kommst du heute Abend ___? (mitkommen)|mit|La particule mit se détache.
? Ich ___ den Text nicht.|verstehe; stehe... ver; geverstehe|Ver- ne se sépare jamais.
~ Ich stehe jeden Tag um sechs auf.|Jeden Tag stehe ich um sechs auf.; Um sechs stehe ich jeden Tag auf.|Je me lève tous les jours à six heures.
~ Er muss heute das Zimmer aufräumen.|Heute muss er das Zimmer aufräumen.; Das Zimmer muss er heute aufräumen.|Il doit ranger la chambre aujourd'hui.

# wechsel|A2|Où je suis, où je vais|In, an, auf... datif ou accusatif
> Neuf prépositions changent de cas : *in, an, auf, unter, über, vor, hinter, neben, zwischen*.
> Où est-ce ? *Wo?* : datif. *Das Buch liegt auf dem Tisch.*
> Vers où ? *Wohin?* : accusatif. *Ich lege das Buch auf den Tisch.*
> Paires à connaître : *legen, liegen* ; *stellen, stehen* ; *setzen, sitzen* ; *hängen, hängen*. Le premier déplace (accusatif), le second situe (datif).
> *In das* donne *ins*, *an das* donne *ans*, *in dem* donne *im*, *an dem* donne *am*.
> Une ville ou un pays sans article prend *nach* : *nach Berlin*. Chez soi : *zu Hause*, vers chez soi : *nach Hause*.
* Wir gehen ins Kino.|Nous allons au cinéma.
* Wir sind im Kino.|Nous sommes au cinéma.
? Die Katze schläft unter ___ Bett.|dem; das; den|Où dort-elle ? Datif, neutre : dem.
? Ich hänge das Bild an ___ Wand.|die; der; den|Vers où ? Accusatif, féminin : die.
? Er sitzt in ___ Küche.|der; die; den|Où est-il ? Datif, féminin : der.
? Im Sommer fliegen wir ___ Italien.|nach; in; zu|Un pays sans article : nach.
_ Stell die Flasche auf ___ Tisch! (der)|den; !dem|Un déplacement : accusatif.
_ Die Flasche steht auf ___ Tisch. (der)|dem; !den|Une position : datif.
_ Ich gehe jetzt ___ Hause.|nach|Rentrer chez soi : nach Hause gehen.
~ Das Auto steht vor dem Haus.|Vor dem Haus steht das Auto.|La voiture est devant la maison.

# komparativ|A2|Comparer|Plus grand, le plus grand
> On ajoute *-er*, quelle que soit la longueur du mot : *schnell, schneller* ; *interessant, interessanter*. Beaucoup de mots courts prennent un tréma : *alt, älter* ; *groß, größer*.
> Superlatif : *am schnellsten*, ou *der schnellste* devant un nom.
> Irréguliers : *gut, besser, am besten* ; *viel, mehr, am meisten* ; *gern, lieber, am liebsten* ; *hoch, höher, am höchsten*.
> « Que » se dit *als* après un comparatif, *wie* dans *so... wie* (aussi... que).
* Mein Zimmer ist kleiner als deins.|Ma chambre est plus petite que la tienne.
* Sie ist so alt wie ich.|Elle a le même âge que moi.
? Der Zug ist schneller ___ der Bus.|als; wie; dass|Après un comparatif : als.
? Berlin ist ___ als Bonn.|größer; mehr groß; am größten|Toujours -er, jamais mehr.
? Ich trinke ___ Tee als Kaffee (préférer).|lieber; gerner; besser|Gern, lieber, am liebsten.
_ Dein Deutsch ist ___ als meins. (gut)|besser; !guter; !güter|Gut, besser, am besten.
_ Mein Bruder ist ___ als ich. (alt)|älter; !alter|Alt prend un tréma : älter.
_ Im Juli ist es am ___. (warm)|wärmsten; !warmsten|Warm, wärmer, am wärmsten.
? Er läuft so schnell ___ du.|wie; als; dass|So... wie.
~ Das ist das beste Restaurant der Stadt.||C'est le meilleur restaurant de la ville.

# nebensatz|B1|Les subordonnées|Weil, dass, wenn, ob
> Dans une subordonnée, le verbe conjugué va à la toute fin : *Ich bleibe zu Hause, weil ich krank bin*. Une virgule la sépare toujours.
> Si la subordonnée vient en premier, la principale commence par son verbe : *Wenn es regnet, bleibe ich zu Hause*.
+ weil | parce que
+ dass | que
+ wenn | quand (à chaque fois, ou dans l'avenir), si
+ als | quand (une seule fois, dans le passé)
+ ob | si (question rapportée)
+ damit | pour que
> *Denn* (car) ne change rien à l'ordre : *denn ich bin krank*.
* Ich glaube, dass er recht hat.|Je crois qu'il a raison.
* Als ich klein war, wohnten wir am Meer.|Quand j'étais petit, nous habitions au bord de la mer.
? Ich weiß nicht, ___ er kommt.|ob; wenn; dass ob|Une question rapportée par oui ou non : ob.
? Er lernt Deutsch, weil er in Wien ___.|arbeiten will; will arbeiten; arbeiten wollen|Le verbe conjugué est le dernier.
? ___ ich gestern ankam, war niemand da.|Als; Wenn; Wann|Une seule fois dans le passé : als.
? Wenn du Zeit hast, ___ ins Kino.|gehen wir; wir gehen; gehen|La subordonnée occupe la première place.
_ Sie sagt, ___ sie müde ist. (que)|dass; !das|La conjonction s'écrit avec deux s.
_ Ich rufe an, ___ ich zu Hause bin. (quand, dans l'avenir)|wenn; sobald; !wann; !als|Dans l'avenir : wenn.
~ Ich komme nicht, weil ich arbeiten muss.|Weil ich arbeiten muss, komme ich nicht.|Je ne viens pas parce que je dois travailler.
~ Ich hoffe, dass du bald wieder gesund bist.||J'espère que tu seras bientôt guéri.

# praeteritum|B1|Le prétérit|Raconter à l'écrit
> À l'oral, le parfait domine. Le prétérit sert à l'écrit, et partout pour *sein, haben, werden* et les verbes de modalité : *ich war, ich hatte, ich musste*.
> Verbes faibles : *-te*. *Ich machte, du machtest, er machte, wir machten, ihr machtet, sie machten.*
> Verbes forts : une autre voyelle, sans terminaison avec *ich* et *er*. *Ich ging, du gingst, er ging, wir gingen.*
> Verbes de modalité : le tréma disparaît. *Können, konnte* ; *müssen, musste* ; *dürfen, durfte*.
* Es war einmal ein König.|Il était une fois un roi.
* Wir konnten nicht schlafen.|Nous ne pouvions pas dormir.
? Gestern ___ ich krank.|war; bin; wäre|Prétérit de sein : war.
? Der Zug ___ pünktlich.|kam; kamte; kommte|Verbe fort : kam.
? Früher ___ sie keine Kinder.|hatte; hätte; habt|Prétérit de haben : hatte. Hätte est un conditionnel.
_ Er ___ die Tür und ging hinaus. (öffnen)|öffnete|Radical en -n après une consonne : öffnete.
_ Ich ___ gestern lange arbeiten. (müssen)|musste; !müsste|Sans tréma : musste. Müsste voudrait dire « devrais ».
_ Sie ___ ihm einen Brief. (schreiben, une seule personne)|schrieb; !schreibte|Schreiben, schrieb, geschrieben.
_ Wir ___ zu Fuß nach Hause. (gehen)|gingen; !gehten|Gehen, ging, gegangen.
~ Damals wohnte er noch in Dresden.|Er wohnte damals noch in Dresden.|À l'époque, il habitait encore à Dresde.

# adjektiv|B1|La terminaison des adjectifs|Accorder devant le nom
> Après le verbe, l'adjectif ne change pas : *das Haus ist alt*. Devant un nom, il prend une terminaison.
> Après *der, die, das* : *-e* aux cinq formes les plus simples (nominatif singulier, accusatif féminin et neutre), *-en* partout ailleurs.
> Après *ein, kein, mein* : quand l'article ne montre pas le genre, l'adjectif le montre. *Ein alter Mann, ein altes Haus.*
+ | masculin | féminin | neutre | pluriel
+ nominatif | der alte, ein alter | die alte, eine alte | das alte, ein altes | die alten, meine alten
+ accusatif | den alten, einen alten | die alte, eine alte | das alte, ein altes | die alten, meine alten
+ datif | dem alten, einem alten | der alten, einer alten | dem alten, einem alten | den alten, meinen alten
> Sans article : l'adjectif prend la marque de l'article. *Kaltes Wasser, frische Milch, mit großem Hunger.*
* Ich habe einen neuen Kollegen.|J'ai un nouveau collègue.
* Das ist ein gutes Zeichen.|C'est bon signe.
? Das ist ein ___ Buch.|gutes; gute; guter|Neutre après ein : -es.
? Der ___ Hund schläft.|kleine; kleiner; kleinen|Après der, nominatif : -e.
? Wir wohnen in einer ___ Wohnung.|großen; große; großer|Datif : -en.
? Sie trägt einen ___ Mantel.|roten; roter; rote|Accusatif masculin : -en.
_ Mein ___ Bruder studiert in Graz. (jünger)|jüngerer; !jüngere|Masculin après mein : -er.
_ Die ___ Schuhe waren teuer. (neu)|neuen; !neue|Pluriel après die : -en.
_ Ich trinke gern ___ Kaffee. (schwarz)|schwarzen; !schwarzer|Sans article, accusatif masculin : -en.
~ Ich suche eine günstige Wohnung mit Balkon.|Eine günstige Wohnung mit Balkon suche ich.|Je cherche un appartement pas cher avec balcon.

# konjunktiv|B1|Le subjonctif II|Politesse, souhaits, hypothèses
> *Würde* + infinitif rend le conditionnel : *Ich würde gern kommen*.
> Quelques verbes ont leur propre forme, bien plus courante : *wäre* (serais), *hätte* (aurais), *könnte, müsste, sollte, dürfte, möchte*.
+ | sein | haben | werden
+ ich, er | wäre | hätte | würde
+ du | wärst | hättest | würdest
+ wir, sie | wären | hätten | würden
+ ihr | wärt | hättet | würdet
> Hypothèse : la même forme dans les deux parties. *Wenn ich Zeit hätte, würde ich mehr lesen.*
> Passé : *hätte* ou *wäre* + participe. *Ich hätte angerufen. Ich wäre gekommen.*
* Könnten Sie mir bitte helfen?|Pourriez-vous m'aider, s'il vous plaît ?
* An deiner Stelle würde ich warten.|À ta place, j'attendrais.
? Wenn ich reich ___, würde ich reisen.|wäre; würde; war|Si j'étais : wenn ich... wäre.
? ___ ich eine Frage stellen?|Dürfte; Durfte; Dürftest|Demande polie : dürfte ich.
? Wir ___ gern zwei Karten.|hätten; hatten; würden|Au guichet : wir hätten gern.
_ ___ du mir das Salz geben? (können, poli)|Könntest; !Konntest|Avec tréma : könntest.
_ Wenn er mehr Geld ___, würde er umziehen. (haben)|hätte; !hatte|Hypothèse : hätte.
_ Was ___ du an meiner Stelle tun?|würdest; !wurdest|Würdest + infinitif.
? Wenn du angerufen hättest, ___ ich gekommen.|wäre; hätte; würde|Kommen se conjugue avec sein : wäre gekommen.
~ Ich würde gern in den Bergen wohnen.|In den Bergen würde ich gern wohnen.; Gern würde ich in den Bergen wohnen.|J'aimerais habiter à la montagne.

# relativ|B1|Les relatives|Der Mann, der...
> Le pronom relatif prend le genre et le nombre du nom qu'il reprend, et le cas de son rôle dans la relative. Le verbe va à la fin.
+ | masculin | féminin | neutre | pluriel
+ nominatif | der | die | das | die
+ accusatif | den | die | das | die
+ datif | dem | der | dem | denen
+ génitif | dessen | deren | dessen | deren
> La préposition passe devant : *die Frau, mit der ich arbeite*.
> Contrairement à l'anglais, on ne peut jamais retirer le relatif.
> Après *alles, etwas, nichts*, on emploie *was* : *alles, was ich weiß*.
* Der Mann, der dort steht, ist mein Chef.|L'homme qui est là-bas est mon chef.
* Das ist der Film, den ich meinte.|C'est le film dont je parlais.
? Die Frau, ___ hier wohnt, ist Ärztin.|die; der; das|Féminin, sujet : die.
? Der Kollege, ___ ich gefragt habe, war nett.|den; der; dem|Masculin, complément direct : den.
? Die Leute, mit ___ ich arbeite, sind jung.|denen; den; die|Datif pluriel : denen.
_ Das ist alles, ___ ich habe.|was; !das|Après alles : was.
_ Das Kind, ___ dort spielt, heißt Emil.|das; welches; !dass|Neutre, sujet : das.
? Ein Freund, ___ Auto kaputt ist, ruft an.|dessen; deren; dem|Dont la voiture, masculin : dessen.
? Der Freund, mit ___ ich reise, kommt aus Bern.|dem; der; den|Mit + datif, masculin : dem.
~ Das ist der Zug, den ich nehmen muss.||C'est le train que je dois prendre.

# passiv|B2|Le passif|Ce qui est fait, plutôt que qui le fait
> *Werden* + participe à la fin : *Das Haus wird gebaut*. Celui qui agit vient avec *von* + datif.
+ présent | wird gebaut
+ prétérit | wurde gebaut
+ parfait | ist gebaut worden
+ avec un verbe de modalité | muss gebaut werden
> L'état obtenu se dit avec *sein* : *die Tür ist geschlossen* (elle est fermée), *die Tür wird geschlossen* (on la ferme).
> *Man* évite souvent le passif : *man spricht hier Deutsch*.
> Ne pas confondre *wurde* (passif au passé) et *würde* (conditionnel).
* Hier wird nicht geraucht.|On ne fume pas ici.
* Der Fehler wurde gestern behoben.|L'erreur a été corrigée hier.
? Das Museum ___ 1901 gebaut.|wurde; würde; war|Passif au prétérit : wurde.
? Die Rechnung muss heute bezahlt ___.|werden; sein zu; worden|Modalité + participe + werden.
? Der Brief wurde ___ meiner Tante geschrieben.|von; bei; aus|L'auteur de l'action : von.
_ Das Auto ist schon repariert ___. (parfait du passif)|worden; !geworden|Au parfait du passif : worden, sans ge-.
_ In der Schweiz ___ vier Sprachen gesprochen. (werden, présent)|werden; !wird|Sprachen est au pluriel : werden.
? Das Geschäft ist seit acht Uhr ___.|geöffnet; öffnet; geöffnet worden|Un état : sein + participe.
_ Die Tür ___ um zehn geschlossen. (werden, prétérit)|wurde; !würde|Sans tréma : wurde.
~ Der Bericht muss bis Freitag geschrieben werden.|Bis Freitag muss der Bericht geschrieben werden.|Le rapport doit être écrit pour vendredi.

# infinitiv|B2|Zu, um zu, ohne zu|Relier un infinitif
> Après beaucoup de verbes et d'adjectifs, l'infinitif prend *zu* : *Ich versuche, dich zu verstehen*. Verbe séparable : *anzurufen*.
> Pas de *zu* après les verbes de modalité, *werden, lassen, gehen, sehen, hören*.
> But, même sujet : *um... zu*. Sujets différents : *damit*. *Ich spare, um zu reisen. Ich spare, damit du reisen kannst.*
> *Ohne... zu* : sans. *Statt... zu* : au lieu de.
> *Brauchen* avec une négation : *Du brauchst nicht zu kommen*, tu n'as pas besoin de venir.
* Es ist schwer, hier eine Wohnung zu finden.|Il est difficile de trouver un appartement ici.
* Sie ging, ohne etwas zu sagen.|Elle est partie sans rien dire.
? Ich habe vergessen, dich ___.|anzurufen; zu anrufen; anrufen|Zu se glisse au milieu du verbe.
? Er lernt viel, ___ die Prüfung zu bestehen.|um; damit; für|Un but, même sujet : um... zu.
? Ich höre meinen Nachbarn ___.|singen; zu singen; gesungen|Après hören, pas de zu.
? Ich erkläre es dir noch einmal, ___ du es verstehst.|damit; um; dass|Deux sujets différents : damit.
_ Hast du Lust, ins Theater ___ gehen?|zu|Lust haben + zu.
_ Er arbeitet, ___ eine Pause zu machen. (sans)|ohne|Sans + infinitif : ohne... zu.
? Ich lasse mein Auto ___.|reparieren; zu reparieren; repariert|Après lassen, pas de zu.
~ Ich versuche, jeden Tag Deutsch zu sprechen.|Ich versuche, Deutsch jeden Tag zu sprechen.; Jeden Tag versuche ich, Deutsch zu sprechen.|J'essaie de parler allemand tous les jours.

# genitiv|B2|Le génitif|Possession, wegen, trotz
+ | masculin | féminin | neutre | pluriel
+ le, la, les | des + s | der | des + s | der
+ un, une | eines + s | einer | eines + s | (von)
+ mon, ma, mes | meines + s | meiner | meines + s | meiner
> Au masculin et au neutre, le nom prend *-s*, ou *-es* s'il est court : *des Kindes, des Lehrers*.
> Prénom : *-s* sans apostrophe, devant le nom. *Annas Buch.*
> Le génitif suit *wegen* (à cause de), *trotz* (malgré), *während* (pendant), *innerhalb* (en l'espace de), *statt* (au lieu de).
> À l'oral, *von* + datif le remplace volontiers : *das Auto von meinem Bruder*.
* Die Farbe des Autos gefällt mir nicht.|La couleur de la voiture ne me plaît pas.
* Während der Ferien arbeite ich.|Pendant les vacances, je travaille.
? Das ist das Büro ___ Chefin.|der; die; des|Féminin au génitif : der.
? Trotz ___ Regens gingen wir spazieren.|des; dem; der|Trotz + génitif, masculin : des.
? Am Ende ___ war ich müde.|des Tages; dem Tag; der Tages|Masculin : des + -es.
_ Das ist der Hund ___ Nachbarn. (mein, un seul voisin)|meines; !mein; !meinem|Masculin au génitif : meines.
_ Wegen ___ Wetters bleiben wir hier. (das)|des; !dem|Wegen + génitif : des Wetters.
? ___ Bruder wohnt in Prag.|Lauras; Laura's der; Lauras der|Un prénom : -s, sans article ensuite.
? Während ___ Sitzung klingelte ein Telefon.|der; die; des|Während + génitif, féminin : der.
~ Die Mutter meiner Freundin ist Richterin.||La mère de mon amie est juge.

# konnektoren|B2|Obwohl, trotzdem, deshalb|Lier ses idées et placer le verbe
> Trois familles, trois places du verbe.
+ Le verbe va à la fin | obwohl, weil, während, da, falls
+ Le verbe suit aussitôt | deshalb, trotzdem, außerdem, dann, sonst
+ Rien ne change | und, aber, oder, denn, sondern
> *Obwohl* (bien que) et *trotzdem* (malgré tout) disent la même opposition : *Obwohl es regnet, gehe ich raus. Es regnet. Trotzdem gehe ich raus.*
> *Sondern* corrige une négation : *nicht heute, sondern morgen*.
> Paires : *sowohl... als auch* (aussi bien que), *weder... noch* (ni... ni), *entweder... oder* (ou bien... ou bien), *je... desto* (plus... plus).
* Es ist spät, deshalb gehen wir nach Hause.|Il est tard, c'est pourquoi nous rentrons.
* Je länger ich warte, desto nervöser werde ich.|Plus j'attends, plus je deviens nerveux.
? Er war krank, ___ kam er zur Arbeit.|trotzdem; obwohl; aber|Le verbe suit aussitôt : trotzdem.
? ___ er krank war, kam er zur Arbeit.|Obwohl; Trotzdem; Deshalb|Le verbe est à la fin : obwohl.
? Das Hemd ist nicht blau, ___ grün.|sondern; aber; oder|On corrige une négation : sondern.
? Ich habe kein Geld, deshalb ___ zu Hause.|bleibe ich; ich bleibe; bleiben ich|Deshalb occupe la première place.
_ Sie spricht weder Englisch ___ Spanisch.|noch|Ni... ni : weder... noch.
_ Entweder kommst du mit, ___ du bleibst hier.|oder|Ou bien... ou bien : entweder... oder.
_ Beeil dich, ___ verpassen wir den Zug! (sinon)|sonst; ansonsten|Sinon : sonst, suivi du verbe.
~ Ich war müde, trotzdem konnte ich nicht schlafen.||J'étais fatigué, pourtant je n'arrivais pas à dormir.
`;
