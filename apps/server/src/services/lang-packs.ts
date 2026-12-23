import type { LearnLevel } from "@nocturne/shared";

/** Themed vocabulary to add on demand, in the format of the starter decks: word|French|example with {the word}|French. */
export interface PackSource {
  id: string;
  code: string;
  title: string;
  lead: string;
  level: LearnLevel;
  words: string;
}

export const PACKS: PackSource[] = [
  {
    id: "en-code",
    code: "en",
    title: "Écrire et relire du code",
    lead: "Lire une documentation, commenter une pull request, expliquer un choix.",
    level: "B2",
    words: `
to refactor|remanier (du code)|I'd like to {refactor} this class before adding anything.|J'aimerais remanier cette classe avant d'ajouter quoi que ce soit.
pull request|demande de fusion|Could you review my {pull request} today?|Pourrais-tu relire ma demande de fusion aujourd'hui ?
nitpick|détail sans importance (en relecture)|It's just a {nitpick}, feel free to ignore it.|C'est juste un détail, tu peux l'ignorer.
to rename|renommer|Let's {rename} this variable, its name is misleading.|Renommons cette variable, son nom est trompeur.
misleading|trompeur|The error message is {misleading}.|Le message d'erreur est trompeur.
readable|lisible|Short functions are more {readable}.|Les fonctions courtes sont plus lisibles.
loop|boucle|The {loop} runs once for every row.|La boucle s'exécute une fois pour chaque ligne.
array|tableau (en programmation)|The function returns an empty {array}.|La fonction renvoie un tableau vide.
string|chaîne de caractères|The identifier is a {string}, not a number.|L'identifiant est une chaîne, pas un nombre.
to return|renvoyer (une valeur)|What does it {return} when the list is empty?|Que renvoie-t-elle quand la liste est vide ?
to throw an exception|lever une exception|It {throws an exception} if the file is missing.|Elle lève une exception si le fichier est absent.
nested|imbriqué|Three {nested} conditions are hard to follow.|Trois conditions imbriquées sont difficiles à suivre.
unused|inutilisé|Please remove the {unused} imports.|Retire les imports inutilisés, s'il te plaît.
default value|valeur par défaut|The {default value} is ten seconds.|La valeur par défaut est de dix secondes.
to handle|gérer, traiter|We don't {handle} that error yet.|Nous ne gérons pas encore cette erreur.
test coverage|couverture de tests|Our {test coverage} has improved this year.|Notre couverture de tests s'est améliorée cette année.
flaky|instable (test qui échoue au hasard)|This test is {flaky}: it fails one time in ten.|Ce test est instable : il échoue une fois sur dix.
to reproduce|reproduire|I can't {reproduce} the problem on my machine.|Je n'arrive pas à reproduire le problème sur ma machine.
query|requête (base de données)|The {query} takes four seconds.|La requête prend quatre secondes.
thread|fil d'exécution, fil de discussion|The work is done in a separate {thread}.|Le travail se fait dans un fil séparé.
race condition|situation de concurrence|The bug came from a {race condition}.|Le bug venait d'une situation de concurrence.
to leak|fuir, laisser fuir|The application {leaks} memory.|L'application a une fuite de mémoire.
breaking change|changement incompatible|Version three contains one {breaking change}.|La version trois contient un changement incompatible.
to skip|sauter, passer|You can {skip} this step if Node is installed.|Tu peux sauter cette étape si Node est installé.
from scratch|à partir de zéro|They rewrote the parser {from scratch}.|Ils ont réécrit l'analyseur à partir de zéro.
under the hood|sous le capot, en interne|{Under the hood}, it uses a simple cache.|En interne, il utilise un simple cache.`,
  },
  {
    id: "en-ops",
    code: "en",
    title: "Serveurs et incidents",
    lead: "Suivre une panne, lire une alerte, rédiger un compte rendu.",
    level: "B2",
    words: `
incident|incident|The {incident} lasted forty minutes.|L'incident a duré quarante minutes.
to be on call|être d'astreinte|Who {is on call} this weekend?|Qui est d'astreinte ce week-end ?
alert|alerte|The {alert} came in at 3 a.m.|L'alerte est arrivée à 3 heures du matin.
to monitor|surveiller|We {monitor} response times all day.|Nous surveillons les temps de réponse toute la journée.
threshold|seuil|An alert is sent above this {threshold}.|Une alerte est envoyée au-dessus de ce seuil.
to restart|redémarrer|Have you tried to {restart} the service?|As-tu essayé de redémarrer le service ?
to mitigate|atténuer|Adding a server {mitigated} the problem.|Ajouter un serveur a atténué le problème.
latency|latence|{Latency} doubled after the update.|La latence a doublé après la mise à jour.
throughput|débit|Batching the writes improves {throughput}.|Regrouper les écritures améliore le débit.
to run out of|être à court de|The disk {ran out of} space.|Le disque n'avait plus d'espace.
backup|sauvegarde|When did we last test a {backup}?|Quand avons-nous testé une sauvegarde pour la dernière fois ?
to restore|restaurer|It took an hour to {restore} the database.|Il a fallu une heure pour restaurer la base de données.
unreachable|injoignable|The server is {unreachable} from the office.|Le serveur est injoignable depuis le bureau.
to time out|expirer (délai dépassé)|The request {timed out} after thirty seconds.|La requête a expiré au bout de trente secondes.
firewall|pare-feu|The {firewall} blocks this port.|Le pare-feu bloque ce port.
load balancer|répartiteur de charge|The {load balancer} removed the broken server.|Le répartiteur de charge a retiré le serveur en panne.
credentials|identifiants|Never commit your {credentials}.|N'ajoute jamais tes identifiants au dépôt.
vulnerability|faille, vulnérabilité|The {vulnerability} was fixed the same day.|La faille a été corrigée le jour même.
post-mortem|bilan d'incident|The {post-mortem} must not blame anyone.|Le bilan d'incident ne doit accuser personne.
to escalate|faire remonter (un problème)|If it's still down at noon, {escalate} it.|Si c'est encore en panne à midi, fais-le remonter.
scheduled|prévu, planifié|There is {scheduled} maintenance on Sunday.|Une maintenance est prévue dimanche.
to be down|être en panne, hors service|The website {is down} again.|Le site est de nouveau hors service.`,
  },
  {
    id: "en-interview",
    code: "en",
    title: "Entretien d'embauche",
    lead: "Se présenter, raconter un projet, poser ses questions.",
    level: "B1",
    words: `
interview|entretien|My {interview} is at two o'clock.|Mon entretien est à deux heures.
position|poste|I'm applying for the {position} of junior developer.|Je postule au poste de développeur débutant.
CV|CV|I sent my {CV} last week.|J'ai envoyé mon CV la semaine dernière.
cover letter|lettre de motivation|Keep your {cover letter} under one page.|Ta lettre de motivation doit tenir en moins d'une page.
to graduate|obtenir son diplôme|I will {graduate} next summer.|J'obtiendrai mon diplôme l'été prochain.
degree|diplôme universitaire|She has a {degree} in computer science.|Elle a un diplôme d'informatique.
work experience|expérience professionnelle|I have two years of {work experience}.|J'ai deux ans d'expérience professionnelle.
to be responsible for|être responsable de|I {was responsible for} the mobile version.|J'étais responsable de la version mobile.
achievement|réussite, réalisation|Tell me about your biggest {achievement}.|Parlez-moi de votre plus belle réussite.
skill|compétence|Which {skill} would you like to improve?|Quelle compétence aimeriez-vous améliorer ?
team player|personne qui travaille bien en équipe|My colleagues say I'm a {team player}.|Mes collègues disent que je travaille bien en équipe.
to be eager to|avoir très envie de|I {am eager to} learn from experienced people.|J'ai très envie d'apprendre auprès de gens expérimentés.
to deal with|gérer, faire face à|How do you {deal with} pressure?|Comment gérez-vous la pression ?
to handle conflict|gérer un conflit|How did you {handle conflict} in your last team?|Comment avez-vous géré les conflits dans votre dernière équipe ?
career|carrière|I'd like to start my {career} abroad.|J'aimerais commencer ma carrière à l'étranger.
abroad|à l'étranger|Have you ever worked {abroad}?|Avez-vous déjà travaillé à l'étranger ?
notice period|préavis|My {notice period} is one month.|Mon préavis est d'un mois.
permanent contract|contrat à durée indéterminée|They offered her a {permanent contract}.|On lui a proposé un contrat à durée indéterminée.
fixed-term contract|contrat à durée déterminée|It's a {fixed-term contract} for one year.|C'est un contrat à durée déterminée d'un an.
remote work|télétravail|Is {remote work} possible two days a week?|Le télétravail est-il possible deux jours par semaine ?
to hire|embaucher|They want to {hire} three engineers.|Ils veulent embaucher trois ingénieurs.
to be a good fit|bien correspondre (au poste)|I think I would {be a good fit} for this team.|Je pense que je conviendrais bien à cette équipe.
next steps|prochaines étapes|What are the {next steps} in the process?|Quelles sont les prochaines étapes du processus ?`,
  },
  {
    id: "en-meetings",
    code: "en",
    title: "En réunion",
    lead: "Donner son avis, interrompre poliment, faire avancer la discussion.",
    level: "B1",
    words: `
to join a meeting|rejoindre une réunion|I'll {join the meeting} five minutes late.|Je rejoindrai la réunion avec cinq minutes de retard.
to share one's screen|partager son écran|Let me {share my screen}.|Je partage mon écran.
to be on mute|avoir son micro coupé|You're {on mute}, we can't hear you.|Ton micro est coupé, on ne t'entend pas.
to agree with|être d'accord avec|I {agree with} most of what you said.|Je suis d'accord avec presque tout ce que tu as dit.
to disagree|ne pas être d'accord|I'm afraid I {disagree} on this point.|Je crains de ne pas être d'accord sur ce point.
to suggest|proposer, suggérer|May I {suggest} another solution?|Puis-je proposer une autre solution ?
to clarify|clarifier, préciser|Could you {clarify} the last point?|Pourrais-tu préciser le dernier point ?
to sum up|résumer|To {sum up}, we have two options.|Pour résumer, nous avons deux options.
to move on|passer à la suite|Shall we {move on} to the next topic?|On passe au sujet suivant ?
to interrupt|interrompre|Sorry to {interrupt}, but we have five minutes left.|Désolé de vous interrompre, mais il nous reste cinq minutes.
action item|action à mener|Each {action item} needs an owner.|Chaque action à mener a besoin d'un responsable.
to take notes|prendre des notes|Who can {take notes} today?|Qui peut prendre des notes aujourd'hui ?
to be blocked|être bloqué|I'm {blocked} by a missing access.|Je suis bloqué par un accès manquant.
to make progress|avancer, progresser|We {made progress} on the search page.|Nous avons avancé sur la page de recherche.
on track|dans les temps|The project is {on track}.|Le projet est dans les temps.
off topic|hors sujet|That's a bit {off topic}, let's discuss it later.|C'est un peu hors sujet, parlons-en plus tard.
as far as I know|autant que je sache|{As far as I know}, nobody uses it.|Autant que je sache, personne ne s'en sert.
from my point of view|de mon point de vue|{From my point of view}, it's too risky.|De mon point de vue, c'est trop risqué.
to make a decision|prendre une décision|We must {make a decision} before Friday.|Nous devons prendre une décision avant vendredi.
to reach an agreement|parvenir à un accord|It took an hour to {reach an agreement}.|Il a fallu une heure pour parvenir à un accord.
to reschedule|reprogrammer, déplacer|Can we {reschedule} for Thursday?|Peut-on déplacer à jeudi ?
any other business|questions diverses|Is there {any other business}?|Y a-t-il des questions diverses ?`,
  },
  {
    id: "en-emails",
    code: "en",
    title: "Écrire des e-mails",
    lead: "Demander, relancer, s'excuser, conclure, sans traduire mot à mot.",
    level: "B1",
    words: `
Dear|Cher, Chère (début de lettre)|{Dear} Ms Clark, thank you for your message.|Chère madame Clark, merci pour votre message.
Best regards|Cordialement|{Best regards}, Lea|Cordialement, Lea
attachment|pièce jointe|You'll find the invoice in the {attachment}.|Vous trouverez la facture en pièce jointe.
attached|ci-joint|Please find {attached} the signed contract.|Veuillez trouver ci-joint le contrat signé.
to forward|transférer|I'll {forward} your message to our support team.|Je transfère votre message à notre équipe d'assistance.
to reply|répondre|I'll {reply} to her tonight.|Je lui répondrai ce soir.
subject line|objet (d'un e-mail)|Write a clear {subject line}.|Écris un objet clair.
to look forward to|attendre avec impatience|I {look forward to} hearing from you.|Dans l'attente de votre réponse.
to let someone know|faire savoir, prévenir|Please {let me know} if you need anything else.|Dites-moi si vous avez besoin d'autre chose.
regarding|concernant|I'm writing {regarding} your order.|Je vous écris au sujet de votre commande.
as discussed|comme convenu, comme nous en avons parlé|{As discussed}, here is the new schedule.|Comme convenu, voici le nouveau planning.
at your earliest convenience|dès que possible (formel)|Please call me back {at your earliest convenience}.|Merci de me rappeler dès que possible.
by the end of the day|avant la fin de la journée|I'll send it {by the end of the day}.|Je l'enverrai avant la fin de la journée.
to confirm|confirmer|Could you {confirm} the date?|Pourriez-vous confirmer la date ?
to appreciate|être reconnaissant de|I would {appreciate} your help.|Je vous serais reconnaissant de votre aide.
inconvenience|désagrément|We apologise for the {inconvenience}.|Nous vous prions de nous excuser pour ce désagrément.
to enquire about|se renseigner sur|I'm writing to {enquire about} your training courses.|Je vous écris pour me renseigner sur vos formations.
to be available|être disponible|Would you {be available} on Tuesday?|Seriez-vous disponible mardi ?
reminder|rappel|This is a friendly {reminder} about tomorrow's visit.|Petit rappel au sujet de la visite de demain.
to copy someone in|mettre quelqu'un en copie|I've {copied} my manager {in}.|J'ai mis ma responsable en copie.
kind|aimable|Thank you for your {kind} invitation.|Merci pour votre aimable invitation.
unfortunately|malheureusement|{Unfortunately}, I can't attend on Monday.|Malheureusement, je ne peux pas venir lundi.`,
  },
  {
    id: "es-trabajo",
    code: "es",
    title: "Travail et informatique",
    lead: "La vie d'une équipe, un entretien, un bug à expliquer.",
    level: "B1",
    words: `
la entrevista|l'entretien|Mañana tengo {una entrevista} de trabajo.|Demain, j'ai un entretien d'embauche.
el puesto|le poste|{El puesto} es a tiempo completo.|Le poste est à temps plein.
el sueldo|le salaire|{El sueldo} no es muy alto.|Le salaire n'est pas très élevé.
el contrato|le contrat|Todavía no he firmado {el contrato}.|Je n'ai pas encore signé le contrat.
las prácticas|le stage|Hago {las prácticas} en una empresa pequeña.|Je fais mon stage dans une petite entreprise.
el equipo|l'équipe|{El equipo} se reúne cada lunes.|L'équipe se réunit chaque lundi.
el plazo|le délai|{El plazo} termina el viernes.|Le délai se termine vendredi.
la tarea|la tâche|{La tarea} es más larga de lo previsto.|La tâche est plus longue que prévu.
el informe|le rapport|Envié {el informe} ayer por la tarde.|J'ai envoyé le rapport hier après-midi.
el cliente|le client|{El cliente} está contento con el resultado.|Le client est content du résultat.
el archivo|le fichier|No encuentro {el archivo} de la reunión.|Je ne trouve pas le fichier de la réunion.
la contraseña|le mot de passe|He olvidado {la contraseña}.|J'ai oublié le mot de passe.
la pantalla|l'écran|{La pantalla} se ha quedado negra.|L'écran est devenu noir.
la red|le réseau|Hoy {la red} va muy lenta.|Aujourd'hui, le réseau est très lent.
el fallo|la panne, le défaut|Hemos encontrado {el fallo} esta mañana.|Nous avons trouvé le défaut ce matin.
el servidor|le serveur|{El servidor} no responde.|Le serveur ne répond pas.
la base de datos|la base de données|{La base de datos} está en otro servidor.|La base de données est sur un autre serveur.
descargar|télécharger|Hay que {descargar} la última versión.|Il faut télécharger la dernière version.
guardar|enregistrer, ranger|No olvides {guardar} los cambios.|N'oublie pas d'enregistrer les modifications.
borrar|effacer, supprimer|Voy a {borrar} los archivos viejos.|Je vais supprimer les anciens fichiers.
arreglar|réparer, corriger|¿Puedes {arreglar} el error hoy?|Peux-tu corriger l'erreur aujourd'hui ?
probar|essayer, tester|Vamos a {probar} la nueva función.|Nous allons tester la nouvelle fonction.
funcionar|fonctionner|El botón ya vuelve a {funcionar}.|Le bouton fonctionne de nouveau.
el desarrollador|le développeur|{El desarrollador} explica su código.|Le développeur explique son code.`,
  },
  {
    id: "es-vida",
    code: "es",
    title: "La vie de tous les jours, niveau B1",
    lead: "Opinions, sentiments et imprévus, après les premiers paquets.",
    level: "B1",
    words: `
el sueño|le rêve, le sommeil|Tengo {sueño}, me voy a la cama.|J'ai sommeil, je vais au lit.
la cita|le rendez-vous|Tengo {cita} con el dentista el jueves.|J'ai rendez-vous chez le dentiste jeudi.
el vecino|le voisin|{El vecino} toca la trompeta.|Le voisin joue de la trompette.
el barrio|le quartier|Es {un barrio} muy animado.|C'est un quartier très animé.
la avería|la panne|El coche tiene {una avería}.|La voiture est en panne.
mudarse|déménager|Vamos a {mudarnos} en septiembre.|Nous allons déménager en septembre.
quedarse|rester|Prefiero {quedarme} en casa.|Je préfère rester à la maison.
quejarse|se plaindre|No sirve de nada {quejarse}.|Cela ne sert à rien de se plaindre.
darse cuenta|se rendre compte|No {me di cuenta} de la hora.|Je ne me suis pas rendu compte de l'heure.
echar de menos|regretter l'absence de|{Echo de menos} a mis amigos.|Mes amis me manquent.
ponerse nervioso|s'énerver, devenir nerveux|Siempre {me pongo nervioso} antes de un examen.|Je deviens toujours nerveux avant un examen.
tener ganas de|avoir envie de|{Tengo ganas de} ver el mar.|J'ai envie de voir la mer.
estar de acuerdo|être d'accord|No {estoy de acuerdo} contigo.|Je ne suis pas d'accord avec toi.
dejar|laisser, prêter|¿Me puedes {dejar} un bolígrafo?|Tu peux me prêter un stylo ?
intentar|essayer de|Voy a {intentar} llegar a tiempo.|Je vais essayer d'arriver à l'heure.
sin embargo|cependant|Es caro; {sin embargo}, merece la pena.|C'est cher ; cependant, cela vaut la peine.
además|de plus|Es barato y, {además}, está cerca.|C'est bon marché et, de plus, c'est près d'ici.
de repente|soudain|{De repente} se apagó la luz.|Soudain, la lumière s'est éteinte.
a menudo|souvent|Vamos {a menudo} al teatro.|Nous allons souvent au théâtre.
la mayoría|la plupart|{La mayoría} de mis amigos trabaja.|La plupart de mes amis travaillent.
el consejo|le conseil|Gracias por {el consejo}.|Merci pour le conseil.
orgulloso|fier|Estoy {orgulloso} de mi trabajo.|Je suis fier de mon travail.
enfadado|fâché|¿Estás {enfadado} conmigo?|Tu es fâché contre moi ?
aburrido|ennuyeux, qui s'ennuie|La película es muy {aburrida}.|Le film est très ennuyeux.`,
  },
  {
    id: "de-arbeit",
    code: "de",
    title: "Travail et informatique",
    lead: "La vie d'une équipe, une candidature, un bug à expliquer.",
    level: "B1",
    words: `
die Bewerbung|la candidature|Ich habe {die Bewerbung} gestern abgeschickt.|J'ai envoyé la candidature hier.
das Vorstellungsgespräch|l'entretien d'embauche|{Das Vorstellungsgespräch} dauert eine Stunde.|L'entretien dure une heure.
die Stelle|le poste|{Die Stelle} ist noch frei.|Le poste est encore libre.
das Gehalt|le salaire|{Das Gehalt} kommt am Ende des Monats.|Le salaire arrive à la fin du mois.
der Vertrag|le contrat|{Der Vertrag} läuft zwei Jahre.|Le contrat dure deux ans.
das Praktikum|le stage|{Das Praktikum} beginnt im März.|Le stage commence en mars.
die Ausbildung|la formation, l'apprentissage|{Die Ausbildung} dauert drei Jahre.|La formation dure trois ans.
die Abteilung|le service, le département|{Die Abteilung} hat zwanzig Mitarbeiter.|Le service a vingt employés.
der Mitarbeiter|l'employé, le collaborateur|{Der Mitarbeiter} ist heute krank.|L'employé est malade aujourd'hui.
die Aufgabe|la tâche, l'exercice|{Die Aufgabe} ist fast fertig.|La tâche est presque terminée.
die Frist|le délai|{Die Frist} endet am Freitag.|Le délai se termine vendredi.
der Kunde|le client|{Der Kunde} wartet auf eine Antwort.|Le client attend une réponse.
der Fehler|l'erreur|{Der Fehler} liegt in der Datenbank.|L'erreur se trouve dans la base de données.
die Datei|le fichier|{Die Datei} ist zu groß für eine E-Mail.|Le fichier est trop gros pour un e-mail.
das Passwort|le mot de passe|{Das Passwort} ist abgelaufen.|Le mot de passe a expiré.
der Bildschirm|l'écran|{Der Bildschirm} bleibt schwarz.|L'écran reste noir.
das Netzwerk|le réseau|{Das Netzwerk} ist heute langsam.|Le réseau est lent aujourd'hui.
die Datenbank|la base de données|{Die Datenbank} läuft auf einem anderen Server.|La base de données tourne sur un autre serveur.
herunterladen|télécharger|Du musst die neue Version {herunterladen}.|Tu dois télécharger la nouvelle version.
speichern|enregistrer|Vergiss nicht, die Änderungen zu {speichern}.|N'oublie pas d'enregistrer les modifications.
löschen|supprimer, effacer|Darf ich die alten Dateien {löschen}?|Puis-je supprimer les anciens fichiers ?
beheben|corriger, réparer|Wir müssen den Fehler heute {beheben}.|Nous devons corriger l'erreur aujourd'hui.
entwickeln|développer|Wir {entwickeln} eine App für Ärzte.|Nous développons une application pour les médecins.
die Anforderung|l'exigence|{Die Anforderung} ist nicht klar.|L'exigence n'est pas claire.`,
  },
  {
    id: "de-alltag",
    code: "de",
    title: "La vie de tous les jours, niveau B1",
    lead: "Opinions, sentiments et imprévus, après les premiers paquets.",
    level: "B1",
    words: `
die Meinung|l'avis, l'opinion|{Meiner Meinung} nach ist das zu teuer.|À mon avis, c'est trop cher.
der Nachbar|le voisin|{Der Nachbar} spielt Trompete.|Le voisin joue de la trompette.
die Verspätung|le retard|Der Zug hat zehn Minuten {Verspätung}.|Le train a dix minutes de retard.
der Unterschied|la différence|Ich sehe keinen {Unterschied}.|Je ne vois pas de différence.
die Erfahrung|l'expérience|{Die Erfahrung} hat mir viel gebracht.|L'expérience m'a beaucoup apporté.
die Entscheidung|la décision|{Die Entscheidung} war nicht leicht.|La décision n'a pas été facile.
die Gelegenheit|l'occasion|Das ist eine gute {Gelegenheit}.|C'est une bonne occasion.
sich freuen auf|se réjouir (à l'avance) de|Ich {freue mich auf} das Wochenende.|Je me réjouis du week-end à venir.
sich gewöhnen an|s'habituer à|Man {gewöhnt sich an} alles.|On s'habitue à tout.
sich erinnern an|se souvenir de|Ich {erinnere mich an} den Sommer.|Je me souviens de l'été.
sich beeilen|se dépêcher|Wir müssen {uns beeilen}.|Nous devons nous dépêcher.
umziehen|déménager|Wir wollen im Herbst {umziehen}.|Nous voulons déménager à l'automne.
vorschlagen|proposer|Ich möchte etwas anderes {vorschlagen}.|Je voudrais proposer autre chose.
versuchen|essayer|Ich {versuche}, pünktlich zu sein.|J'essaie d'être à l'heure.
überraschen|surprendre|Das Ergebnis {überrascht} mich nicht.|Le résultat ne me surprend pas.
trotzdem|malgré tout|Es regnet, aber wir gehen {trotzdem} raus.|Il pleut, mais nous sortons malgré tout.
außerdem|de plus|Es ist günstig und {außerdem} in der Nähe.|C'est bon marché et, de plus, tout près.
plötzlich|soudain|{Plötzlich} ging das Licht aus.|Soudain, la lumière s'est éteinte.
oft|souvent|Wir gehen {oft} ins Theater.|Nous allons souvent au théâtre.
ungefähr|environ|Es dauert {ungefähr} eine Stunde.|Cela dure environ une heure.
zufrieden|satisfait|Ich bin mit dem Ergebnis {zufrieden}.|Je suis satisfait du résultat.
stolz|fier|Sie ist {stolz} auf ihre Arbeit.|Elle est fière de son travail.
langweilig|ennuyeux|Der Film war {langweilig}.|Le film était ennuyeux.
verantwortlich|responsable|Wer ist dafür {verantwortlich}?|Qui en est responsable ?`,
  },
];
