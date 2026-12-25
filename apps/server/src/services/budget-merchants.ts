import { cleanLabel } from "./budget-import.js";
import { norm } from "./budget-money.js";

/**
 * The shops a French account meets most, known before anything is learned: the name to show, the
 * category, and for a subscription what kind of service it is (two of the same kind are worth a look).
 *
 * One line: Name | category | words of the label, several separated by commas | service.
 * "~" before words that also mean something else (a town, a common noun): recognised, but to confirm.
 * "+" before the name: sells everything or carries others' sales, its category is never taken for granted.
 */
const LIST = `
Carrefour|groceries|CARREFOUR,CRF
Carrefour City|groceries|CARREFOUR CITY,CARREFOURCITY,CRF CITY
Carrefour Market|groceries|CARREFOUR MARKET,CRF MARKET
Carrefour Express|groceries|CARREFOUR EXPRESS,CRF EXP
Carrefour Station|car|CARREFOUR STATION,CARREFOUR DAC,CARREF STATION
E.Leclerc|groceries|LECLERC,E LECLERC,CENTRE LECLERC,LECLERC DRIVE,EC LECLERC
Leclerc Station|car|LECLERC DAC,LECLERC STATION,STATION LECLERC,DAC LECLERC
Intermarché|groceries|INTERMARCHE,ITM,INTERMARCHE SUPER,INTERMARCHE EXPRESS
Intermarché Station|car|INTERMARCHE DAC,INTERMARCHE STATION,ITM STATION,STATION INTERMARCHE
Lidl|groceries|LIDL
Aldi|groceries|ALDI
Auchan|groceries|AUCHAN,AUCHAN DRIVE,MY AUCHAN,CHRONODRIVE
Auchan Station|car|AUCHAN CARBURANT,AUCHAN STATION,AUCHAN DAC
Monoprix|groceries|MONOPRIX,MONOP
Franprix|groceries|FRANPRIX
Super U|groceries|SUPER U,HYPER U,U EXPRESS,COURSES U,UTILE,SYSTEME U
Super U Station|car|STATION U,SUPER U DAC,HYPER U DAC,STATION SUPER U
Casino|groceries|CASINO SHOP,CASINO SUPERMARCHE,GEANT CASINO,PETIT CASINO,CASINO PROXIMITE,~CASINO
Netto|groceries|NETTO
Leader Price|groceries|LEADER PRICE
Cora|groceries|CORA,HYPER CORA
Match|groceries|SUPERMARCHE MATCH,SUPERMARCHES MATCH
Colruyt|groceries|COLRUYT
Spar|groceries|SPAR
Vival|groceries|VIVAL
Proxi|groceries|PROXI
Picard|groceries|PICARD,PICARD SURGELES
Thiriet|groceries|THIRIET
Biocoop|groceries|BIOCOOP
Naturalia|groceries|NATURALIA
La Vie Claire|groceries|LA VIE CLAIRE
Bio c' Bon|groceries|BIO C BON
Grand Frais|groceries|GRAND FRAIS,GRANDFRAIS
Costco|groceries|COSTCO
Metro|groceries|~METRO CASH
Marie Blachère|groceries|MARIE BLACHERE
Paul|groceries|BOULANGERIE PAUL,PAUL BOULANGERIE
Ange|groceries|BOULANGERIE ANGE
Too Good To Go|groceries|TOO GOOD TO GO,TOOGOODTOGO,TOOGOODT
HelloFresh|groceries|HELLOFRESH,HELLO FRESH|meals
Quitoque|groceries|QUITOQUE|meals
Nicolas|groceries|VINS NICOLAS
Nespresso|groceries|NESPRESSO
McDonald's|restaurants|MCDONALD,MCDONALDS,MCDONALD S,MC DONALD,MC DONALDS,MAC DONALD,MCDO,MC DO
Burger King|restaurants|BURGER KING,BURGERKING
KFC|restaurants|KFC
Quick|restaurants|~QUICK,QUICK RESTAURANT
Five Guys|restaurants|FIVE GUYS
O'Tacos|restaurants|O TACOS,OTACOS
Subway|restaurants|SUBWAY
Domino's|restaurants|DOMINO S PIZZA,DOMINOS,DOMINO S,DOMINOS PIZZA
Pizza Hut|restaurants|PIZZA HUT
Starbucks|restaurants|STARBUCKS
Columbus Café|restaurants|COLUMBUS CAFE
Pret A Manger|restaurants|PRET A MANGER
Patapain|restaurants|PATAPAIN
La Croissanterie|restaurants|LA CROISSANTERIE,CROISSANTERIE
Brioche Dorée|restaurants|BRIOCHE DOREE
La Mie Câline|restaurants|LA MIE CALINE,MIE CALINE
Class'croute|restaurants|CLASS CROUTE
Sushi Shop|restaurants|SUSHI SHOP
Pokawa|restaurants|POKAWA
Big Fernand|restaurants|BIG FERNAND
Buffalo Grill|restaurants|BUFFALO GRILL
Hippopotamus|restaurants|HIPPOPOTAMUS
Courtepaille|restaurants|COURTEPAILLE
Flunch|restaurants|FLUNCH
Léon|restaurants|LEON DE BRUXELLES
Del Arte|restaurants|DEL ARTE
Vapiano|restaurants|VAPIANO
La Pataterie|restaurants|LA PATATERIE
Uber Eats|restaurants|UBER EATS,UBEREATS,UBER EATS FR,UBER BV EATS
Deliveroo|restaurants|DELIVEROO
Just Eat|restaurants|JUST EAT,JUSTEAT
Crous|canteen|CROUS,IZLY
Selecta|canteen|SELECTA
MaxiCoffee|canteen|MAXICOFFEE,MAXI COFFEE
Sodexo|canteen|SODEXO
Elior|canteen|ELIOR
Compass|canteen|COMPASS GROUP,EUREST
API Restauration|canteen|API RESTAURATION
Swile|canteen|SWILE
Edenred|canteen|EDENRED,TICKET RESTAURANT
SNCF|transit|SNCF,SNCF CONNECT,SNCF VOYAGEURS,SNCF INTERNET,OUI SNCF,TER SNCF,SNCF TER,OUIGO,TGV INOUI,SNCF WEB MOBILE
Carte Avantage|transit|CARTE AVANTAGE
RATP|transit|RATP
Île-de-France Mobilités|transit|NAVIGO,COMUTITRES,ILE DE FRANCE MOBILITES,IDF MOBILITES|transit
TCL|transit|TCL,KEOLIS LYON
Keolis|transit|KEOLIS
Transdev|transit|TRANSDEV
Trainline|transit|TRAINLINE
BlaBlaCar|transit|BLABLACAR,BLA BLA CAR
FlixBus|transit|FLIXBUS
Uber|transit|UBER,UBER TRIP
Bolt|transit|BOLT EU,BOLT
Heetch|transit|HEETCH
Free Now|transit|FREE NOW,FREENOW
Lime|transit|LIME RIDE,~LIME
Dott|transit|DOTT
Vélib'|transit|VELIB
TotalEnergies Station|car|TOTAL ACCESS,TOTALENERGIES STATION,TOTALENERGIES RELAIS,TOTALENERGIES ACCESS,RELAIS TOTALENERGIES,RELAIS TOTAL,STATION TOTAL,TOTAL STATION,TOTAL MARKETING,~TOTAL
Esso|car|ESSO,ESSO EXPRESS
Shell|car|SHELL
BP|car|STATION BP,BP EXPRESS
Avia|car|AVIA
Eni|car|ENI STATION,AGIP
Vinci Autoroutes|car|VINCI AUTOROUTES,VINCI AUTOROUTE,COFIROUTE,ASF,ESCOTA
APRR|car|APRR,AREA AUTOROUTE,APRR AUTOROUTE
Sanef|car|SANEF,SAPN,BIP AND GO,BIPANDGO
Ulys|car|ULYS,ULYS TELEPEAGE
Indigo|car|INDIGO PARK,PARKING INDIGO,INDIGO INFRA
Effia|car|EFFIA
Q-Park|car|Q PARK,QPARK,QPF
EasyPark|car|EASYPARK
PayByPhone|car|PAYBYPHONE
Norauto|car|NORAUTO
Feu Vert|car|FEU VERT
Midas|car|MIDAS
Speedy|car|SPEEDY
Euromaster|car|EUROMASTER
Oscaro|car|OSCARO
Getaround|car|GETAROUND
Tesla|car|TESLA
Ionity|car|IONITY
Autosur|car|AUTOSUR,DEKRA,AUTOVISION,SECURITEST
EDF|energy|EDF,EDF CLIENTS PARTICULIERS|energy
Engie|energy|ENGIE|energy
TotalEnergies|energy|TOTALENERGIES,TOTAL ENERGIES,TOTAL DIRECT ENERGIE,DIRECT ENERGIE|energy
Ekwateur|energy|EKWATEUR|energy
Octopus Energy|energy|OCTOPUS ENERGY|energy
Eni gaz|energy|ENI GAS,PLENITUDE|energy
Vattenfall|energy|VATTENFALL|energy
Ilek|energy|ILEK|energy
Mint Énergie|energy|MINT ENERGIE|energy
Ohm Énergie|energy|OHM ENERGIE|energy
Enercoop|energy|ENERCOOP|energy
Veolia|energy|VEOLIA,VEOLIA EAU
Suez|energy|SUEZ EAU,SUEZ,LYONNAISE DES EAUX
Saur|energy|SAUR
Eau de Paris|energy|EAU DE PARIS
Foncia|rent|FONCIA
Nexity|rent|NEXITY
Citya|rent|CITYA
Orpi|rent|ORPI
Century 21|rent|CENTURY 21
Studéa|rent|STUDEA
Les Estudines|rent|ESTUDINES
CDC Habitat|rent|CDC HABITAT,ADOMA
Action Logement|rent|ACTION LOGEMENT
Free|phone|FREE TELECOM,FREE HAUT DEBIT,FREEBOX,FREE,FREE FIBRE|internet
Free Mobile|phone|FREE MOBILE|mobile
Orange|phone|ORANGE SA,ORANGE FRANCE,ORANGE MOBILE,ORANGE INTERNET,~ORANGE|mobile
Sosh|phone|SOSH|mobile
SFR|phone|SFR,SFR MOBILE,SFR FIBRE|mobile
RED by SFR|phone|RED BY SFR|mobile
Bouygues Telecom|phone|BOUYGUES TELECOM,BOUYGUES,BOUYGUESTELECOM,B AND YOU|mobile
La Poste Mobile|phone|LA POSTE MOBILE,LAPOSTEMOBILE|mobile
NRJ Mobile|phone|NRJ MOBILE|mobile
Prixtel|phone|PRIXTEL|mobile
Lebara|phone|LEBARA|mobile
Lycamobile|phone|LYCAMOBILE|mobile
Coriolis|phone|CORIOLIS TELECOM|mobile
Netflix|streaming|NETFLIX,NETFLIX COM|video
Disney+|streaming|DISNEY PLUS,DISNEYPLUS,DISNEY|video
Prime Video|streaming|PRIME VIDEO,PRIMEVIDEO|video
Disney Voyages|travel|DISNEY PACKAGES
Canal+|streaming|CANAL PLUS,CANAL,CANALPLUS,MYCANAL,GROUPE CANAL|video
Max|streaming|HBO MAX,HELP MAX COM,MAX COM|video
Paramount+|streaming|PARAMOUNT PLUS,PARAMOUNTPLUS,PARAMOUNT|video
Apple TV|streaming|APPLE TV|video
Crunchyroll|streaming|CRUNCHYROLL|video
ADN|streaming|ADN ANIMATION,ANIMATION DIGITAL|video
Molotov|streaming|MOLOTOV|video
TF1+|streaming|TF1 PLUS,TF1 MAX|video
DAZN|streaming|DAZN|video
beIN Sports|streaming|BEIN SPORTS,BEIN|video
Ligue 1+|streaming|LIGUE 1 PLUS,LIGUE1 PLUS|video
YouTube Premium|streaming|YOUTUBE PREMIUM,YOUTUBEPREMIUM,GOOGLE YOUTUBE,YOUTUBE|video
Twitch|streaming|TWITCH,TWITCHINTERACTIVE
Spotify|streaming|SPOTIFY|music
Deezer|streaming|DEEZER|music
Apple Music|streaming|APPLE MUSIC|music
Tidal|streaming|TIDAL|music
Qobuz|streaming|QOBUZ|music
SoundCloud|streaming|SOUNDCLOUD|music
Audible|streaming|AUDIBLE|books
Kindle|streaming|KINDLE UNLTD,KINDLE UNLIMITED,KINDLE|books
Kobo|streaming|KOBO|books
Le Monde|software|LE MONDE,LEMONDE|news
Mediapart|software|MEDIAPART|news
L'Équipe|software|L EQUIPE,LEQUIPE|news
Le Figaro|software|LE FIGARO,LEFIGARO|news
Libération|software|LIBERATION|news
Ouest-France|software|OUEST FRANCE|news
Cafeyn|software|CAFEYN|news
Apple|software|APPLE COM BILL,APPLE COM,APPLE CORK,APPLE SERVICES,APL ITUNES,ITUNES|store
iCloud+|software|ICLOUD|cloud
Google One|software|GOOGLE ONE,GOOGLE STORAGE|cloud
Google Play|software|GOOGLE PLAY,GOOGLEPLAY
Google|software|GOOGLE
Dropbox|software|DROPBOX|cloud
Microsoft|software|MICROSOFT 365,MICROSOFT OFFICE,MICROSOFT,MSFT|office
OpenAI|software|OPENAI,CHATGPT|ai
Anthropic|software|ANTHROPIC,CLAUDE AI|ai
Mistral AI|software|MISTRAL AI|ai
Perplexity|software|PERPLEXITY|ai
Midjourney|software|MIDJOURNEY|ai
GitHub|software|GITHUB
JetBrains|software|JETBRAINS
Cursor|software|CURSOR AI,CURSOR USAGE,ANYSPHERE|ai
Notion|software|NOTION LABS,NOTION
Figma|software|FIGMA
Canva|software|CANVA
Adobe|software|ADOBE|creative
OVHcloud|software|OVH,OVHCLOUD,OVH SAS|hosting
Hetzner|software|HETZNER|hosting
Scaleway|software|SCALEWAY|hosting
Infomaniak|software|INFOMANIAK|hosting
Gandi|software|GANDI|hosting
Ionos|software|IONOS|hosting
Hostinger|software|HOSTINGER|hosting
DigitalOcean|software|DIGITALOCEAN|hosting
Cloudflare|software|CLOUDFLARE|hosting
NordVPN|software|NORDVPN,NORD VPN,NORDSECURITY|vpn
Surfshark|software|SURFSHARK|vpn
Proton|software|PROTON,PROTONMAIL|vpn
ExpressVPN|software|EXPRESSVPN|vpn
AirVPN|software|AIRVPN|vpn
Mullvad|software|MULLVAD|vpn
Bitwarden|software|BITWARDEN|passwords
1Password|software|1PASSWORD|passwords
Dashlane|software|DASHLANE|passwords
Duolingo|software|DUOLINGO|languages
Babbel|software|BABBEL|languages
Tinder|software|TINDER|dating
LinkedIn|software|LINKEDIN
Discord|software|DISCORD
Patreon|software|PATREON
Tipeee|software|TIPEEE
Steam|games|STEAM,STEAMGAMES,STEAMPOWERED,STEAM PURCHASE,VALVE
PlayStation|games|PLAYSTATION,PLAYSTATION NETWORK,PLAYSTATIONNETWORK,SONY INTERACTIVE|gaming
Xbox|games|XBOX,XBOX GAME PASS,MICROSOFT XBOX|gaming
Nintendo|games|NINTENDO|gaming
Epic Games|games|EPIC GAMES,EPICGAMES
Riot Games|games|RIOT GAMES,RIOTGAMES
Blizzard|games|BLIZZARD,BATTLE NET
Ubisoft|games|UBISOFT|gaming
Electronic Arts|games|ELECTRONIC ARTS,EA SWISS
GOG|games|GOG COM,GOG
Instant Gaming|games|INSTANT GAMING,INSTANTGAMING
Micromania|games|MICROMANIA
GeForce Now|games|GEFORCE NOW,NVIDIA|gaming
Humble Bundle|games|HUMBLE BUNDLE,HUMBLEBUNDLE
Roblox|games|ROBLOX
NitroServ|games|NITROSERV
Mojang|games|MOJANG,MINECRAFT
UGC|leisure|UGC,UGC ILLIMITE|cinema
Pathé|leisure|PATHE,CINEPASS,GAUMONT PATHE,LES CINEMAS PATHE GAUMONT|cinema
Gaumont|leisure|GAUMONT|cinema
CGR|leisure|CGR CINEMAS,CINEMA CGR,MEGA CGR|cinema
Kinepolis|leisure|KINEPOLIS|cinema
MK2|leisure|MK2|cinema
Ticketmaster|leisure|TICKETMASTER
Fnac Spectacles|leisure|FNAC SPECTACLES,FRANCE BILLET
Shotgun|leisure|SHOTGUN
Dice|leisure|DICE FM
Billetweb|leisure|BILLETWEB
Parc Astérix|leisure|PARC ASTERIX
Disneyland Paris|leisure|DISNEYLAND,EURO DISNEY
Futuroscope|leisure|FUTUROSCOPE
Puy du Fou|leisure|PUY DU FOU
FDJ|leisure|FDJ,FRANCAISE DES JEUX,PARIONS SPORT
Betclic|leisure|BETCLIC
Winamax|leisure|WINAMAX
PMU|leisure|PMU
Basic-Fit|sport|BASIC FIT,BASICFIT|gym
Fitness Park|sport|FITNESS PARK,FITNESSPARK|gym
KeepCool|sport|KEEPCOOL,KEEP COOL|gym
L'Orange Bleue|sport|ORANGE BLEUE,L ORANGE BLEUE|gym
On Air|sport|ON AIR FITNESS|gym
Neoness|sport|NEONESS|gym
Gymlib|sport|GYMLIB|gym
Decathlon|sport|DECATHLON
Intersport|sport|INTERSPORT
Go Sport|sport|GO SPORT
Strava|sport|STRAVA|sports-app
Garmin|sport|GARMIN
Airbnb|travel|AIRBNB
Booking.com|travel|BOOKING,BOOKING COM,HOTEL AT BOOKING
Hotels.com|travel|HOTELS COM
Accor|travel|ACCOR,IBIS,NOVOTEL,MERCURE HOTEL
B&B Hotels|travel|B B HOTEL,B B HOTELS,BB HOTEL
Campanile|travel|CAMPANILE,LOUVRE HOTELS
Abritel|travel|ABRITEL
Air France|travel|AIR FRANCE,AIRFRANCE
Transavia|travel|TRANSAVIA
easyJet|travel|EASYJET
Ryanair|travel|RYANAIR
Vueling|travel|VUELING
Volotea|travel|VOLOTEA
Kiwi|travel|KIWI COM
Opodo|travel|OPODO
Expedia|travel|EXPEDIA
Eurostar|travel|EUROSTAR,THALYS
Hertz|travel|HERTZ
Europcar|travel|EUROPCAR
Sixt|travel|SIXT
Avis|travel|AVIS LOCATION,AVIS BUDGET
Zara|clothes|ZARA
H&M|clothes|H M,HENNES MAURITZ,H M HENNES
Uniqlo|clothes|UNIQLO
Kiabi|clothes|KIABI
Primark|clothes|PRIMARK
Celio|clothes|CELIO
Jules|clothes|JULES,BRICE JULES
Bershka|clothes|BERSHKA
Pull&Bear|clothes|PULL BEAR,PULL AND BEAR
Mango|clothes|MANGO
Levi's|clothes|LEVI S,LEVIS
Lacoste|clothes|LACOSTE
Nike|clothes|NIKE
Adidas|clothes|ADIDAS
Foot Locker|clothes|FOOT LOCKER
Courir|clothes|COURIR
JD Sports|clothes|JD SPORTS
Zalando|clothes|ZALANDO
ASOS|clothes|ASOS
Shein|clothes|SHEIN
La Redoute|clothes|LA REDOUTE,LAREDOUTE
Vinted|clothes|VINTED,MANGOPAY VINTED
Jennyfer|clothes|JENNYFER
Etam|clothes|ETAM
Gémo|clothes|GEMO
La Halle|clothes|LA HALLE
Chaussea|clothes|CHAUSSEA
Eram|clothes|ERAM
Veepee|clothes|VEEPEE,VENTE PRIVEE
LDLC|tech|LDLC
Materiel.net|tech|MATERIEL NET
Top Achat|tech|TOP ACHAT,TOPACHAT
Boulanger|tech|BOULANGER
Darty|tech|DARTY
Fnac|tech|FNAC
Back Market|tech|BACK MARKET,BACKMARKET
Apple Store|tech|APPLE STORE,APPLE RETAIL
Rue du Commerce|tech|RUE DU COMMERCE
Cybertek|tech|CYBERTEK,GROSBILL
Electro Dépôt|tech|ELECTRO DEPOT
Ikea|home|IKEA
Leroy Merlin|home|LEROY MERLIN
Castorama|home|CASTORAMA
Brico Dépôt|home|BRICO DEPOT
Bricomarché|home|BRICOMARCHE
Bricorama|home|BRICORAMA
Mr.Bricolage|home|MR BRICOLAGE
ManoMano|home|MANOMANO
Conforama|home|CONFORAMA
But|home|BUT MEUBLES,MAGASIN BUT,BUT INTERNATIONAL
Maisons du Monde|home|MAISONS DU MONDE,MAISON DU MONDE
Truffaut|home|TRUFFAUT
Jardiland|home|JARDILAND
Botanic|home|BOTANIC
Gifi|home|GIFI
Centrakor|home|CENTRAKOR
La Foir'Fouille|home|LA FOIR FOUILLE,FOIR FOUILLE
Hema|home|HEMA
Zara Home|home|ZARA HOME
Søstrene Grene|home|SOSTRENE GRENE
Flying Tiger|home|FLYING TIGER
+Amazon|shopping|AMAZON,AMZN,AMZ,AMAZON EU,AMAZON PAYMENTS,AMZN MKTP
Amazon Prime|streaming|AMAZON PRIME,AMZNPRIME,PRIME FR,AMAZON PRIME FR|video
+TikTok Shop|shopping|TIKTOK SHOP
+Cdiscount|shopping|CDISCOUNT
+AliExpress|shopping|ALIEXPRESS,ALIPAY
+Temu|shopping|TEMU
+eBay|shopping|EBAY
+Leboncoin|shopping|LEBONCOIN,LE BON COIN,LBC FRANCE
+Rakuten|shopping|RAKUTEN,PRICEMINISTER
+PayPal|shopping|PAYPAL
+SumUp|shopping|SUMUP
+Zettle|shopping|ZETTLE,IZETTLE
+Lydia|shopping|LYDIA
+Wero|shopping|WERO
+Klarna|shopping|KLARNA
+Alma|shopping|GETALMA
Etsy|gifts|ETSY
Action|shopping|~ACTION
Normal|shopping|NORMAL FRANCE
Cultura|leisure|CULTURA
Gibert|leisure|GIBERT
Furet du Nord|leisure|FURET DU NORD
Nature & Découvertes|gifts|NATURE ET DECOUVERTES,NATURE DECOUVERTES
LEGO|shopping|LEGO
La Chaise Longue|gifts|LA CHAISE LONGUE
King Jouet|gifts|KING JOUET
JouéClub|gifts|JOUECLUB,JOUE CLUB
Interflora|gifts|INTERFLORA
La Poste|shopping|LA POSTE,COLISSIMO,CHRONOPOST
Mondial Relay|shopping|MONDIAL RELAY
Relay|leisure|RELAY FRANCE
Doctolib|health|DOCTOLIB
Optic 2000|health|OPTIC 2000
Krys|health|KRYS
Alain Afflelou|health|AFFLELOU
Biogroup|health|BIOGROUP
Cerballiance|health|CERBALLIANCE
Sephora|care|SEPHORA
Yves Rocher|care|YVES ROCHER
Nocibé|care|NOCIBE
Marionnaud|care|MARIONNAUD
Rituals|care|RITUALS
The Body Shop|care|BODY SHOP
Jean Louis David|care|JEAN LOUIS DAVID
Franck Provost|care|FRANCK PROVOST
Tchip|care|TCHIP
Dessange|care|DESSANGE
Planity|care|PLANITY
OpenClassrooms|studies|OPENCLASSROOMS|courses
Udemy|studies|UDEMY
Coursera|studies|COURSERA|courses
CVEC|studies|CVEC
Bureau Vallée|studies|BUREAU VALLEE
Impôts|taxes|DGFIP,DIRECTION GENERALE DES FINANCES PUBLIQUES,IMPOT,IMPOTS,TRESOR PUBLIC,DRFIP,DDFIP
Amende|taxes|AMENDE,ANTAI,AMENDE GOUV
ANTS|taxes|ANTS
MAIF|insurance|MAIF|insurance
MACIF|insurance|MACIF|insurance
MAAF|insurance|MAAF|insurance
GMF|insurance|GMF|insurance
MMA|insurance|MMA,MMA IARD|insurance
Matmut|insurance|MATMUT|insurance
AXA|insurance|AXA,AXA FRANCE|insurance
Allianz|insurance|ALLIANZ|insurance
Groupama|insurance|GROUPAMA|insurance
Generali|insurance|GENERALI|insurance
Pacifica|insurance|PACIFICA|insurance
Direct Assurance|insurance|DIRECT ASSURANCE|insurance
Luko|home-insurance|LUKO|home-insurance
Leocare|insurance|LEOCARE|insurance
Lovys|home-insurance|LOVYS|home-insurance
Acheel|insurance|ACHEEL|insurance
Alan|insurance|ALAN SA,ALAN INSURANCE,~ALAN|health-insurance
Harmonie Mutuelle|insurance|HARMONIE MUTUELLE|health-insurance
MGEN|insurance|MGEN|health-insurance
Malakoff Humanis|insurance|MALAKOFF HUMANIS,MALAKOFF|health-insurance
AG2R|insurance|AG2R|health-insurance
Apicil|insurance|APICIL|health-insurance
Heyme|insurance|HEYME|health-insurance
LMDE|insurance|LMDE|health-insurance
April|insurance|APRIL ASSURANCES,APRIL SANTE|insurance
SPB|insurance|SPB|insurance
Mondial Assistance|insurance|MONDIAL ASSISTANCE
Unicef|gifts|UNICEF|donation
Croix-Rouge|gifts|CROIX ROUGE|donation
Médecins sans frontières|gifts|MEDECINS SANS FRONTIERES|donation
Restos du Cœur|gifts|RESTOS DU COEUR,RESTAURANTS DU COEUR|donation
HelloAsso|gifts|HELLOASSO
Greenpeace|gifts|GREENPEACE|donation
Wikimedia|gifts|WIKIMEDIA
`;

