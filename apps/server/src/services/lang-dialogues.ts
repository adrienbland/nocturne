/**
 * Role plays that need no language model: the other person's lines are written, the learner says
 * theirs from a French cue, then compares with one good way to say it.
 *   # id|level|title|the scene
 *   < what the other person says|French
 *   > what to say, in French|a good answer; another one
 */
export const DIALOGUES: Record<string, string> = {
  en: `
# standup|B1|Point quotidien|Neuf heures et quart, devant le tableau de l'équipe. Ta responsable t'écoute.
< Good morning! Who wants to go first?|Bonjour ! Qui veut commencer ?
> Dis que tu peux commencer.|I can go first.; I'll start.
< Great. What did you do yesterday?|Très bien. Qu'as-tu fait hier ?
> Dis que tu as terminé la page de connexion et écrit deux tests.|I finished the login page and wrote two tests.
< Nice. What's the plan for today?|Bien. Et aujourd'hui, c'est quoi le programme ?
> Dis qu'aujourd'hui tu vas travailler sur la recherche.|Today I'm going to work on the search feature.; I'll be working on search today.
< Is anything blocking you?|Quelque chose te bloque ?
> Dis que tu attends un accès à la base de données depuis lundi.|I've been waiting for access to the database since Monday.
< I'll sort that out this morning. Anything else?|Je règle ça ce matin. Autre chose ?
> Demande si quelqu'un peut relire ta pull request.|Could someone review my pull request?; Can somebody review my pull request, please?

# interview|B1|Entretien d'embauche|Une entreprise internationale cherche un développeur débutant.
< Thanks for coming. Could you tell me a bit about yourself?|Merci d'être venu. Pouvez-vous vous présenter en quelques mots ?
> Dis que tu étudies l'informatique et que tu travailles en alternance dans une entreprise.|I'm studying computer science, and I also work for a company as an apprentice.
< Interesting. What are you working on at the moment?|Intéressant. Sur quoi travaillez-vous en ce moment ?
> Dis que tu développes un outil interne pour l'équipe d'assistance.|I'm developing an internal tool for the support team.
< Tell me about a difficult problem you solved.|Parlez-moi d'un problème difficile que vous avez résolu.
> Dis que l'application était trop lente, et que tu as trouvé la cause en mesurant chaque requête.|The application was too slow, and I found the cause by measuring every query.
< What would you say is your main weakness?|Quel est, selon vous, votre principal point faible ?
> Dis que tu as parfois du mal à demander de l'aide, mais que tu fais des progrès.|I sometimes find it hard to ask for help, but I'm getting better at it.
< Do you have any questions for me?|Avez-vous des questions à me poser ?
> Demande à quoi ressemble une journée habituelle dans l'équipe.|What does a typical day look like in the team?

# restaurant|A2|Au restaurant|Tu dînes avec une amie, vous n'avez pas réservé.
< Good evening. Do you have a reservation?|Bonsoir. Avez-vous réservé ?
> Dis que non, et demande une table pour deux.|No, we don't. Could we have a table for two, please?; No. A table for two, please.
< Of course, follow me. Can I get you something to drink?|Bien sûr, suivez-moi. Je vous sers quelque chose à boire ?
> Demande de l'eau et la carte.|Some water, please, and could we see the menu?
< Here you are. Are you ready to order?|Voici. Êtes-vous prêts à commander ?
> Dis que tu voudrais la soupe, et que ton amie est végétarienne.|I'd like the soup, please. My friend is vegetarian.
< No problem, the pasta has no meat. Is everything all right?|Pas de problème, les pâtes sont sans viande. Tout va bien ?
> Dis que c'est délicieux, mais qu'il manque une fourchette.|It's delicious, but we need another fork, please.
< I'll bring one right away. Would you like a dessert?|Je vous en apporte une tout de suite. Voulez-vous un dessert ?
> Refuse poliment et demande l'addition.|No, thank you. Could we have the bill, please?

# support|B1|Appeler l'assistance|Ta connexion internet est coupée depuis ce matin.
< Customer support, how can I help you?|Assistance clients, que puis-je faire pour vous ?
> Dis que ta connexion internet ne marche plus depuis ce matin.|My internet connection hasn't worked since this morning.; My internet has been down since this morning.
< I'm sorry to hear that. Have you restarted the router?|J'en suis désolé. Avez-vous redémarré la box ?
> Dis que tu l'as déjà fait deux fois.|Yes, I've already done it twice.
< I see. What colour is the light on the front?|Je vois. De quelle couleur est le voyant à l'avant ?
> Dis qu'il est rouge et qu'il clignote.|It's red and it's flashing.; It's red and blinking.
< It looks like a problem on our side. A technician can come on Thursday.|Le problème semble venir de chez nous. Un technicien peut passer jeudi.
> Dis que tu travailles à la maison et demande s'il peut venir plus tôt.|I work from home. Could someone come sooner?
< Tomorrow at eight, would that suit you?|Demain à huit heures, cela vous conviendrait ?
> Accepte et demande une confirmation par e-mail.|Yes, that's perfect. Could you send me a confirmation by e-mail?

# airport|A2|À l'aéroport|Ton vol part dans une heure et ta valise est un peu lourde.
< Hello. Can I see your passport, please?|Bonjour. Puis-je voir votre passeport ?
> Donne-le poliment.|Here you are.; Here it is.
< Thank you. How many bags do you have?|Merci. Combien de bagages avez-vous ?
> Dis que tu as une valise et un sac à dos.|I have one suitcase and a backpack.
< Your suitcase is two kilos too heavy, I'm afraid.|Je crains que votre valise ne pèse deux kilos de trop.
> Demande combien tu dois payer.|How much do I have to pay?
< Twenty pounds. Or you can take something out.|Vingt livres. Ou vous pouvez retirer quelque chose.
> Dis que tu vas mettre tes chaussures dans ton sac à dos.|I'll put my shoes in my backpack.
< That's fine now. Your gate is B12.|C'est bon maintenant. Votre porte est la B12.
> Demande à quelle heure commence l'embarquement.|What time does boarding start?; When does boarding start?

# review|B2|Relecture de code|Une collègue a lu ta modification, elle a des questions.
< Hi! I had a look at your changes. Do you have a minute?|Salut ! J'ai regardé tes modifications. Tu as une minute ?
> Dis oui et demande ce qu'elle en a pensé.|Sure. What did you think of them?
< Overall it's good, but this function is quite long.|Dans l'ensemble c'est bien, mais cette fonction est assez longue.
> Reconnais-le et propose de la découper en trois.|You're right. I could split it into three.
< And why did you add a new dependency?|Et pourquoi as-tu ajouté une dépendance ?
> Explique que cela évite d'écrire deux cents lignes de code.|It saves us from writing two hundred lines of code.
< Fair enough. What happens if the file doesn't exist?|D'accord. Que se passe-t-il si le fichier n'existe pas ?
> Avoue que tu n'y avais pas pensé, et dis que tu vas ajouter un test.|I hadn't thought of that. I'll add a test for it.
< Perfect. I'll approve it once that's done.|Parfait. Je l'approuverai une fois que ce sera fait.
> Remercie-la pour sa relecture attentive.|Thanks for the careful review.; Thank you for reviewing it so carefully.
`,
  es: `
# cafeteria|A1|Au café|Un bar à Madrid, le matin.
< Buenos días. ¿Qué desea?|Bonjour. Que désirez-vous ?
> Demande un café au lait, s'il vous plaît.|Un café con leche, por favor.; Quiero un café con leche, por favor.
< ¿Algo para comer?|Quelque chose à manger ?
> Demande s'il y a des croissants.|¿Hay cruasanes?; ¿Tienen cruasanes?
< Sí, son muy buenos.|Oui, ils sont très bons.
> Dis que tu en prends un.|Quiero uno, por favor.; Uno, por favor.
< Muy bien. ¿Es usted francés?|Très bien. Vous êtes français ?
> Dis que oui, et que tu habites à Lyon.|Sí, vivo en Lyon.
< ¡Qué bonito! Aquí tiene.|Que c'est joli ! Voici.
> Remercie et demande combien ça coûte.|Gracias. ¿Cuánto es?; Gracias. ¿Cuánto cuesta?

# hotel|A2|À l'hôtel|Tu arrives tard, et ta réservation est introuvable.
< Buenas noches. ¿En qué puedo ayudarle?|Bonsoir. En quoi puis-je vous aider ?
> Dis que tu as une réservation pour deux nuits.|Tengo una reserva para dos noches.
< No encuentro su nombre. ¿Cuándo hizo la reserva?|Je ne trouve pas votre nom. Quand avez-vous réservé ?
> Dis que tu l'as faite la semaine dernière, sur internet.|La hice la semana pasada, por internet.
< Ah, sí, aquí está. ¿Quiere una habitación tranquila?|Ah oui, la voilà. Voulez-vous une chambre calme ?
> Dis que oui, parce que tu es très fatigué.|Sí, porque estoy muy cansado.; Sí, porque estoy muy cansada.
< Es la habitación doce, en el segundo piso.|C'est la chambre douze, au deuxième étage.
> Demande à quelle heure est le petit déjeuner.|¿A qué hora es el desayuno?
< De siete a diez. ¿Necesita algo más?|De sept à dix heures. Avez-vous besoin d'autre chose ?
> Demande le mot de passe du wifi.|¿Cuál es la contraseña del wifi?; ¿Me puede dar la contraseña del wifi?

# reunion|B1|Point d'équipe|Une petite équipe à Barcelone, le lundi matin.
< Buenos días a todos. ¿Quién empieza?|Bonjour à tous. Qui commence ?
> Dis que tu commences.|Empiezo yo.
< Perfecto. ¿Qué hiciste el viernes?|Parfait. Qu'as-tu fait vendredi ?
> Dis que tu as corrigé l'erreur du formulaire.|Arreglé el error del formulario.; Corregí el error del formulario.
< ¿Y hoy qué vas a hacer?|Et aujourd'hui, que vas-tu faire ?
> Dis que tu vas tester la nouvelle version.|Hoy voy a probar la nueva versión.; Voy a probar la nueva versión.
< ¿Hay algo que te bloquee?|Quelque chose te bloque ?
> Dis que tu as besoin que quelqu'un te donne accès au serveur.|Necesito que alguien me dé acceso al servidor.
< Yo me encargo. ¿Podemos entregarlo el jueves?|Je m'en occupe. Peut-on livrer jeudi ?
> Dis que tu espères que oui, mais que tout dépend des tests.|Espero que sí, pero todo depende de las pruebas.

# medico|B1|Chez le médecin|Tu as mal à la gorge depuis trois jours.
< Buenas tardes. Cuénteme, ¿qué le pasa?|Bonjour. Dites-moi, que vous arrive-t-il ?
> Dis que tu as mal à la gorge depuis trois jours.|Me duele la garganta desde hace tres días.
< ¿Ha tenido fiebre?|Avez-vous eu de la fièvre ?
> Dis que tu en as eu hier soir.|Sí, anoche tuve fiebre.; Tuve fiebre anoche.
< ¿Es alérgico a algún medicamento?|Êtes-vous allergique à un médicament ?
> Dis que non, que tu saches.|No, que yo sepa.
< Tome esto tres veces al día y descanse.|Prenez ceci trois fois par jour et reposez-vous.
> Demande si tu peux aller travailler demain.|¿Puedo ir a trabajar mañana?
< Es mejor que se quede en casa.|Il vaut mieux que vous restiez chez vous.
> Remercie, et demande s'il peut te faire un certificat.|Gracias. ¿Me puede hacer un justificante?
`,
  de: `
# baeckerei|A1|À la boulangerie|Samedi matin, il y a la queue derrière toi.
< Guten Morgen! Was möchten Sie?|Bonjour ! Que désirez-vous ?
> Demande quatre petits pains, s'il vous plaît.|Vier Brötchen, bitte.; Ich möchte vier Brötchen, bitte.
< Gern. Noch etwas?|Volontiers. Autre chose ?
> Dis que tu prends aussi un pain.|Ja, ich nehme auch ein Brot.; Ich nehme auch ein Brot.
< Das helle oder das dunkle?|Le blanc ou le noir ?
> Demande le noir.|Das dunkle, bitte.
< Das macht sechs Euro.|Cela fait six euros.
> Demande si tu peux payer par carte.|Kann ich mit Karte zahlen?; Kann ich mit Karte bezahlen?
< Ja, natürlich. Schönes Wochenende!|Oui, bien sûr. Bon week-end !
> Remercie et souhaite-lui la même chose.|Danke, Ihnen auch!; Danke, gleichfalls!

# bahnhof|A2|À la gare|Ton train vient d'être supprimé.
< Guten Tag, wie kann ich Ihnen helfen?|Bonjour, comment puis-je vous aider ?
> Dis que ton train pour Berlin a été supprimé.|Mein Zug nach Berlin ist ausgefallen.
< Das tut mir leid. Der nächste fährt um 14 Uhr.|J'en suis désolé. Le prochain part à 14 heures.
> Demande si tu dois acheter un nouveau billet.|Muss ich eine neue Fahrkarte kaufen?
< Nein, Ihre Fahrkarte ist noch gültig.|Non, votre billet est encore valable.
> Demande sur quel quai il part.|Von welchem Gleis fährt er ab?; Auf welchem Gleis fährt er ab?
< Von Gleis sieben. Sie müssen in Hannover umsteigen.|Du quai sept. Vous devez changer à Hanovre.
> Demande combien de temps tu as pour changer.|Wie viel Zeit habe ich zum Umsteigen?
< Zwölf Minuten.|Douze minutes.
> Dis que cela suffit et remercie.|Das reicht. Vielen Dank!

# meeting|B1|Point d'équipe|Une petite équipe à Munich, le lundi matin.
< Guten Morgen zusammen. Wer möchte anfangen?|Bonjour à tous. Qui veut commencer ?
> Dis que tu peux commencer.|Ich kann anfangen.
< Schön. Was hast du am Freitag gemacht?|Bien. Qu'as-tu fait vendredi ?
> Dis que tu as corrigé l'erreur dans le formulaire.|Ich habe den Fehler im Formular behoben.
< Und was steht heute an?|Et qu'est-ce qui est prévu aujourd'hui ?
> Dis qu'aujourd'hui tu veux tester la nouvelle version.|Heute will ich die neue Version testen.; Heute möchte ich die neue Version testen.
< Brauchst du dafür Hilfe?|As-tu besoin d'aide pour cela ?
> Dis que oui, parce que tu n'as pas encore accès au serveur.|Ja, weil ich noch keinen Zugang zum Server habe.
< Ich kümmere mich darum. Schaffen wir das bis Donnerstag?|Je m'en occupe. Y arriverons-nous d'ici jeudi ?
> Dis que tu l'espères, si les tests ne posent pas de problème.|Ich hoffe es, wenn die Tests keine Probleme machen.

# bewerbung|B1|Entretien d'embauche|Une entreprise cherche un apprenti développeur.
< Schön, dass Sie da sind. Erzählen Sie bitte etwas über sich.|Ravie que vous soyez là. Parlez-moi un peu de vous.
> Dis que tu étudies l'informatique et que tu travailles en même temps dans une entreprise.|Ich studiere Informatik und arbeite gleichzeitig in einer Firma.
< Warum interessieren Sie sich für unsere Firma?|Pourquoi notre entreprise vous intéresse-t-elle ?
> Dis que tu t'intéresses à leurs projets et que tu voudrais améliorer ton allemand.|Ich interessiere mich für Ihre Projekte und möchte mein Deutsch verbessern.
< Was können Sie besonders gut?|Qu'est-ce que vous faites particulièrement bien ?
> Dis que tu travailles bien en équipe et que tu apprends vite.|Ich arbeite gut im Team und lerne schnell.
< Wann könnten Sie anfangen?|Quand pourriez-vous commencer ?
> Dis que tu pourrais commencer en septembre.|Ich könnte im September anfangen.
< Haben Sie noch Fragen?|Avez-vous encore des questions ?
> Demande si l'on peut travailler parfois à la maison.|Kann man manchmal von zu Hause arbeiten?; Kann man manchmal zu Hause arbeiten?
`,
};
