/** Common words and short texts, without the letters an AZERTY keyboard cannot type (œ, É, «). */

const list = (s: string) => s.trim().split(/\s+/);

export const FR_WORDS = list(`
le la les de des du un une et en est il elle ils elles je tu nous vous on ce se me te sa son ses ma mon mes ta ton tes si ou au aux par pour pas plus que qui quoi dans sur
sous avec sans mais donc car comme tout tous toute toutes bien mal peu trop moins encore toujours jamais souvent parfois alors ainsi aussi autre autres entre vers chez depuis
pendant avant puis ici hier demain matin midi soir nuit jour jours mois an ans heure heures minute temps fois
gel sel selle miel mie mille mise file fille fils fil ligue lisse lime missile glisse sigle demi demie idem dis dise mime ski geler
rue rire dire lire mur dur sud jus jeu jeux feu lieu milieu seul seule sur ruse muse lui lisser rude guide liquide linge huile huit fusil humide sueur fier mieux
rire suis suisse suite fuite sire sera serre guerre fleur soeur leur leurs filleul merle heurt heure
tir titre lettre fuite suite utile utiles usure tissu tulle test tester reste rester site style type types titres titre mettre guitare turc trier triste guetter jeter
yeux style rythme tyran physique
a ai as gare gars mare marque masse salle table sale salade gaz gaze zeste seize treize quatre quart rare race aller aide aider faire fait fais faits affaire
grand grande large lard mari marais salaire maire paris parler partir partie parti pile pire papier appel appeler appris applique apprendre
ordre or odeur oser poser pose porte porter port sport forme former formule force morte mort mots mot moto photo loi loin soi soir voir vois voix
total tomate total route rouge roue rouler sortir sortie sorte magasin maison maisons
zone zoo zut douze onze quinze bizarre
nom non nez note noter notre nature nager neige neuf neuve vent vente vendre venir vient vie ville vin vingt vert verte verre vrai vraie vraiment livre livrer vague valise
navire avis avion avenir avoir savoir pouvoir devoir vouloir ouvrir ouvrier couvrir
bon bonne beau belle bleu blanc blanche bois boire bord bas bras bruit bureau but bus balle banque bateau battre besoin bouche bout
car carte cas cause ceci cela cent centre cercle chaise chambre champ chance changer chanter chaque charge chat chaud chef chemin cher chercher cheval cheveu chien chiffre choisir choix chose
ciel cinq clair classe client code coin colline combien comment commencer comprendre compte compter conduire construire conseil content continuer copie corps couleur couloir
coup cour courir cours court cousin couteau cuisine
exact examen exemple expliquer exercice existe extra taxe texte luxe six dix deux prix paix choix
wagon kiwi watt
abri acheter adresse agir aimer air ajouter ami amis amour ancien animal appareil appartement arbre argent arriver article assez assis attendre attention aucun auteur automne autour
bagage besoin boulanger bouteille branche
bagarre balai
carotte ceinture
danger danser date debout dehors demande demander dent dernier derrière descendre dessin dessiner dessus devant devenir dimanche discuter docteur doigt doigts dormir dos doute
eau effet effort employer endroit enfant enfin ensemble ensuite entendre entier entrer envie environ envoyer espace essayer essence estomac examen
facile faim famille femme ferme fermer fin finir fort fou frais francs froid fromage front fruit
gagner garder gauche genou gens gentil geste goutte grave groupe
habiter herbe histoire hiver homme huit humain
image important impossible information instant jambe jardin jaune jeune joie joli jouer journal juste
lac laisser langue lait lent livre long longue lourd lumière lundi lune
machine main maintenant maman manger manquer manteau marche marcher marron membre mener message mesure midi miroir moderne moitié moment monde montagne monter montre montrer moteur mouvement moyen musique
nombre nouveau nouvelle nuage objet obtenir occuper oiseau ombre ongle orage orange oreille oublier outil
page pain paire papa pardon parent parfait parole passer patient pauvre pays peau peine penser perdre personne petit petite peur phrase pied pierre place plage plaisir plan plante plein pleurer pluie poche poids point poisson pomme pont possible poste poule pousser premier prendre presque pression prier prochain produit profond projet promener proposer propre prouver public puissance
question quitter raconter raison ranger rapide rayon recevoir regarder regard remettre rencontre rendre rentrer repas repos respirer ressembler retour retourner retrouver revenir riche rien rivage robe rond rose
sable sac sage saison salon samedi sang sauter sauver savon science seconde secret sembler semaine sens sentir serpent serrer servir service silence simple soleil solide sombre somme sommeil soupe source sourire souvenir sucre suivre surprise surtout
taille tambour tapis tard tasse tellement tenir terre tirer toit tomber tour tourner tourne train traiter travail travailler traverser trois tromper trouver trou truc
usage usine utiliser vacances vache vaisselle valeur vaste vendredi ventre victoire vider vieux visage visite vite vitesse vivre voici voisin voiture voler volume vouloir voyage vue
café clé clés écran écrans école écrire élève élèves énergie équipe été étoile étude étudier étudiant état éviter idée idées année années journée soirée arrivée entrée durée musée lycée marché passé
réponse répondre répéter réseau résultat réunion réussir réveil début décider découvrir défaut dégager déjà délai départ dépendre dépenser dés désert désordre dessinée développer développeur
génie général géant généreux légume léger liberté métal méthode métier mémoire méthodes numéro opéra papiers pensée période préférer préparer présent président problème procédé qualité quantité récent sécurité séance série société santé téléphone télévision vérité vérifier unité université
après très près exprès succès accès procès père mère frère règle règles système systèmes problèmes modèle modèles matière manière première dernière lumière rivière derrière siècle pièce thème collègue fièvre stratégie élèves mètre bière chère
là voilà déjà à où pièces
ça garçon français façon leçon leçons reçu reçue déçu glaçon commerçant remplaçant
fête tête même mêmes être peut-être forêt fenêtre bête arrêt arrêter intérêt prêt prête tempête enquête honnête rêve rêver extrême crêpe
âge âme pâte pâtes château gâteau bâtiment bâton grâce tâche tâches câble
île dîner boîte maître naître connaître plaît paraître chaîne fraîche
hôtel hôpital côte côté bientôt plutôt tôt drôle rôle contrôle contrôler dépôt impôt diplôme fantôme hôte
août goût goûter coûter brûler sûr sûre flûte croûte mûr bûche
naïf maïs égoïste héroïne noël canoë ambiguë mosaïque archaïque
`).filter((w, i, a) => a.indexOf(w) === i);

