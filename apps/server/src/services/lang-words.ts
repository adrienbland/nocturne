/**
 * What the words of the reading texts mean, for a tap on any of them.
 * A line: forms|dictionary form|French, or forms|French when the first form is the dictionary's.
 * Verbs of lang-verbs.ts and words of the decks are found without being listed here.
 */
export const GLOSSES: Record<string, string> = {
  en: `
a,an|un, une
the|le, la, les
i|je
me|me, moi
my|mon, ma, mes
you|tu, vous
your|ton, votre
he|il
him|le, lui
his|son, sa, ses (à lui)
she|elle
her|la, lui, son, sa (à elle)
it|il, elle, cela
its|son, sa, ses
itself|lui-même, elle-même
we|nous
us|nous (complément)
our|notre, nos
they|ils, elles
them|les, eux
their|leur, leurs
themselves|eux-mêmes
this|ce, cette, ceci
that|ce, cela, que, qui
these|ces, ceux-ci
those|ces, ceux-là
who|qui
what|que, ce que
which|qui, que, lequel
where|où
when|quand
why|pourquoi
how|comment
and|et
or|ou
but|mais
so|donc, si, tellement
because|parce que
if|si
than|que (comparaison)
as|comme, aussi
not|ne... pas
no|non, aucun
yes|oui
nor|ni
too|trop, aussi
also|aussi
very|très
only|seulement, seul
even|même
just|juste, seulement
still|encore, toujours
yet|pourtant, encore
again|encore, de nouveau
almost|presque
always|toujours
never|jamais
ever|jamais, déjà (question)
usually|d'habitude
often|souvent
now|maintenant
then|puis, alors
later|plus tard
ago|il y a (durée)
while|pendant que, tant que
before|avant
after|après
during|pendant
until|jusqu'à
since|depuis
for|pour, pendant
to|à, vers, pour
from|de, depuis
of|de
in|dans, en
into|dans (en entrant)
on|sur, le (jour)
at|à, chez
by|par, d'ici à
with|avec
without|sans
about|au sujet de, environ
under|sous
behind|derrière
between|entre
near|près de
of|de
over|au-dessus de, fini
up|en haut
down|en bas
out|dehors
away|loin, au loin
back|de retour, dos
there|là
here|ici
home|maison, chez soi
is,are,am,be,been,being|to be|être
was,were|to be|être (passé)
isn't|to be|n'est pas
wasn't|to be|n'était pas
don't,doesn't|to do|ne... pas (présent)
didn't|to do|ne... pas (passé)
haven't,hasn't|to have|n'a, n'ont pas (present perfect)
hadn't|to have|n'avait pas
cannot,can't|can|ne pas pouvoir
can|pouvoir, savoir faire
could|can|pouvait, pourrait
would|(conditionnel, habitude passée)
will|(futur)
may|pouvoir, peut-être que
might|pourrait, peut-être que
has,have,having|to have|avoir
one|un, une
ones|one|ceux, celles
two|deux
three|trois
five|cinq
six|six
eight|huit
nine|neuf
ten|dix
eleven|onze
twelve|douze
hundred|cent
first|premier, d'abord
last|dernier, dernière
next|prochain, suivant
some|quelques, du, certains
any|du, aucun, n'importe quel
all|tout, tous
every|chaque, tous les
each|chaque
both|les deux
other,others|other|autre
another|un autre, encore un
many|beaucoup de (pluriel)
much|beaucoup de (singulier)
more|plus, davantage
most|le plus, la plupart
less|moins
few|peu de, quelques
lot|beaucoup
half|moitié, demi
whole|entier, tout
almost|presque
enough|assez
nothing|rien
something|quelque chose
everything|tout
none|aucun
nobody|personne (ne)
someone,somebody|someone|quelqu'un
everyone,everybody|everyone|tout le monde
new|nouveau, neuf
old|vieux, ancien
small|petit
big,biggest|big|grand, gros
large|grand
tiny|minuscule
long,longer|long|long
short|court
good|bon
better|good|meilleur, mieux
best|good|le meilleur
wrong|faux, incorrect
right|juste, droite
beautiful|beau, belle
wonderful|merveilleux, magnifique
perfect|parfait
excellent|excellent
interesting|intéressant
happy|heureux, content
tired|fatigué
hungry|qui a faim
exhausted|épuisé
worried|inquiet
fine|bien, d'accord
cold|froid
slow|lent
noisy|bruyant
silent|silencieux
silly|idiot, bête
simple|simple
easy,easier|easy|facile
hard,hardest|hard|difficile, dur
cheap,cheaper|cheap|bon marché
free|libre, gratuit
empty|vide
same|même
different|différent
own|propre (à soi)
whole|entier
clear,clearer|clear|clair
reckless|imprudent
heroic|héroïque
daily|quotidien, tous les jours
technical|technique
incomplete|incomplet
unfinished|inachevé
automated|automatisé
documented|to document|documenter
retired|retraité
fair|juste
convinced|convaincu
confused|dérouté, perdu
frustrated|frustré, découragé
scottish|écossais
sorry|désolé
please|s'il vous plaît
bathroom|salle de bains
kitchen|cuisine
bedroom|chambre
room|pièce, place
flat|appartement
house|maison
window|fenêtre
door|porte
table|table
chair|chaise
bed|lit
sofa|canapé
floor|sol, étage
drawer|tiroir
fridge|réfrigérateur
lamp,lamps|lamp|lampe
light,lights|light|lumière
switch|interrupteur
cat|chat
sister|sœur
mother|mère
grandfather|grand-père
cousin|cousin, cousine
children|child|enfant
man|homme
men|man|homme
woman|femme
people|person|gens, personnes
name,names|name|nom, prénom
friend|ami
neighbour|voisin
neighbour's|neighbour|du voisin
nurse|infirmier, infirmière
postman|facteur
mayor|maire
student|étudiant
intern|stagiaire
driver|conducteur
manager|responsable
foreigner|étranger (d'un autre pays)
burglar,burglars|burglar|cambrioleur
resident,residents|resident|habitant
morning|matin
evening|soir, soirée
night|nuit
noon|midi
midnight|minuit
day,days|day|jour, journée
week,weeks|week|semaine
weekend|week-end
month,months|month|mois
year,years|year|an, année
hour,hours|hour|heure
minute|minute
time|temps, heure, fois
o'clock|heure (pile)
today|aujourd'hui
monday|lundi
tuesday|mardi
wednesday|mercredi
thursday,thursdays|Thursday|jeudi
friday,fridays|Friday|vendredi
sunday|dimanche
may|mai, pouvoir
lunch|déjeuner
breakfast|petit déjeuner
tea|thé
coffee|café
milk|lait
cake|gâteau
bread|pain
egg,eggs|egg|œuf
picnic|pique-nique
café|café (lieu)
pub|pub
restaurant|restaurant
supermarket|supermarché
station|gare
park|parc
lake|lac
castle|château
hill|colline
mountain,mountains|mountain|montagne
city|ville
village|village
country,countries|country|pays
street|rue
view|vue
rain,raining|rain|pluie, pleuvoir
ice|glace
sun|soleil
train|train
bus|bus
traffic|circulation
compartment|compartiment
cello|violoncelle
shoe,shoes|shoe|chaussure
pocket,pockets|pocket|poche
phone,phones|phone|téléphone
number|numéro, nombre
message,messages|message|message
photo|photo
book|livre
music|musique
dance|danse, danser
company|entreprise
team,teams|team|équipe
office|bureau
work|travail, travailler
job|emploi
desk|bureau (meuble)
meeting|réunion
report|rapport
question,questions|question|question
answer,answers|answer|réponse, répondre
word,words|word|mot
story|histoire
idea|idée
thing,things|thing|chose
problem|problème
mystery|mystère
success|succès
end|fin
beginning|début
rule,rules|rule|règle
life|vie
brain|cerveau
walk|promenade, marcher
app,apps|app|application
code|code
computer|ordinateur
laptop|ordinateur portable
website|site web
server|serveur
memory|mémoire
screen|écran
button,buttons|button|bouton
machine,machines|machine|machine
label|étiquette
line,lines|line|ligne
graph,graphs|graph|graphique
quality|qualité
change,changes|change|changement, changer
process|processus
part|partie
flaw,flaws|flaw|défaut
effect|effet
complaint,complaints|complaint|plainte
safety|sécurité
darkness|obscurité
electricity|électricité
bill|facture
point|point, argument
compromise,compromises|compromise|compromis
constellation,constellations|constellation|constellation
alternative|autre solution
criticism|critique (remarque)
politeness|politesse
directness|franchise
suggestion|suggestion
conversation|conversation
compliment|compliment
english|anglais
language,languages|language|langue
languages|language|langue
india|Inde
vienna|Vienne
edinburgh|Édimbourg
like,likes|to like|aimer bien, comme
want,wants|to want|vouloir
open,opens|to open|ouvrir
laugh,laughs,laughed|to laugh|rire
smile,smiles|to smile|sourire
start,starts,started|to start|commencer
stop,stopped|to stop|arrêter
help,helps|to help|aider
look,looked,looks,looking|to look|regarder, avoir l'air
listen,listened|to listen|écouter
carefully|attentivement
talk,talked,talking|to talk|parler
call,called|to call|appeler
use|to use|utiliser
ask,asked,asking,asks|to ask|demander
use|utiliser
suddenly|soudain
work,worked,working,works|to work|travailler, fonctionner
travel,travelled|to travel|voyager
arrive,arrived|to arrive|arriver
walk,walked|to walk|marcher
climb,climbed|to climb|grimper, gravir
stay|to stay|rester
finally|enfin
manage|to manage|réussir à, gérer
update|mise à jour
password|mot de passe
answer|répondre, réponse
fix|to fix|réparer, corriger
go,going|to go|aller
finished|to finish|finir
sound,sounds|to sound|sembler, paraître
change,changed|to change|changer
try,tried|to try|essayer
blame,blamed|to blame|accuser
solve,solved|to solve|résoudre
calmly|calmement
unplug,unplugged|to unplug|débrancher
learn,learnt,learning|to learn|apprendre
hate,hated|to hate|détester
move,moving|to move|déménager, bouger
please|to please|faire plaisir, s'il vous plaît
pleases|to please|satisfaire
mostly|surtout, principalement
share,shared|to share|partager
carry,carrying|to carry|porter, transporter
reply,replied|to reply|répondre
remember,remembered|to remember|se souvenir
arrived|to arrive|arriver
plan,planned|to plan|planifier, prévoir
test,tested|to test|tester
testing,tests|test|test
happen,happens|to happen|arriver, se passer
dare,dares,dared|to dare|oser
review|relire, relecture
suspect|to suspect|soupçonner
matter,matters|to matter|avoir de l'importance
release,releases|release|version, livraison
actually|vraiment, en fait
branch|branche
however|cependant
far|loin, bien plus
vote,voted|to vote|voter
predict,predicted|to predict|prévoir
though|cependant, bien que
although|bien que
increase|to increase|augmenter
expect,expected|to expect|s'attendre à
install,installed|to install|installer
completely|complètement
light|lumière
join,joined|to join|rejoindre
misunderstand,misunderstood|to misunderstand|mal comprendre
develop,developing|to develop|développer
discover|to discover|découvrir
intend,intended|to intend|avoir l'intention de
directly|directement
wrap,wrapped|to wrap|envelopper
altogether|complètement
might|pourrait, peut-être que
redo|to redo|refaire
little|petit, peu
like|aimer, comme
beginning|début
get|to get|obtenir, devenir
dressed|to dress|habiller
together|ensemble
once|une fois
hidden|to hide|cacher
of course|bien sûr
ready|prêt
colleague,colleagues|colleague|collègue
surprise|surprise
personally|personnellement
shows|to show|montrer
someone|quelqu'un
sitting,sits,sit|to sit|être assis
plug|prise, fiche
bug,bugs|bug|bug
network|réseau
deadline|échéance
feature,features|feature|fonction, fonctionnalité
wrote|to write|écrire
said,says|to say|dire
read,reads|to read|lire
have|to have|avoir
single|seul, unique
top|sommet, haut
`,
  es: `
el,los|le, les
la,las|la, les
lo|le, cela
él|lui, il
ella|elle
ellos|eux, ils
un,una|un, une
unos,unas|des, environ
yo|je, moi
tú|tu, toi
mi,mis|mon, ma, mes
su,sus|son, sa, ses, leur
nuestro|notre
me|me
se|se, on
te|te
le|lui
les|leur
nos|nous
uno|on, un
esto,este,esta|este|ce, cette, ceci
ese,esa|ese|ce, cette (là)
eso|cela
que|que, qui
qué|que, quel
quien|qui, celui qui
quién|qui (question)
quienes|quien|ceux qui
cómo|comment
como|comme
cuándo|quand (question)
cuando|quand
cuánto|combien
dónde|où (question)
donde|où
porque|parce que
aunque|bien que, même si
mientras|pendant que, tandis que
pero|mais
sino|mais (après une négation)
y,e|y|et
o|ou
ni|ni
si|si (condition)
sí|oui
no|non, ne... pas
más|plus
menos|moins
muy|très
mucho,mucha|mucho|beaucoup
muchos,muchas|mucho|beaucoup de
poco|peu
tanto|tant
tan|si, aussi
todo,toda,todos,todas|todo|tout, tous
algo|quelque chose
nada|rien
nadie|personne (ne)
ningún,ninguna|ninguno|aucun, aucune
algunas|alguno|quelques, certaines
cada|chaque
otro,otra,otros,otras|otro|autre
mismo,misma,mismas|mismo|même
propia|propio|propre (à soi)
solo|seulement, seul
sola|solo|seule
de|de
del|du
a|à
al|au
en|en, dans, sur
con|avec
sin|sans
por|par, pour, à cause de
para|pour
entre|entre
hasta|jusqu'à
desde|depuis
durante|pendant
antes|avant
después|après, ensuite
luego|ensuite
ahora|maintenant
hoy|aujourd'hui
ayer|hier
ya|déjà
todavía|encore, toujours
siempre|toujours
nunca|jamais
jamás|jamais
enseguida|tout de suite
quizá|peut-être
también|aussi
además|de plus
cerca|près
dentro|dedans
debajo|dessous
arriba|en haut
aquí|ici
allí|là-bas
juntos,juntas|junto|ensemble
bien|bien
peor|pire, plus mal
mejor|meilleur, mieux
sábado,sábados|el sábado|samedi
domingo|el domingo|dimanche
lunes|el lunes|lundi
martes|el martes|mardi
miércoles|el miércoles|mercredi
viernes|el viernes|vendredi
agosto|août
día|el día|jour
noche|la noche|nuit, soir
tarde|la tarde|après-midi, tard
semana|la semana|semaine
mes|el mes|mois
año,años|el año|an, année
siglo,siglos|el siglo|siècle
verano|el verano|été
invierno|el invierno|hiver
mediodía|el mediodía|midi
minuto,minutos|el minuto|minute
segundo,segundos|el segundo|seconde, deuxième
segunda|segundo|deuxième
primer,primera|primero|premier, première
momento|el momento|moment
vez,veces|la vez|fois
mitad|la mitad|moitié
hora|la hora|heure
temprano|tôt
dos|deux
tres|trois
cuatro|quatre
cinco|cinq
seis|six
siete|sept
nueve|neuf
diez|dix
once|onze
doce|douze
quince|quinze
veinte|vingt
treinta|trente
cuarenta|quarante
cien|cent
trescientos|trois cents
mil|mille
abuelo|el abuelo|grand-père
abuela|la abuela|grand-mère
tía|la tía|tante
hija|la hija|fille
hermano|el hermano|frère
hermana,hermanas|la hermana|sœur
prima|la prima|cousine
padre|el padre|père
madre|la madre|mère
familia,familias|la familia|famille
niño,niños|el niño|enfant
mujer|la mujer|femme
señora|la señora|dame, madame
gente|la gente|les gens
amigo,amigos|el amigo|ami
desconocido|el desconocido|inconnu
nombre,nombres|el nombre|nom, prénom
vendedora|la vendedora|vendeuse
profesora|la profesora|professeure
médica|la médica|médecin (femme)
médicos|el médico|médecin
recepcionista|el recepcionista|réceptionniste
directora|la directora|directrice
alcalde|el alcalde|maire
pastor|el pastor|berger
dueña|la dueña|propriétaire, patronne
habitantes|el habitante|habitant
alumnos|el alumno|élève
españoles|español|Espagnol
perezosos|perezoso|paresseux
lector|el lector|lecteur
personaje|el personaje|personnage
compañera|la compañera|collègue
jefe|el jefe|chef
equipo|el equipo|équipe
mercado|el mercado|marché
queso|el queso|fromage
flores|la flor|fleur
tomate,tomates|el tomate|tomate
fresas|la fresa|fraise
arroz|el arroz|riz
aceite|el aceite|huile
sopa|la sopa|soupe
bocadillos|el bocadillo|sandwich
chocolate|el chocolate|chocolat
café|el café|café
leche|la leche|lait
pan|el pan|pain
agua|el agua|eau
fruta|la fruta|fruits
pescado|el pescado|poisson
receta,recetas|la receta|recette
cantidad|la cantidad|quantité
cucharada|la cucharada|cuillerée
cocina|la cocina|cuisine
euro,euros|el euro|euro
kilo,kilos|el kilo|kilo
cosa,cosas|la cosa|chose
casa,casas|la casa|maison
puerta|la puerta|porte
salón|el salón|salon
suelo|el suelo|sol
tejado|el tejado|toit
cajón|el cajón|tiroir
manta|la manta|couverture
mochila|la mochila|sac à dos
maleta|la maleta|valise
llave|la llave|clé
bolsillo|el bolsillo|poche
sombrero|el sombrero|chapeau
vestidos|el vestido|robe
camisa|la camisa|chemise
teléfono|el teléfono|téléphone
móvil|el móvil|téléphone portable
libro,libros|el libro|livre
cuaderno|el cuaderno|cahier
novela,novelas|la novela|roman
diccionario|el diccionario|dictionnaire
guitarra|la guitarra|guitare
música|la música|musique
bicicleta|la bicicleta|vélo
autobús|el autobús|bus
taxi|el taxi|taxi
hotel|el hotel|hôtel
bar|el bar|bar
librería|la librería|librairie
escuela|la escuela|école
iglesia|la iglesia|église
calle|la calle|rue
ciudad|la ciudad|ville
capital|la capital|capitale
pueblo|el pueblo|village
país,países|el país|pays
sitio|el sitio|endroit
montaña|la montaña|montagne
piedra|la piedra|pierre
lluvia|la lluvia|pluie
sol|el sol|soleil
grados|el grado|degré
clase|la clase|cours, classe
ruido|el ruido|bruit
silencio|el silencio|silence
fiesta|la fiesta|fête
boda|la boda|mariage
cumpleaños|el cumpleaños|anniversaire
excursión|la excursión|excursion
plan|el plan|plan
historia,historias|la historia|histoire
sorpresa|la sorpresa|surprise
camino|el camino|chemin
especie|la especie|sorte, espèce
problema|el problema|problème
secreto|el secreto|secret
error|el error|erreur
programa|el programa|programme
informática|la informática|informatique
entrevista|la entrevista|entretien
lista|la lista|liste
currículum|el currículum|CV
guía|la guía|guide
prueba,pruebas|la prueba|test, essai
llamada|la llamada|appel
mensaje,mensajes|el mensaje|message
carta,cartas|la carta|lettre
anuncio|el anuncio|annonce
conexión|la conexión|connexion
internet|internet
siesta|la siesta|sieste
costumbre|la costumbre|habitude
lujo|el lujo|luxe
manera|la manera|manière, moyen
sala,salas|la sala|salle
cuerpo|el cuerpo|corps
ojos|el ojo|œil, yeux
traducción|la traducción|traduction
frase|la frase|phrase
palabra,palabras|la palabra|mot
broma|la broma|plaisanterie
insulto|el insulto|insulte
trabajo|el trabajo|travail
oficina,oficinas|la oficina|bureau
máquinas|la máquina|machine
original|el original|original
grande|grand
viejo,viejos|viejo|vieux
negra|negro|noir
rojo|rouge
limpio|propre (net)
rico|riche
alto|grand, haut
caro,caras|caro|cher
barato,baratas|barato|bon marché
contento,contentos|contento|content
triste,tristes|triste|triste
tranquilo,tranquila|tranquilo|calme
terrible|terrible
nerviosa|nervioso|nerveux
preocupados|preocupado|inquiet
callada|callado|silencieux
seria|serio|sérieux
famoso|célèbre
perfecto|parfait
difícil|difficile
fácil,facilísimo|fácil|facile
tonto|bête, idiot
caliente|chaud
importante,importantes|importante|important
lleno|plein
entero,entera|entero|entier
suficiente|suffisant, assez
extraordinario|extraordinaire
rápida,rápidas|rápido|rapide
jubilado|retraité, à la retraite
probable|probable
único,única|único|unique
imposible|impossible
profundo|profond
urgente|urgent
corriente,corrientes|corriente|courant, ordinaire
técnica|técnico|technique
cariñoso|affectueux
preparadas|preparado|prêt, préparé
pequeño|petit
nuevo|nouveau
va|ir|aller
compra|comprar|acheter
preguntar,pregunta,preguntó,pregunté,pregunten,preguntado|preguntar|demander
cenar,cenan|cenar|dîner
cantar,canta|cantar|chanter
beber,bebe|beber|boire
escuchar,escucha|escuchar|écouter
pasar,pasó,pasaran|pasar|passer
ayudar,ayudó|ayudar|aider
trabajar,trabaja,trabajado|trabajar|travailler
trabajar|travailler
cocinar,cocina,cocinado|cocinar|cuisiner
tomar,tomó|tomar|prendre
reconocer,reconoció|reconocer|reconnaître
llamar,llamó,llamé,llama|llamar|appeler
contestar,contestó,contesté|contestar|répondre
prestar,prestó|prestar|prêter
mirar,miró,miramos,mirarlo|mirar|regarder
perdonar,perdona|perdonar|pardonner, excuser
levantarse,levantarnos|levantarse|se lever
subir|monter
llover,llovía|llover|pleuvoir
preferir,prefería|preferir|préférer
sacar,sacamos|sacar|sortir (quelque chose)
reír,reírse|reír|rire
presentar,presentó|presentar|présenter
recordar|se souvenir, rappeler
enseñar,enseñó|enseñar|montrer, enseigner
guardar,guardé|guardar|ranger, garder
acompañar,acompañó|acompañar|accompagner
terminar,terminado|terminar|finir
devolver,devolvió|devolver|rendre
morir,murió|morir|mourir
preparar|préparer
explicar,explicara|explicar|expliquer
medir|mesurer
añadir,añadí|añadir|ajouter
esperar,esperé|esperar|attendre, espérer
cerrar,cerró|cerrar|fermer
saludar,saludó|saludar|saluer
ofrecer,ofreció|ofrecer|offrir
borrar,borrado|borrar|effacer
esconder,esconderlo|esconder|cacher
avisar,avisó|avisar|prévenir
ocurrir|arriver, se produire
sonreír,sonrió|sonreír|sourire
recibir,recibió|recibir|recevoir
aceptar|accepter
llevar,lleva|llevar|porter, emporter
decidir,decidió|decidir|décider
publicar,publicó|publicar|publier
prometer,prometía|prometer|promettre
responder,respondieran|responder|répondre
exigir,exigieron|exigir|exiger
firmar|signer
advertir,advertía|advertir|avertir
pagar,paga|pagar|payer
hay,haya|haber|il y a
creer,cree|creer|croire
parar|s'arrêter
desaparecer,desaparece|desaparecer|disparaître
instalar,instalan|instalar|installer
bastar,bastan,basta|bastar|suffire
entrar,entra|entrar|entrer
despertarse,despierta|despertarse|se réveiller
existir,existe|existir|exister
chirriar,chirría|chirriar|grincer
costar,cuesta,cuestan,costarle|costar|coûter
temer,temía|temer|craindre
sustituir,sustituyeran|sustituir|remplacer
usar,usaba|usar|utiliser
haber,ha,has,he,hayan,había,habían|haber|avoir (auxiliaire)
preocuparse,preocuparme|preocuparse|s'inquiéter
escribir,escribiendo|escribir|écrire
contar,cuénteme|contar|raconter
traducir,traduciendo|traducir|traduire
sentir|sentir, ressentir
equivocada|equivocado|qui n'est pas le bon
probar,probé|probar|goûter, essayer
nada|rien
sirve|servir|servir
datos|el dato|donnée
base|la base|base
aire|el aire|air
tan|si, aussi
parte|la parte|partie
`,
  de: `
der,den,dem,des|der|le, du
die|la, les
das|le, cela
ein,einen,einem|ein|un
eine,einer|ein|une
kein,keine|kein|pas de, aucun
keiner|kein|personne, aucun
ich|je
mich|ich|me, moi
mir|ich|me, à moi
du|tu
er|il
ihn|er|le, lui
ihm|er|lui, à lui
sie|elle, ils, vous (politesse)
es|il, cela
wir|nous
uns|wir|nous
ihr|son, sa (à elle), leur, vous
ihre,ihrem,ihren,ihrer|ihr|son, sa, leur, votre
ihnen|sie|leur, à eux, à vous
mein,meine,meinen,meinem|mein|mon, ma, mes
sein,seine,seinen,seinem|sein|son, sa (à lui), être
unser,unsere,unserem|unser|notre
sich|se
man|on
wer|qui, celui qui
was|que, ce que, quoi
wo|où
wohin|vers où
woher|d'où
wann|quand
wie|comment, comme
warum|pourquoi
und|et
oder|ou
aber|mais
sondern|mais (après une négation)
denn|car
weil|parce que
dass|que
ob|si (question)
wenn|si, quand
als|quand (passé), que, comme
bevor|avant que
nachdem|après que
obwohl|bien que
damit|pour que
deshalb|c'est pourquoi
trotzdem|malgré tout, pourtant
dann|ensuite, alors
danach|ensuite, après cela
zuerst|d'abord
anfangs|au début
seit|depuis
seitdem|depuis ce temps
nach|après, vers
vor|devant, avant
mit|avec
ohne|sans
für|pour
von|de, par
vom|von|du (de + le)
zu|vers, à, trop
zum,zur|zu|au, à la
aus|de, hors de
bei|chez, près de
in|dans, en
im|in|dans le, au
ins|in|dans le (en entrant)
an|à, contre
am|an|au, le (jour)
auf|sur
unter|sous
über|au-dessus de, sur
zwischen|entre
neben|à côté de
um|à (heure), autour de
bis|jusqu'à
gegen|contre
vorn|devant
darin|dedans
dafür|pour cela
dort|là-bas
hier|ici
da|là
jetzt|maintenant
heute|aujourd'hui
gestern|hier
dieser,diese,diesem,diesen,dieses|dieser|ce, cette, ces
sonst|sinon, d'habitude
kiste,kisten|die Kiste|carton, caisse
mitbringen,mitgebracht|mitbringen|apporter (avec soi)
früher|früh|plus tôt, autrefois
spät,später|spät|tard
schon|déjà
noch|encore
immer|toujours
nie|jamais
wieder|de nouveau
selten|rarement
abends|le soir
nur|seulement
sehr|très
so|si, ainsi
zu|trop, à
ganz|tout à fait
ganze,ganzen,ganzes|ganz|entier, tout
fast|presque
mehr|viel|plus, davantage
viel,viele|viel|beaucoup
weniger|wenig|moins
manche|manch|certains
einige|quelques
alle,allen,alles|alle|tous, tout
jeden,jeder,jede|jeder|chaque
etwas|quelque chose
nichts|rien
jemand|quelqu'un
niemand|personne
niemanden|niemand|personne
beide|les deux
andere|autre
selbst|soi-même, même
selben|selber|même
nicht|ne... pas
ja|oui
nein|non
bitte|s'il vous plaît, je vous en prie
leider|malheureusement
natürlich|bien sûr
vermutlich|probablement
wirklich|vraiment
genau|exactement
kurz,kurze|kurz|court, brièvement
lange,lang,langen|lang|long, longtemps
schnell|vite, rapide
langsamer|langsam|plus lentement
automatisch|automatiquement
statistisch|statistiquement
miteinander|l'un avec l'autre
zwei|deux
drei|trois
vier|quatre
fünfzehn|quinze
sechs|six
sieben|sept
acht|huit
neun|neuf
zehn|dix
elf|onze
vierzig|quarante
fünfzig|cinquante
halbe,halb|halb|demi
million|die Million|million
einmal|une fois
einzig,einziger|einzig|seul, unique
erste,ersten|erste|premier
zweiten|zweite|deuxième
letzten|letzte|dernier
fünften|fünfte|cinquième
hälfte|die Hälfte|moitié
rest|der Rest|reste
klein,kleine,kleinen|klein|petit
großer|groß|grand
alt,alte,alten|alt|vieux, ancien
neu,neue,neuen,neuer|neu|nouveau, neuf
gut|bon, bien
bessere|gut|meilleur
billiger|billig|moins cher
teuer|cher
breit|large
hell,heller|hell|clair, lumineux
dunkel|sombre
warm|chaud
heiß,heißem|heiß|très chaud
nass|mouillé
müde|fatigué
nett|gentil
sauber|propre
locker|desserré, détendu
kaputt|cassé
frisch,frische|frisch|frais
klar|clair, net
still|silencieux, calme
pünktlich|ponctuel, à l'heure
wichtigste|wichtig|important
einfach|simple
falsch,falsche,falschen|falsch|faux, mauvais
deutschen|deutsch|allemand
eigenes,eigener|eigen|propre (à soi)
pensioniert,pensionierte|pensioniert|à la retraite
verantwortlich|responsable
durchlässig|poreux, perméable
bevormundend|infantilisant
entscheidend|décisif, essentiel
ungewöhnlichen|ungewöhnlich|inhabituel
lehrreichsten|lehrreich|instructif
hässliche|hässlich|laid
wörtlich|littéralement
österreich|Österreich|Autriche
deutschland|Deutschland|Allemagne
stadt|die Stadt|ville
land,landes|das Land|pays
viertel|das Viertel|quartier
markt|der Markt|marché
straße|die Straße|rue
baum,bäume|der Baum|arbre
see|der See|lac
haus,häuser|das Haus|maison
wohnung|die Wohnung|appartement
zimmer,zimmern|das Zimmer|chambre, pièce
küche|die Küche|cuisine
bad|das Bad|salle de bains
keller|der Keller|cave
dach|das Dach|toit
treppe|die Treppe|escalier
boden|der Boden|sol
tür|die Tür|porte
fenster|das Fenster|fenêtre
tisch,tischen|der Tisch|table
raum|der Raum|pièce, salle
regal|das Regal|étagère
sofa|das Sofa|canapé
lampen|die Lampe|lampe
toaster|der Toaster|grille-pain
bohrmaschine|die Bohrmaschine|perceuse
waffeleisen|das Waffeleisen|gaufrier
zelt|das Zelt|tente
schlitten|der Schlitten|luge
schraubenzieher|der Schraubenzieher|tournevis
kabel|das Kabel|câble
metall|das Metall|métal
geräte|das Gerät|appareil
schaufeln|die Schaufel|pelle
antennen|die Antenne|antenne
erde|die Erde|terre
pflanzen|die Pflanze|plante
tomaten|die Tomate|tomate
salat|der Salat|salade
ernte|die Ernte|récolte
äpfel|der Apfel|pomme
brot|das Brot|pain
brötchen|das Brötchen|petit pain
butter|die Butter|beurre
marmelade|die Marmelade|confiture
ei,eier|das Ei|œuf
kuchen|der Kuchen|gâteau
pizza|die Pizza|pizza
schokolade|die Schokolade|chocolat
kaffee|der Kaffee|café
tee|der Tee|thé
milch|die Milch|lait
käse|der Käse|fromage
glas|das Glas|verre
teller|der Teller|assiette
tasse|die Tasse|tasse
kühe|die Kuh|vache
mann|der Mann|homme
frau|die Frau|femme, madame
herr|der Herr|monsieur
kind,kinder|das Kind|enfant
junge|der Junge|garçon
familie|die Familie|famille
schwester|die Schwester|sœur
freund,freunde,freunden|der Freund|ami
freundin|die Freundin|amie
leute,leuten|die Leute|gens
nachbar|der Nachbar|voisin
fremde|der Fremde|inconnu, étranger
ausländer|der Ausländer|étranger (d'un autre pays)
bauern|der Bauer|agriculteur
programmierer|der Programmierer|programmeur
ingenieurin|die Ingenieurin|ingénieure
studentin|die Studentin|étudiante
kollegin|die Kollegin|collègue (femme)
kollege,kollegen|der Kollege|collègue
chef|der Chef|chef
chefin|die Chefin|cheffe
direktorin|die Direktorin|directrice
kunde|der Kunde|client
kritiker|der Kritiker|critique (personne)
sprecher|der Sprecher|locuteur
besitzer|der Besitzer|propriétaire
hand|die Hand|main
mund|der Mund|bouche
schuh|der Schuh|chaussure
uhr|die Uhr|heure, montre
stunde,stunden|die Stunde|heure (durée)
minute,minuten|die Minute|minute
tag,tage|der Tag|jour
abend|der Abend|soir
morgen|der Morgen|matin, demain
woche|die Woche|semaine
wochenende|das Wochenende|week-end
monat,monaten|der Monat|mois
jahr,jahre,jahren|das Jahr|an, année
sommer|der Sommer|été
samstag|der Samstag|samedi
märz|der März|mars
april|der April|avril
zeit|die Zeit|temps
leben|das Leben|vie
welt|die Welt|monde
regen|der Regen|pluie
wasser|das Wasser|eau
bus|der Bus|bus
zug|der Zug|train
bahnsteig|der Bahnsteig|quai
verspätung|die Verspätung|retard
fahrräder|das Fahrrad|vélo
schule|die Schule|école
kino|das Kino|cinéma
krankenhäuser|das Krankenhaus|hôpital
stuttgart|Stuttgart
arbeit|die Arbeit|travail
büro,büros|das Büro|bureau
firma|die Firma|entreprise
unternehmen|das Unternehmen|entreprise
dienstreise|die Dienstreise|voyage d'affaires
termin|der Termin|rendez-vous
besprechung|die Besprechung|réunion
programm,programme|das Programm|programme
system|das System|système
dokumentation|die Dokumentation|documentation
problem,probleme|das Problem|problème
fehler,fehlers|der Fehler|erreur
entscheidung|die Entscheidung|décision
plan|der Plan|plan, planning
idee|die Idee|idée
prinzip|das Prinzip|principe
frage|die Frage|question
wort|das Wort|mot
satz|der Satz|phrase
lieblingswort|das Lieblingswort|mot préféré
sprache|die Sprache|langue
gespräch|das Gespräch|conversation
nachricht|die Nachricht|message, nouvelle
seiten,seite|die Seite|côté, page
fest|das Fest|fête
feierabend|der Feierabend|fin de journée de travail
schweigen|das Schweigen|silence
witz|der Witz|plaisanterie
preis|der Preis|prix
applaus|der Applaus|applaudissements
lob|das Lob|éloge
kauf|der Kauf|achat
geld|das Geld|argent
euro|der Euro|euro
karten|die Karte|carte
handy|das Handy|téléphone portable
radio|das Radio|radio
dinge|das Ding|chose
kommt|kommen|venir
fragen,fragt,gefragt|fragen|demander
sagen,sagt,sagte,gesagt|sagen|dire
lachen,lacht,lachten|lachen|rire
antworten,antwortet|antworten|répondre
wohnen,wohnt,wohne|wohnen|habiter
regnen,geregnet|regnen|pleuvoir
suchen,gesucht|suchen|chercher
öffnen,geöffnet|öffnen|ouvrir
stellen,stellt,stellte,gestellt|stellen|poser, mettre debout
drehen,gedreht|drehen|tourner
heben,gehoben|heben|soulever
bestellen,bestellt|bestellen|commander
entwickeln,entwickelt|entwickeln|développer
reparieren|réparer
kosten,kostet,gekostet|kosten|coûter
drücken,drückte|drücken|presser, mettre (dans la main)
beißen,beißt|beißen|mordre
hören,hörte|hören|entendre
teilen,teilte|teilen|partager
erklären,erklärte|erklären|expliquer
entschuldigen|sich entschuldigen|s'excuser
entschuldigung|die Entschuldigung|excuse, pardon
füllen,füllten|füllen|remplir
gießen|arroser, verser
reden|parler
nennen|nommer, citer
stecken,steckt|stecken|se trouver dedans, enfoncer
existieren|exister
beantworten,beantwortet|beantworten|répondre à
versuchen|essayer
gegensteuern,gegenzusteuern|gegensteuern|réagir, corriger le cap
zustellen|distribuer (le courrier)
benutzen,benutzt|benutzen|utiliser
befürchten,befürchtete|befürchten|craindre
verschwinden|disparaître
zurückkommen,zurückgekommen|zurückkommen|revenir
retten,rettet|retten|sauver
leihen,geliehenes|leihen|emprunter, prêter
verändern,verändert|verändern|changer
gehören|appartenir
gewinnen,gewinnt|gewinnen|gagner
erzählen,erzählt|erzählen|raconter
bekommen,bekommt|bekommen|recevoir
passieren,passiert|passieren|se passer
berichten,berichtete|berichten|rapporter, raconter
warten|attendre
bezahlen,bezahlt|bezahlen|payer
brauchen,braucht|brauchen|avoir besoin de
kaufen|acheter
spielen,gespielt|spielen|jouer
kennen|connaître
weg|parti, loin
doch|si, pourtant
hunger|der Hunger|faim
spaß|der Spaß|plaisir, amusement
übersetzung|die Übersetzung|traduction
umzug|der Umzug|déménagement
garten|der Garten|jardin
frühstück|das Frühstück|petit déjeuner
bibliothek|die Bibliothek|bibliothèque
schlüssel|der Schlüssel|clé
e-mails|die E-Mail|e-mail
`,
};