/** Money coming in, by who sends it. */
const INCOME = `
CAF|benefits|CAF,CNAF,ALLOCATIONS FAMILIALES
Crous|benefits|CROUS
France Travail|benefits|FRANCE TRAVAIL,POLE EMPLOI
ASP|benefits|AGENCE DE SERVICES ET DE PAIEMENT,ASP
Action Logement|benefits|ACTION LOGEMENT
Assurance maladie|refunds|CPAM,ASSURANCE MALADIE,CAISSE PRIMAIRE,C P A M
Impôts|refunds|DGFIP,DRFIP,DDFIP,DIRECTION GENERALE DES FINANCES PUBLIQUES
Vinted|other-income|VINTED,MANGOPAY VINTED
Leboncoin|other-income|LEBONCOIN,LBC FRANCE
`;

export interface Merchant {
  name: string;
  category: string;
  service: string | null;
  /** Its category is only a starting point. */
  mixed: boolean;
}
interface Entry extends Merchant {
  words: string;
  weak: boolean;
}
const parse = (text: string): Entry[] =>
  text
    .trim()
    .split("\n")
    .flatMap((l) => {
      const [name, category, words, service] = l.split("|") as [string, string, string, string | undefined];
      const mixed = name.startsWith("+");
      return words.split(",").map((w) => ({ name: name.replace(/^\+/, ""), category, service: service ?? null, mixed, weak: w.startsWith("~"), words: w.replace(/^~/, "") }));
    });