export const EN_WORDS = list(`
the be to of and a in that have it for not on with he as you do at this but his by from they we say her she or an will my one all would there their what so up out if about who get
which go me when make can like time no just him know take people into year your good some could them see other than then now look only come its over think also back after use two how our
work first well way even new want because any these give day most us are is was were been has had did said each tell does set three small large end put home read hand port spell add land
here must big high such follow act why ask men change went light kind off need house picture try again animal point mother world near build self earth father head stand own page should
country found answer school grow study still learn plant cover food sun four between state keep eye never last let thought city tree cross farm hard start might story saw far sea draw left
late run while press close night real life few north open seem together next white children begin got walk example ease paper group always music those both mark often letter until mile river
car feet care second book carry took science eat room friend began idea fish mountain stop once base hear horse cut sure watch color face wood main enough plain girl usual young ready above
ever red list though feel talk bird soon body dog family direct leave song measure door product black short number class wind question happen complete ship area half rock order fire south
problem piece told knew pass since top whole king space heard best hour better true during hundred five remember step early hold west ground interest reach fast listen six table travel less
morning ten simple several toward war lay against pattern slow center love person money serve appear road map rain rule govern pull cold notice voice unit power town fine certain fly fall
lead cry dark machine note wait plan figure star box noun field rest correct able pound done beauty drive stood contain front teach week final gave green quick develop ocean warm free
minute strong special mind behind clear tail produce fact street inch multiply nothing course stay wheel full force blue object decide surface deep moon island foot system busy test record
boat common gold possible plane age dry wonder laugh thousand ago ran check game shape hot miss brought heat tire bring yes distant fill east paint language among
team meeting project server deploy branch merge review feature release update network storage password screen keyboard function string value return class method object array index loop
customer deadline schedule email office manager budget report client contract training career skill interview company market price
`).filter((w, i, a) => a.indexOf(w) === i);

