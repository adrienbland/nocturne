/**
 * English grammar, explained in French. Format read by lang-content.ts:
 *   # id|level|title|what it is for
 *   > a paragraph (*words in the language* between stars)
 *   + a | row | of a table (the first one is its heading)
 *   * example|French
 *   ? sentence with ___|right; wrong; wrong|why            choose
 *   _ sentence with ___ (hint)|accepted; accepted; !trap|why   write (a trap is a real mistake, even one letter away)
 *   ~ Sentence to put in order.|other right order|French
 */
export const EN_GRAMMAR = String.raw`
# be-have|A1|Be et have|Se présenter, dire son âge, ce que l'on a
> *Be* veut dire être, *have* veut dire avoir. Les deux sont irréguliers et reviennent partout.
+ | be | have
+ I | am | have
+ you, we, they | are | have
+ he, she, it | is | has
> L'âge, la faim, le froid, la peur se disent avec *be*, jamais avec *have* : *I am twenty*, *she is hungry*, *we are cold*.
* I'm a student and I'm nineteen.|Je suis étudiant et j'ai dix-neuf ans.
* She has two brothers.|Elle a deux frères.
* They aren't ready.|Ils ne sont pas prêts.
? My sister ___ twenty-four years old.|is; has; are|L'âge se dit avec be, et sister demande is.
? We ___ very hungry. Let's eat!|are; have; has|Avoir faim : to be hungry.
? He ___ a new computer.|has; have; is|Avoir (posséder) : have, qui devient has avec he.
_ I ___ not at home today. (be)|am|I am : je suis.
_ Paul and Emma ___ from Canada. (be)|are|Deux personnes, donc they are.
_ This flat ___ three rooms. (have)|has|This flat = it, donc has.
~ Are you tired this morning?||Es-tu fatigué ce matin ?
~ She is afraid of dogs.||Elle a peur des chiens.

# present-simple|A1|Présent simple|Parler de ses habitudes et de ce qui est toujours vrai
> Le verbe garde sa forme de base, sauf avec *he*, *she*, *it* où il prend un *s* : *I work*, *she works*.
> Après *o*, *s*, *sh*, *ch*, *x*, on ajoute *es* : *goes*, *watches*. Une consonne suivie de *y* donne *ies* : *study*, *studies*.
> Pour nier ou demander, on ajoute *do* ou *does*, et le verbe perd son *s*.
+ Phrase | Négation | Question
+ I work | I don't work | Do you work?
+ She works | She doesn't work | Does she work?
* He plays football on Sundays.|Il joue au football le dimanche.
* I don't like coffee.|Je n'aime pas le café.
* Does your brother live here?|Est-ce que ton frère habite ici ?
? My mother ___ in a hospital.|works; work; working|My mother = she, donc un s.
? ___ they speak English?|Do; Does; Are|They demande do.
? He ___ understand the question.|doesn't; don't; isn't|He demande doesn't, puis le verbe sans s.
_ She ___ to bed at eleven. (go)|goes; !go|Go prend es avec she.
_ My friend ___ German at school. (study)|studies; !studys; !study|Consonne + y devient ies.
_ They ___ the bus every day. (take)|take; !takes|They : pas de s.
~ I don't drink milk in the morning.|In the morning I don't drink milk.|Je ne bois pas de lait le matin.
~ Where does your sister work?||Où travaille ta sœur ?

# articles|A1|A, an, the, ou rien|Choisir le petit mot devant le nom
> *A* introduit une chose parmi d'autres. *An* le remplace devant un son de voyelle : *an apple*, *an hour* (le *h* est muet), mais *a university* (on entend « you »).
> *The* désigne une chose précise, que l'on connaît déjà.
> En général, sans article : *I like music*, *dogs are friendly*. C'est la grande différence avec le français.
> Un métier prend toujours *a* : *she is a nurse*.
* There's a cat in the garden. The cat is black.|Il y a un chat dans le jardin. Le chat est noir.
* I love chocolate.|J'adore le chocolat.
* My father is an engineer.|Mon père est ingénieur.
? She is ___ teacher.|a; the; (rien)|Un métier prend a.
? I like ___ music very much.|(rien); the; a|La musique en général : pas d'article.
? We waited for ___ hour.|an; a; the|Le h de hour est muet, on entend une voyelle.
? He studies at ___ university in Leeds.|a; an; (rien)|On entend « you », une consonne : a university.
_ Can you close ___ door, please?|the|Une porte précise, celle de la pièce.
_ I need ___ umbrella, it's raining.|an|N'importe quel parapluie, et un son de voyelle : an.
? ___ life is short.|(Rien); The; A|La vie en général : Life is short.
~ There is a problem with the computer.||Il y a un problème avec l'ordinateur.

# present-continuous|A2|Présent simple ou be + -ing|Distinguer l'habitude de ce qui se passe maintenant
> *Be* + verbe en *-ing* : l'action est en cours, ou provisoire. *I'm working from home this week.*
> Présent simple : habitude ou vérité. *I work from home on Fridays.*
> Certains verbes ne se mettent presque jamais en *-ing* : *know, want, like, need, understand, believe, belong*.
> Orthographe : *make*, *making* ; *run*, *running* ; *lie*, *lying*.
* Quiet, the baby is sleeping.|Silence, le bébé dort.
* She usually drives, but today she's walking.|D'habitude elle conduit, mais aujourd'hui elle marche.
* I know the answer.|Je connais la réponse.
? Look! It ___.|is raining; rains; rain|Look! : cela se passe sous nos yeux.
? I ___ what you mean.|understand; am understanding; understanding|Understand ne se met pas en -ing.
? We ___ to the gym twice a week.|go; are going; going|Twice a week : une habitude.
_ Be quiet, I ___ to the radio. (listen)|am listening; 'm listening; !listen|En ce moment : be + -ing.
_ Water ___ at 100 degrees. (boil)|boils; !is boiling; !boil|Une vérité générale : présent simple.
_ She ___ in the lake right now. (swim)|is swimming; 's swimming; !is swiming|Swim double son m : swimming.
~ What are you doing tonight?||Que fais-tu ce soir ?
~ He is staying with friends this month.|This month he is staying with friends.|Il loge chez des amis ce mois-ci.

# past-simple|A2|Le prétérit|Raconter ce qui est fini
> Verbes réguliers : on ajoute *-ed*. *I worked*, *we stopped*, *she tried*. La forme est la même à toutes les personnes.
> Verbes irréguliers : une forme à apprendre. *go*, *went* ; *see*, *saw* ; *buy*, *bought*.
> Négation et question : *did* porte le passé, le verbe revient à sa forme de base. *I didn't see*, *Did you go?*
> *Be* fait exception : *was* (I, he, she, it), *were* (you, we, they), sans *did*.
* We watched a film last night.|Nous avons regardé un film hier soir.
* Did you sleep well?|As-tu bien dormi ?
* The shops weren't open.|Les magasins n'étaient pas ouverts.
? They ___ home at midnight.|came; come; comed|Come est irrégulier : came.
? I didn't ___ your message.|see; saw; seen|Après didn't, la forme de base.
? Where ___ you yesterday?|were; was; did|You were.
_ She ___ a new bike last week. (buy)|bought|Buy, bought, bought.
_ The train ___ at six this morning. (leave)|left|Leave, left, left.
_ We ___ the car near the beach. (stop)|stopped; !stoped|Une voyelle puis une consonne : on double le p.
_ ___ he call you yesterday?|Did|La question au prétérit commence par did.
~ I didn't have time to eat.||Je n'ai pas eu le temps de manger.

# comparatives|A2|Comparer|Plus, moins, aussi, le plus
> Adjectif court : *-er* et *the -est*. *Cheap, cheaper, the cheapest*. *Big* double sa consonne : *bigger*. *Easy* donne *easier*.
> Adjectif long : *more* et *the most*. *More expensive, the most expensive*.
> Irréguliers : *good, better, the best* ; *bad, worse, the worst* ; *far, further, the furthest*.
> Que se dit *than*. Aussi... que : *as... as*. Moins : *less... than*, ou plus souvent *not as... as*.
* This laptop is lighter than mine.|Cet ordinateur est plus léger que le mien.
* It isn't as cold as yesterday.|Il ne fait pas aussi froid qu'hier.
* That was the best meal of the trip.|C'était le meilleur repas du voyage.
? Trains are ___ than buses.|faster; more fast; fastest|Fast est court : faster.
? This is ___ book I know.|the most interesting; the interestingest; more interesting|Adjectif long au superlatif : the most.
? My room is bigger ___ yours.|than; that; as|Après un comparatif : than.
_ Your idea is ___ than mine. (good)|better|Good, better, the best.
_ Today is the ___ day of the year. (hot)|hottest; !hotest|Hot double son t.
_ The second exercise was ___ than the first. (easy)|easier; !more easy|Le y devient i : easier.
? He isn't as tall ___ his brother.|as; than; that|Not as... as.
~ English is easier than I thought.||L'anglais est plus facile que je ne le pensais.

# quantity|A2|Some, any, much, many|Parler d'une quantité
> Compter ou ne pas compter, tout est là. *Apple* se compte (*many apples*), *water*, *money*, *time*, *advice*, *information* ne se comptent pas (*much water*), et n'ont jamais de pluriel.
> *Some* : phrase affirmative, ou question où l'on propose. *Any* : négation et vraie question.
> *A few* avec ce qui se compte, *a little* avec le reste. *A lot of* va avec tout.
* There isn't any milk left.|Il ne reste pas de lait.
* How much time do we have?|Combien de temps avons-nous ?
* Would you like some tea?|Voudriez-vous du thé ?
? How ___ people work here?|many; much; any|People se compte (c'est un pluriel) : many.
? I don't have ___ money on me.|much; many; a few|Money ne se compte pas en anglais.
? She gave me ___ good advice.|some; an; many|Advice ne se compte pas : jamais an, jamais de s.
? We have a ___ minutes before the film.|few; little; much|Minutes se compte : a few.
_ There aren't ___ eggs in the fridge.|any; many; enough|Négation : any (aucun), ou many (pas beaucoup).
? I have ___ of work this week.|a lot; much; many|A lot of va avec tout.
? Can you give me ___ information?|some; an; informations|Information ne se compte pas et ne prend pas de s.
~ How many languages do you speak?||Combien de langues parles-tu ?

# prepositions|A2|In, on, at|Dire quand et où
> Du plus large au plus précis : *in*, puis *on*, puis *at*.
+ | in | on | at
+ Temps | mois, année, saison : in May | jour, date : on Monday | heure : at six
+ Lieu | dans un espace : in the kitchen | sur une surface : on the wall | un point : at the station
> À retenir : *in the morning*, mais *at night* ; *at home*, *at work* ; *on the bus*, *on the train*, mais *in the car*.
> *To* marque le déplacement : *go to work*. On dit *arrive at the station*, *arrive in Paris*, jamais *arrive to*.
* I was born in 2004, on the third of March.|Je suis né en 2004, le trois mars.
* See you at the bus stop at noon.|On se voit à l'arrêt de bus à midi.
? The meeting is ___ Thursday.|on; in; at|Un jour : on.
? We always go skiing ___ winter.|in; on; at|Une saison : in.
? I'm ___ work until five.|at; in; to|Au travail : at work.
_ The film starts ___ half past eight.|at|Une heure : at.
_ There's a nice picture ___ the wall.|on|Sur une surface : on.
? They arrived ___ London last night.|in; to; at|Une ville : arrive in.
? She reads ___ the bus.|on; in; at|Les transports en commun : on the bus.
~ I work better in the morning.|In the morning I work better.|Je travaille mieux le matin.

# present-perfect|B1|Present perfect ou prétérit|Relier le passé au présent
> *Have* + participe passé. Le moment n'est pas dit, ou la période n'est pas finie : c'est le résultat maintenant qui compte. *I've lost my keys* (je ne les ai toujours pas).
> Dès qu'un moment fini est donné (*yesterday, last week, in 2019, two days ago*), il faut le prétérit : *I lost my keys yesterday*.
> « Depuis » : *since* devant un point de départ, *for* devant une durée. *I have lived here for ten years* se traduit par un présent français.
> Mots qui l'appellent : *ever, never, already, yet, just, so far*.
* Have you ever been to Japan?|Es-tu déjà allé au Japon ?
* She has worked here since March.|Elle travaille ici depuis mars.
* I haven't finished yet.|Je n'ai pas encore fini.
? I ___ him last Tuesday.|met; have met; meet|Last Tuesday est fini et daté : prétérit.
? We ___ in this house since 2015.|have lived; live; lived|Since + cela dure encore : present perfect.
? They've been married ___ twelve years.|for; since; during|Une durée : for.
_ I have never ___ sushi. (eat)|eaten; !ate|Have + participe passé : eat, ate, eaten.
_ She ___ her job two months ago. (change)|changed; !has changed|Ago impose le prétérit.
_ He hasn't answered ___. (encore)|yet|Pas encore : not... yet, en fin de phrase.
? ___ you seen my glasses?|Have; Did; Are|Seen est un participe : have.
~ I have known her for a long time.|For a long time I have known her.|Je la connais depuis longtemps.

# modals|B1|Can, must, should, may|Pouvoir, devoir, conseiller, supposer
> Un modal ne prend jamais de *s*, et le verbe qui suit n'a pas de *to* : *she can swim*, *you should go*.
+ Sens | Forme
+ capacité, permission | can (passé : could, be able to)
+ obligation | must, have to (passé : had to)
+ interdiction | mustn't, can't
+ pas d'obligation | don't have to
+ conseil | should
+ possibilité | may, might, could
+ presque certain | must, can't
> Le piège : *you mustn't* interdit, *you don't have to* dit seulement que ce n'est pas nécessaire.
* You don't have to come if you're busy.|Tu n'es pas obligé de venir si tu es occupé.
* She must be tired after that trip.|Elle doit être fatiguée après ce voyage.
* It might rain later.|Il se peut qu'il pleuve plus tard.
? You ___ smoke in here, it's forbidden.|mustn't; don't have to; shouldn't have|Interdiction : mustn't.
? It's Sunday, we ___ get up early.|don't have to; mustn't; can't|Pas nécessaire : don't have to.
? You look ill. You ___ see a doctor.|should; may; would|Un conseil : should.
_ Yesterday I ___ to work late. (obligation)|had; !must; !have|Must n'a pas de passé : had to.
? He ___ be at home, the lights are off.|can't; mustn't; doesn't have to|Presque sûr que non : can't be.
? She can ___ three languages.|speak; speaks; to speak|Après un modal, la forme de base sans to.
? I'm not sure, but I ___ be late.|might; must; can|Une simple possibilité : might.
~ You should ask for help sooner.||Tu devrais demander de l'aide plus tôt.

# future|B1|Parler de l'avenir|Will, going to, ou présent en -ing
> *Will* : décision prise à l'instant, promesse, prévision. *I'll call you back.*
> *Be going to* : intention déjà prise, ou ce que des signes annoncent. *Look at those clouds, it's going to rain.*
> Présent en *-ing* : rendez-vous fixé. *I'm seeing the dentist on Friday.*
> Présent simple : horaire officiel. *The train leaves at nine.*
> Après *when, if, as soon as, until, before, after*, jamais de *will* : *I'll tell you when I know*.
* The phone's ringing. I'll get it!|Le téléphone sonne. J'y vais !
* We're going to move next year.|Nous allons déménager l'an prochain.
? I'll write to you when I ___ there.|get; will get; am going to get|Après when, le présent.
? Careful! You ___ drop those plates.|'re going to; will; drop|On le voit arriver : going to.
? "I'm cold." "I ___ the window."|'ll close; 'm going to closing; close|Décision prise à l'instant : will.
? She ___ her boss at ten tomorrow, it's in her diary.|is meeting; will met; meeting|Rendez-vous fixé : présent en -ing.
_ If it ___ tomorrow, we'll stay in. (rain)|rains; !will rain; !rain|Après if, le présent.
_ I promise I ___ tell anyone. (négation de will)|won't; will not|Une promesse : won't.
? The flight ___ at 7.40, says the ticket.|leaves; is going to left; leave|Un horaire : présent simple.
~ What are you going to do after school?||Que vas-tu faire après l'école ?

# conditionals|B1|If : réel ou imaginaire|Dire ce qui se passerait
> Possible : *if* + présent, puis *will*. *If you hurry, you'll catch the train.*
> Imaginaire : *if* + prétérit, puis *would*. *If I had more time, I would learn the piano.* Ce prétérit ne parle pas du passé.
> Avec *be*, on écrit *were* à toutes les personnes dans un style soigné : *if I were you*.
> *Unless* veut dire « sauf si » : *unless you hurry*.
* If I were you, I'd say sorry.|À ta place, je m'excuserais.
* We'll be late unless we leave now.|Nous serons en retard si nous ne partons pas maintenant.
? If I ___ rich, I would travel a lot.|were; am; would be|Imaginaire : prétérit après if.
? If you ___ this button, the light goes on.|press; pressed; will press|Un fait : présent.
? She would help us if she ___ time.|had; has; would have|Would dans l'autre moitié : prétérit après if.
_ If they ask me, I ___ yes. (say, futur)|will say; 'll say; !would say|If + présent, puis will.
_ What ___ you do if you lost your job? (imaginaire)|would|If + lost : would.
? ___ you study, you won't pass.|Unless; If; Whether|Sauf si tu étudies : unless.
_ If I ___ his number, I would call him. (know)|knew; !know|Imaginaire : prétérit.
~ If it were cheaper, I would buy it.|I would buy it if it were cheaper.|Si c'était moins cher, je l'achèterais.

# relatives|B1|Who, which, that, whose|Relier deux phrases
> *Who* pour une personne, *which* pour une chose, *that* pour les deux quand la proposition est indispensable au sens.
> Quand le relatif est complément, on peut le retirer : *the film (that) we saw*. C'est même le plus courant.
> *Whose* marque la possession : *the man whose car was stolen*.
> Entre virgules, la proposition n'est qu'un ajout : il faut *who* ou *which*, jamais *that*.
> Pour reprendre toute une phrase, *which* : *he was late, which annoyed everyone*.
* The colleague who sits next to me is Danish.|Le collègue assis à côté de moi est danois.
* The book I'm reading is about bees.|Le livre que je lis parle des abeilles.
? The woman ___ lives upstairs is a doctor.|who; which; whose|Une personne, sujet : who.
? This is the tool ___ I use most.|that; who; what|Une chose : that ou which, jamais what.
? My laptop, ___ is six years old, still works.|which; that; who|Entre virgules : which.
? I have a friend ___ father is a pilot.|whose; who; who's|Le père de cet ami : whose.
? She passed the exam, ___ made her very happy.|which; that; what|Which reprend toute la phrase.
_ The people ___ work here are friendly.|who; that|Des personnes, sujet : who ou that.
~ The film we saw was too long.||Le film que nous avons vu était trop long.
~ Is that the man who called you?||Est-ce l'homme qui t'a appelé ?

# gerund-infinitive|B1|Verbe en -ing ou avec to|Choisir la forme du deuxième verbe
> En *-ing* après une préposition (*good at cooking*, *before leaving*), et après *enjoy, avoid, finish, suggest, keep, mind, miss, consider*.
> Avec *to* après *want, decide, hope, plan, agree, refuse, manage, learn, offer*, et pour dire un but : *I called to say thanks*.
> Le sens change avec *stop* : *he stopped smoking* (il a arrêté), *he stopped to smoke* (il s'est arrêté pour fumer).
> *Look forward to* se termine par une préposition, donc *-ing* : *I look forward to hearing from you*. C'est la fin classique d'un e-mail.
* I enjoy working with this team.|J'aime travailler avec cette équipe.
* We decided to wait.|Nous avons décidé d'attendre.
? She's really good at ___ problems.|solving; solve; to solve|Après une préposition : -ing.
? I hope ___ you soon.|to see; seeing; see|Hope + to.
? He avoids ___ about money.|talking; to talk; talk|Avoid + -ing.
_ I look forward to ___ you. (meet)|meeting; !meet|To est ici une préposition : -ing.
_ They managed ___ the last bus. (catch)|to catch; !catching|Manage + to.
_ Thank you for ___ me. (help)|helping|Après for : -ing.
? She stopped ___ a photo, then walked on.|to take; taking; take|S'arrêter pour faire quelque chose : to.
~ Would you mind opening the door?||Cela vous dérangerait-il d'ouvrir la porte ?

# passive|B2|Le passif|Mettre en avant ce qui est fait
> *Be*, au temps voulu, + participe passé. Celui qui agit vient avec *by*, seulement s'il compte.
+ Temps | Forme
+ présent | the file is saved
+ présent en cours | the file is being saved
+ prétérit | the file was saved
+ present perfect | the file has been saved
+ futur, modal | the file will be saved, can be saved
> C'est souvent l'équivalent du « on » français : *I was told to wait*, on m'a dit d'attendre.
> *Have something done* : faire faire. *I had my hair cut.*
* The bug has been fixed.|Le bug a été corrigé.
* English is spoken here.|On parle anglais ici.
? The report ___ yesterday.|was sent; is sent; has sent|Yesterday : prétérit de be + participe.
? The bridge is ___ at the moment.|being repaired; been repaired; repairing|En cours : is being + participe.
? I ___ that the shop was closed.|was told; told; am telling|On m'a dit : I was told.
_ This song was ___ by a teenager. (write)|written; !wrote|Participe de write : written.
_ The results will ___ published on Friday.|be|Après un modal : be + participe.
_ Three people have ___ hired this year.|been|Present perfect passif : have been + participe.
? We need to have the roof ___.|repaired; repair; repairing|Faire faire : have + objet + participe.
~ The meeting has been moved to Monday.||La réunion a été déplacée à lundi.

# past-perfect|B2|Past perfect et used to|Remonter plus loin, évoquer d'anciennes habitudes
> *Had* + participe passé : une action finie avant une autre, elle aussi passée. *When I arrived, the film had started.*
> *Used to* + verbe : c'était vrai, ce ne l'est plus. *I used to smoke.* Négation : *I didn't use to*.
> À ne pas confondre avec *be used to* + *-ing* : avoir l'habitude. *I'm used to getting up early.*
> Prétérit en *-ing* pour le décor, prétérit simple pour l'événement : *I was cooking when you rang*.
* She had already left when we got there.|Elle était déjà partie quand nous sommes arrivés.
* There used to be a cinema here.|Il y avait un cinéma ici, autrefois.
? When we got home, someone ___ the window.|had broken; has broken; breaks|C'était déjà fait avant notre retour : had broken.
? I ___ live in Lille, but I moved.|used to; use to; am used to|Une ancienne situation : used to.
? He isn't used to ___ on the left.|driving; drive; drove|Be used to + -ing.
_ I was tired because I ___ badly. (sleep, avant)|had slept; 'd slept|La cause est antérieure : had slept.
_ I ___ when the fire alarm rang. (work, en cours)|was working; !worked|Le décor : was + -ing.
? They didn't ___ to have a car.|use; used; using|Après didn't : use.
? By the time the police came, the thieves ___.|had gone; have gone; go|Fini avant l'arrivée de la police.
~ I had never seen the sea before.|Never before had I seen the sea.|Je n'avais jamais vu la mer auparavant.

# third-conditional|B2|If : ce qui aurait pu être|Regrets et scénarios passés
> Passé imaginaire : *if* + *had* + participe, puis *would have* + participe. *If I had known, I would have come.*
> *Could have* et *might have* remplacent *would have* : *we could have won*.
> Regret : *I wish* + past perfect. *I wish I had listened.* Pour le présent, *I wish* + prétérit : *I wish I had more time*.
> Reproche : *should have*. *You should have called me.*
> Mélange possible : cause passée, effet présent. *If I had slept, I wouldn't be so tired.*
* If they had left earlier, they wouldn't have missed the plane.|S'ils étaient partis plus tôt, ils n'auraient pas raté l'avion.
* I wish I hadn't said that.|Je regrette d'avoir dit cela.
? If you had asked me, I ___ you.|would have helped; would help; had helped|Passé imaginaire : would have + participe.
? We ___ have checked the backup. It's too late now.|should; must; would to|Un reproche : should have.
? I wish I ___ more languages.|spoke; speak; have spoken|Regret sur le présent : prétérit.
_ If she ___ the alarm, she would have woken up. (hear)|had heard; 'd heard; !heard|If + had + participe.
_ If you ___ told me, I would have helped. (un seul mot)|had|Passé imaginaire : if + had + participe.
_ They might ___ taken the wrong road.|have; !of|Might have + participe, jamais « might of ».
? If I had eaten breakfast, I ___ hungry now.|wouldn't be; wouldn't have been; won't be|L'effet est présent (now) : wouldn't be.
~ I would have called if I had known.|If I had known I would have called.|J'aurais appelé si j'avais su.

# reported-speech|B2|Rapporter des paroles|Dire ce que quelqu'un a dit
> Quand le verbe introducteur est au passé, les temps reculent d'un cran.
+ Paroles | Rapportées
+ I am tired | he said he was tired
+ I have finished | she said she had finished
+ I will call | he said he would call
+ I can help | she said she could help
> *Say* s'emploie seul, *tell* demande une personne : *he said that*, *he told me that*.
> Question rapportée : ordre d'une phrase normale, sans *do*. *She asked where I lived.* Oui ou non : *if* ou *whether*.
> Ordre rapporté : *tell* ou *ask* quelqu'un *to* : *he told me to sit down*.
> Les repères bougent aussi : *tomorrow* devient *the next day*, *here* devient *there*.
* He asked me if I spoke Italian.|Il m'a demandé si je parlais italien.
* They told us not to worry.|Ils nous ont dit de ne pas nous inquiéter.
? She ___ me she was leaving.|told; said; asked|Avec une personne : told me.
? He asked me where ___.|I worked; did I work; do I work|Question rapportée : ordre normal.
? They said they ___ come the next day.|would; will; shall|Will devient would.
_ "I'm busy." She said she ___ busy.|was|Am devient was.
_ My boss asked me ___ stay late. (ordre)|to|Ask someone to do.
? He wanted to know ___ I had a car.|if; that; do|Oui ou non : if ou whether.
? The doctor told him ___ smoke.|not to; don't; to not|Négation : not to + verbe.
~ She asked me what time it was.||Elle m'a demandé quelle heure il était.

# linking|B2|Articuler ses idées|Nuancer, opposer, conclure
> *Although* et *even though* demandent un sujet et un verbe ; *despite* et *in spite of* un nom ou *-ing*. *Although it was late...*, *Despite the time...*
> *However* commence une nouvelle phrase, suivi d'une virgule. *But* relie deux moitiés de la même phrase.
> *While* et *whereas* mettent deux faits face à face.
> *So that* donne un but, *therefore* une conséquence, *because of* + nom une cause, *due to* aussi.
> *Actually* veut dire « en fait » ; « actuellement » se dit *currently*. *Eventually* veut dire « finalement », pas « éventuellement ».
* Despite the rain, the concert went ahead.|Malgré la pluie, le concert a eu lieu.
* The tests pass. However, the page is still slow.|Les tests passent. Cependant, la page reste lente.
? ___ she was ill, she came to work.|Although; Despite; However|Suivi d'un sujet et d'un verbe : although.
? The match was cancelled ___ the rain.|because of; because; although|Suivi d'un nom : because of.
? We were tired. ___, we carried on.|However; Although; Whereas|Nouvelle phrase et virgule : however.
? In spite of ___ hard, he failed.|studying; he studied; study|In spite of + -ing.
? She is ___ working on a new project (en ce moment).|currently; actually; eventually|Actuellement : currently.
? I wrote it down ___ I wouldn't forget.|so that; because of; despite|Un but : so that.
_ I prefer tea, ___ my brother drinks only coffee. (alors que)|whereas; while; but|Deux faits opposés : whereas, while.
~ Even though it was expensive, we bought it.|We bought it even though it was expensive.|Même si c'était cher, nous l'avons acheté.
`;