/** By first word, so a label is compared with a handful of entries only. */
function index(list: Entry[]) {
  const by = new Map<string, Entry[]>();
  for (const e of list) {
    const k = e.words.split(" ")[0]!;
    by.set(k, [...(by.get(k) ?? []), e]);
  }
  return by;
}
const OUT = index(parse(LIST));
const IN = index(parse(INCOME));
/** A certain name before a doubtful one, the shop before who carried the payment, then the longest. */
const better = (a: Entry, b: Entry | null) => !b || Number(b.weak) - Number(a.weak) || Number(b.mixed) - Number(a.mixed) || a.words.length - b.words.length;

export interface Found extends Merchant {
  /** Recognised by a word that can mean something else. */
  weak: boolean;
}
const BY_TRANSFER = new Set(["energy", "rent", "phone", "insurance", "home-insurance", "taxes", "benefits", "refunds", "other-income", "studies"]);
const cache = new Map<string, Found | null>();
/** The shop behind a bank label, or null. A refund comes from the shop that was paid. */
export function merchantOf(raw: string, cents = -1): Found | null {
  const key = `${cents < 0 ? "-" : "+"}${raw}`;
  const known = cache.get(key);
  if (known !== undefined) return known;
  if (cache.size > 20_000) cache.clear();
  const words = norm(raw).split(" ");
  const find = (by: Map<string, Entry[]>) => {
    let best: Entry | null = null;
    for (let i = 0; i < words.length; i++)
      for (const e of by.get(words[i]!) ?? []) {
        const n = e.words.split(" ").length;
        if (words.slice(i, i + n).join(" ") === e.words && Number(better(e, best)) > 0) best = e;
      }
    return best as Entry | null;
  };
  let e = (cents > 0 ? find(IN) : null) ?? find(OUT);
  // "VIREMENT JULES MARTIN" goes to a person, not to a shop: only what is paid by transfer is looked for.
  if (e && /^(VIR|VIREMENT|VRT)\b/.test(words.join(" ")) && !BY_TRANSFER.has(e.category)) e = null;
  // The fuel pumps of a supermarket have their own card terminal.
  if (e?.category === "groceries" && words.includes("DAC")) e = { ...e, name: `${e.name} Station`, category: "car" };
  // The same name sells power and petrol: by card, it is a petrol station.
  if (e?.name === "TotalEnergies" && words.some((w) => w === "CARTE" || w === "CB")) e = OUT.get("TOTAL")?.find((x) => x.words === "TOTAL ACCESS") ?? e;
  const out = e && { name: e.name, category: e.category, service: e.service, mixed: e.mixed, weak: e.weak };
  cache.set(key, out);
  return out;
}
export const merchantNamed = (name: string): Merchant | null => BY_NAME.get(norm(name)) ?? null;
const BY_NAME = new Map([...OUT.values()].flat().map((e) => [norm(e.name), e as Merchant]));
export const MERCHANTS = BY_NAME.size;