export const FR_SENTENCES = [
  "Le train arrive en gare avec dix minutes de retard.",
  "Elle range ses livres sur la grande table du salon.",
  "Nous avons marché longtemps avant de trouver un café ouvert.",
  "Il faut relire son travail une fois avant de le rendre.",
  "Le chat dort près de la fenêtre dès que le soleil se montre.",
  "Demain, je me lève tôt pour éviter la foule du matin.",
  "La réunion commence à neuf heures et finit rarement à l'heure.",
  "On apprend plus vite en faisant peu, mais tous les jours.",
  "Le vieux pont de pierre traverse la rivière depuis trois siècles.",
  "Pose les mains sur le clavier et garde les yeux sur l'écran.",
  "Personne ne savait où il avait caché la clé du jardin.",
  "Un bon outil se fait oublier dès qu'on commence à s'en servir.",
  "La pluie a cessé juste au moment où nous sortions.",
  "Il a appris à cuisiner en regardant sa grand-mère.",
  "Cette erreur vient d'une variable qui n'a jamais été initialisée.",
  "Le serveur redémarre tout seul après une coupure de courant.",
  "Prends le temps de lire le message d'erreur avant de chercher ailleurs.",
  "Les feuilles tombent plus tôt cette année à cause de la chaleur.",
  "Elle a gardé la même équipe pendant tout le projet.",
  "Un test qui échoue raconte quelque chose, il suffit de l'écouter.",
  "Le marché du samedi sent le pain chaud et les oranges.",
  "Nous partirons dès que tout le monde sera prêt.",
  "Je préfère une réponse courte et juste à un long discours.",
  "La lune éclairait assez la route pour marcher sans lampe.",
  "Son bureau est toujours en ordre, même la veille des examens.",
  "Il reste deux places dans la voiture, qui veut venir ?",
  "Le film était un peu long, mais la fin valait le détour.",
  "Chaque soir, il note trois choses qui se sont bien passées.",
  "Les vagues effacent les traces de pas en quelques secondes.",
  "Avant de changer le code, écris ce que tu attends de lui.",
  "Le voisin répare des vélos dans son garage le dimanche.",
  "Rien ne sert d'aller vite si l'on doit tout recommencer.",
  "Elle parle trois langues et rêve parfois dans une quatrième.",
  "Le café a refroidi pendant que nous cherchions la bonne réponse.",
  "Une copie de secours n'existe vraiment que si on l'a déjà restaurée.",
  "La bibliothèque ferme à dix-neuf heures pendant l'été.",
];

export const EN_SENTENCES = [
  "The first train leaves before the sun comes up.",
  "She keeps a small notebook in the pocket of her coat.",
  "We should talk about the schedule before the end of the week.",
  "A good tool gets out of your way when you start using it.",
  "He read the error message twice and found the answer in it.",
  "The river was so clear that you could count the stones.",
  "Please send me the report once the numbers have been checked.",
  "They built the house themselves over three long summers.",
  "Nobody noticed that the clock had stopped the night before.",
  "Small steps every day will take you further than one big effort.",
  "The team agreed to move the release to next Tuesday.",
  "I left my umbrella on the bus, and of course it rained.",
  "Write the test first, then make it pass, then clean up.",
  "The old bridge has carried travellers for three hundred years.",
  "Could you explain that part again, a little more slowly?",
  "Her office looks over the harbour and the ships at anchor.",
  "It took us an hour to find a place that was still open.",
  "The server restarted on its own after the power came back.",
  "Keep your eyes on the screen and trust your fingers.",
  "We learned more from the failure than from the success.",
  "The bakery on the corner opens long before anyone is awake.",
  "If the plan is not clear, ask before you begin.",
  "He plays the piano badly, but with great pleasure.",
  "The last chapter answers a question you forgot you had.",
  "A backup only counts once you have restored it.",
  "The meeting was short because everyone had read the notes.",
  "Fog covered the road, and the whole village went quiet.",
  "She changed one line of code and fixed three problems.",
  "There is a quiet table at the back if you need to work.",
  "The best time to ask is before the work has started.",
];
