import type { LearnLevel } from "@nocturne/shared";

/**
 * Placement questions, five a level: sentence|right; wrong; wrong|French of the sentence or what it tests.
 * They ask for understanding and grammar in use, never for the name of a rule.
 */
type Pool = Partial<Record<LearnLevel, string>>;
export const PLACEMENT: Record<string, Pool> = {
  en: {
    A1: `
My name ___ Julia.|is; are; have|Je m'appelle Julia.
She ___ in a school.|works; work; working|Elle travaille dans une école.
We ___ like fish.|don't; doesn't; not|Nous n'aimons pas le poisson.
There ___ two chairs in the room.|are; is; have|Il y a deux chaises dans la pièce.
___ is your birthday? — In June.|When; Where; Who|Quand est ton anniversaire ?`,
    A2: `
Yesterday we ___ to the cinema.|went; go; have gone|Hier, nous sommes allés au cinéma.
This bag is ___ than that one.|heavier; more heavy; heaviest|Ce sac est plus lourd que celui-là.
I can't talk now, I ___ lunch.|am having; have; had|Je ne peux pas parler, je déjeune.
How ___ sugar do you want?|much; many; few|Combien de sucre veux-tu ?
You ___ to wear a helmet, it's the law.|have; must; should|Tu dois porter un casque, c'est la loi.`,
    B1: `
I ___ here since January.|have worked; work; am working|Je travaille ici depuis janvier.
If it rains, we ___ at home.|will stay; would stay; stayed|S'il pleut, nous resterons à la maison.
She enjoys ___ new people.|meeting; to meet; meet|Elle aime rencontrer de nouvelles personnes.
That's the man ___ dog bit me.|whose; who; which|C'est l'homme dont le chien m'a mordu.
I'm looking forward to ___ you.|seeing; see; saw|J'ai hâte de te voir.`,
    B2: `
If I had known, I ___ you.|would have told; would tell; had told|Si j'avais su, je te l'aurais dit.
The decision ___ yet.|hasn't been made; hasn't made; wasn't making|La décision n'a pas encore été prise.
He asked me where ___.|I had been; had I been; did I be|Il m'a demandé où j'avais été.
___ the traffic, we arrived on time.|Despite; Although; However|Malgré la circulation, nous sommes arrivés à l'heure.
I wish I ___ so much yesterday.|hadn't eaten; didn't eat; wouldn't eat|Je regrette d'avoir autant mangé hier.`,
    C1: `
Not only ___ late, but he also forgot the documents.|was he; he was; he had been|Non seulement il était en retard, mais il a aussi oublié les documents.
It's high time we ___ a decision.|made; are making; will make|Il est grand temps que nous prenions une décision.
She insisted that he ___ present.|be; is being; will be|Elle a insisté pour qu'il soit présent.
Had I ___ about the delay, I would have taken the train.|known; knew; to know|Si j'avais su pour le retard, j'aurais pris le train.
The new rules came into ___ last month.|force; power; strength|Les nouvelles règles sont entrées en vigueur le mois dernier.`,
  },
  es: {
    A1: `
Me ___ Julia.|llamo; llama; llamas|Je m'appelle Julia.
Mi hermano ___ ingeniero.|es; está; tiene|Mon frère est ingénieur.
___ dos sillas en la habitación.|Hay; Están; Son|Il y a deux chaises dans la pièce.
Nosotros ___ en Madrid.|vivimos; vivemos; viven|Nous habitons à Madrid.
Me ___ los perros.|gustan; gusta; gusto|J'aime les chiens.`,
    A2: `
Ayer ___ al cine.|fuimos; vamos; iremos|Hier, nous sommes allés au cinéma.
Cuando era pequeño, ___ al fútbol todos los días.|jugaba; jugué; juego|Quand j'étais petit, je jouais au football tous les jours.
¿El libro? ___ tengo en casa.|Lo; Le; Se|Le livre ? Je l'ai à la maison.
Este regalo es ___ ti.|para; por; a|Ce cadeau est pour toi.
Estoy ___ la cena.|preparando; preparar; preparado|Je suis en train de préparer le dîner.`,
    B1: `
Espero que ___ bien.|estés; estás; estar|J'espère que tu vas bien.
Todavía no ___ el informe.|he terminado; terminé de; terminaba|Je n'ai pas encore fini le rapport.
Yo en tu lugar ___ con ella.|hablaría; hablaré; hablo|À ta place, je parlerais avec elle.
Cuando ___ a casa, llámame.|llegues; llegas; llegarás|Quand tu arriveras à la maison, appelle-moi.
No ___ eso, es peligroso.|toques; tocas; toca|Ne touche pas à ça, c'est dangereux.`,
    B2: `
Si ___ más tiempo, aprendería ruso.|tuviera; tendría; tengo|Si j'avais plus de temps, j'apprendrais le russe.
Te lo digo para que lo ___.|sepas; sabes; saber|Je te le dis pour que tu le saches.
No quiero té, ___ café.|sino; pero; sin|Je ne veux pas de thé, mais du café.
Me pidió que ___ antes.|llegara; llegué; llegaría|Il m'a demandé d'arriver plus tôt.
Se ___ pisos en el centro.|venden; vende a; vendan|On vend des appartements au centre.`,
    C1: `
Si me lo ___ antes, no habría pasado nada.|hubieras dicho; habrías dicho; dijiste|Si tu me l'avais dit avant, rien ne serait arrivé.
Por mucho que ___, no lo conseguirá.|insista; insistirá; insistiría|Il aura beau insister, il n'y arrivera pas.
Se comporta como si ___ el dueño.|fuera; es; sería|Il se comporte comme s'il était le propriétaire.
No es que no me ___, es que no tengo tiempo.|interese; interesa; interesará|Ce n'est pas que cela ne m'intéresse pas, c'est que je n'ai pas le temps.
De ___ sabido, no habría venido.|haberlo; haber; habiendo|Si je l'avais su, je ne serais pas venu.`,
  },
  de: {
    A1: `
Ich ___ Julia.|heiße; heißt; heißen|Je m'appelle Julia.
Er ___ in Berlin.|wohnt; wohne; wohnen|Il habite à Berlin.
Ich habe ___ Bruder.|einen; ein; eine|J'ai un frère.
Heute ___ nach Hause.|gehe ich; ich gehe; gehen ich|Aujourd'hui, je rentre à la maison.
Ich habe ___ Zeit.|keine; nicht; kein|Je n'ai pas le temps.`,
    A2: `
Gestern ___ ich ins Kino gegangen.|bin; habe; hatte|Hier, je suis allé au cinéma.
Ich fahre mit ___ Zug.|dem; den; der|Je prends le train.
Wann ___ du morgens auf?|stehst; stehen; aufstehst|À quelle heure te lèves-tu le matin ?
Mein Bruder ist ___ als ich.|älter; mehr alt; am ältesten|Mon frère est plus âgé que moi.
Kannst du ___ helfen?|mir; mich; ich|Peux-tu m'aider ?`,
    B1: `
Ich bleibe zu Hause, weil ich krank ___.|bin; ist; habe|Je reste à la maison parce que je suis malade.
Wenn ich Zeit ___, würde ich mitkommen.|hätte; habe; hatte|Si j'avais le temps, je viendrais avec vous.
Das ist der Mann, ___ ich gestern gesehen habe.|den; der; dem|C'est l'homme que j'ai vu hier.
Er trägt einen ___ Mantel.|schwarzen; schwarzer; schwarze|Il porte un manteau noir.
Ich weiß nicht, ___ er kommt.|ob; wenn; dass|Je ne sais pas s'il vient.`,
    B2: `
Das Haus ___ 1920 gebaut.|wurde; würde; hat|La maison a été construite en 1920.
___ des Regens gingen wir spazieren.|Trotz; Obwohl; Trotzdem|Malgré la pluie, nous sommes allés nous promener.
Er ging, ohne ein Wort ___.|zu sagen; sagen; gesagt|Il est parti sans dire un mot.
Je länger ich warte, ___ nervöser werde ich.|desto; als; so|Plus j'attends, plus je deviens nerveux.
Wenn du mich gefragt hättest, ___ ich geholfen.|hätte; wäre; würde|Si tu m'avais demandé, j'aurais aidé.`,
    C1: `
Er tut so, als ___ er nichts.|wüsste; weiß; gewusst|Il fait comme s'il ne savait rien.
Das Problem ist nicht zu ___.|unterschätzen; unterschätzt; unterzuschätzen|Le problème n'est pas à sous-estimer.
Kaum war er zu Hause, ___ das Telefon.|klingelte; es klingelte; klingeln|À peine était-il rentré que le téléphone a sonné.
Die Tagung findet ___ des schlechten Wetters statt.|ungeachtet; obwohl; gegenüber|Le congrès a lieu en dépit du mauvais temps.
Der ___ Bericht liegt auf dem Tisch.|gestern veröffentlichte; gestern veröffentlicht; veröffentlichte gestern|Le rapport publié hier est sur la table.`,
  },
};