/** Who only carries the payment: the shop is what comes after ("SUMUP *LE FOURNIL"). */
const CARRIERS = new Set(["PayPal", "SumUp", "Zettle", "Lydia", "Wero", "Klarna", "Alma"]);
/** The name to show for a bank label. */
export function shopName(raw: string, cents = -1): string {
  const m = merchantOf(raw, cents);
  const clean = cleanLabel(raw);
  if (!m || m.weak) return clean;
  if (!CARRIERS.has(m.name)) return m.name;
  const rest = clean.replace(new RegExp(`^\\s*(${m.name}|izettle)\\s*`, "i"), "").trim();
  return norm(rest).replace(/[^A-Z]/g, "").length >= 3 ? rest : m.name;
}
/** What its logo is asked by: a known shop, never who only carried the payment. */
export function brandOf(raw: string, cents = -1): string | null {
  const m = merchantOf(raw, cents);
  return m && !m.weak && !CARRIERS.has(m.name) ? m.name : null;
}

/** What the bank writes around the name: the kind of payment says something when nobody is recognised. */
const WORDS: [RegExp, string, "-" | "+" | ""][] = [
  [/\b(SALAIRE|SALAIRES|PAIE|PAYE|REMUNERATION|APPOINTEMENTS|GRATIFICATION)\b/, "salary", "+"],
  [/\b(APL|BOURSE|PRIME D ACTIVITE|PRIME|ALLOCATION)\b/, "benefits", "+"],
  [/\b(MUTUELLE|SECU|SECURITE SOCIALE|REMBOURSEMENT|REMBOURST|AVOIR)\b/, "refunds", "+"],
  [/\b(INTERETS|INTERET)\b/, "other-income", "+"],
  [/\b(REMBOURSEMENT DE PRET|ECHEANCE PRET|PRET|CREDIT IMMOBILIER)\b/, "loans", "-"],
  [/\b(LOYER|LOYERS|AGENCE IMMOBILIERE|RESIDENCE|BAILLEUR|QUITTANCE)\b/, "rent", "-"],
  [/\b(EAU DE|REGIE DES EAUX|SYNDICAT DES EAUX|ELECTRICITE)\b/, "energy", "-"],
  [/\b(BOULANGERIE|BOUCHERIE|PRIMEUR|EPICERIE|FROMAGERIE|SUPERMARCHE|SUPERETTE|FOURNIL|ALIMENTATION)\b/, "groceries", "-"],
  [/\b(RESTAURANT|RESTAURATION|BURGER|PIZZA|PIZZERIA|SUSHI|KEBAB|TACOS|BRASSERIE|CAFE|BISTROT|BISTRO|BAR|PUB|CREPERIE|SNACK|TRAITEUR|FOOD)\b/, "restaurants", "-"],
  [/\b(CANTINE|SELF)\b/, "canteen", "-"],
  [/\b(RETRAIT|DAB|DISTRIBUTEUR|GAB)\b/, "cash", "-"],
  [/\b(TAXI|VTC|TRAMWAY|BUS|METRO)\b/, "transit", "-"],
  [/\b(STATION SERVICE|CARBURANT|PEAGE|AUTOROUTE|AUTOROUTES|PARKING|GARAGE|CARROSSERIE|CONTROLE TECHNIQUE)\b/, "car", "-"],
  [/\b(CINEMA|THEATRE|CONCERT|MUSEE|BOWLING|ESCAPE|LIBRAIRIE)\b/, "leisure", "-"],
  [/\b(FITNESS|SALLE DE SPORT|PISCINE|ESCALADE)\b/, "sport", "-"],
  [/\b(HOTEL|AUBERGE|CAMPING|GITE)\b/, "travel", "-"],
  [/\b(PHARMACIE|DOCTEUR|DR|LABORATOIRE|DENTISTE|OPTICIEN|KINE|CLINIQUE|HOPITAL|MEDECIN|INFIRMIER)\b/, "health", "-"],
  [/\b(COIFFEUR|COIFFURE|BARBER|BARBIER|INSTITUT|ESTHETIQUE)\b/, "care", "-"],
  [/\b(COTISATION|COMMISSION|COMMISSIONS|FRAIS BANCAIRES|FRAIS|AGIOS|INTERETS DEBITEURS|OFFRE ESSENTIEL|OFFRE PREMIUM)\b/, "bank-fees", "-"],
  [/\b(ASSURANCE HABITATION|ASS HABITATION|MRH)\b/, "home-insurance", "-"],
  [/\b(ASSURANCE|ASSURANCES|MUTUELLE|PREVOYANCE)\b/, "insurance", "-"],
  [/\b(FLEURISTE|FLEURS)\b/, "gifts", "-"],
  [/\b(ECOLE|UNIVERSITE|SCOLARITE|FORMATION)\b/, "studies", "-"],
];
/** Those that mean one thing only. */
const PLAIN = /^(SALAIRES?|LOYERS?|BOULANGERIE|BOUCHERIE|FROMAGERIE|SUPERMARCHE|SUPERETTE|RESTAURANT|PIZZERIA|KEBAB|SUSHI|CREPERIE|CINEMA|PHARMACIE|DENTISTE|OPTICIEN|CAMPING|COIFFEUR|COIFFURE|PEAGE|PARKING|CANTINE|RETRAIT|DAB|LIBRAIRIE|FLEURISTE|APL)$/;
const TO_SAVINGS = /\b(LIVRET A|LIVRET BLEU|LIVRET JEUNE|LIVRET|LDDS|LDD|LEP|PEL|CEL|PEA|EPARGNE)\b/;
export function wordOf(raw: string, cents: number): { categoryId: string; word: string; sure: boolean } | null {
  const s = norm(raw);
  const put = /^(VIR|VIREMENT|VRT)\b/.test(s) && !/\b(INTERETS?|SALARIALE)\b/.test(s) ? TO_SAVINGS.exec(s) : null;
  if (put) return { categoryId: "saving", word: put[0], sure: put[0] !== "EPARGNE" };
  for (const [re, categoryId, sign] of WORDS) {
    if (sign !== "" && (sign === "+") !== cents > 0) continue;
    const m = re.exec(s);
    if (m) return { categoryId, word: m[0], sure: PLAIN.test(m[0]) };
  }
  return null;
}
