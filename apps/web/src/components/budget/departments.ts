/** The French departments, by the region people name: "Bretagne", "35" and "Ille-et-Vilaine" all lead to the same bank. */
const REGIONS: Record<string, string> = {
  "Auvergne-Rhône-Alpes": "01 Ain,03 Allier,07 Ardèche,15 Cantal,26 Drôme,38 Isère,42 Loire,43 Haute-Loire,63 Puy-de-Dôme,69 Rhône,73 Savoie,74 Haute-Savoie",
  "Bourgogne-Franche-Comté": "21 Côte-d'Or,25 Doubs,39 Jura,58 Nièvre,70 Haute-Saône,71 Saône-et-Loire,89 Yonne,90 Territoire de Belfort",
  Bretagne: "22 Côtes-d'Armor,29 Finistère,35 Ille-et-Vilaine,56 Morbihan",
  "Centre-Val de Loire": "18 Cher,28 Eure-et-Loir,36 Indre,37 Indre-et-Loire,41 Loir-et-Cher,45 Loiret",
  Corse: "2A Corse-du-Sud,2B Haute-Corse",
  "Grand Est": "08 Ardennes,10 Aube,51 Marne,52 Haute-Marne,54 Meurthe-et-Moselle,55 Meuse,57 Moselle,67 Bas-Rhin,68 Haut-Rhin,88 Vosges",
  "Hauts-de-France": "02 Aisne,59 Nord,60 Oise,62 Pas-de-Calais,80 Somme",
  "Île-de-France": "75 Paris,77 Seine-et-Marne,78 Yvelines,91 Essonne,92 Hauts-de-Seine,93 Seine-Saint-Denis,94 Val-de-Marne,95 Val-d'Oise",
  Normandie: "14 Calvados,27 Eure,50 Manche,61 Orne,76 Seine-Maritime",
  "Nouvelle-Aquitaine": "16 Charente,17 Charente-Maritime,19 Corrèze,23 Creuse,24 Dordogne,33 Gironde,40 Landes,47 Lot-et-Garonne,64 Pyrénées-Atlantiques,79 Deux-Sèvres,86 Vienne,87 Haute-Vienne",
  Occitanie: "09 Ariège,11 Aude,12 Aveyron,30 Gard,31 Haute-Garonne,32 Gers,34 Hérault,46 Lot,48 Lozère,65 Hautes-Pyrénées,66 Pyrénées-Orientales,81 Tarn,82 Tarn-et-Garonne",
  "Pays de la Loire": "44 Loire-Atlantique,49 Maine-et-Loire,53 Mayenne,72 Sarthe,85 Vendée",
  "Provence-Alpes-Côte d'Azur": "04 Alpes-de-Haute-Provence,05 Hautes-Alpes,06 Alpes-Maritimes,13 Bouches-du-Rhône,83 Var,84 Vaucluse",
  "Outre-mer": "971 Guadeloupe,972 Martinique,973 Guyane,974 La Réunion,976 Mayotte",
};
const ALL = Object.entries(REGIONS).flatMap(([region, list]) =>
  list.split(",").map((d) => {
    const at = d.indexOf(" ");
    return { code: d.slice(0, at), name: d.slice(at + 1), region };
  }),
);
const NAMES = new Map(ALL.map((d) => [d.code, d.name]));
export const departmentName = (code: string) => NAMES.get(code) ?? code;
export const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
/** The departments someone means: a number, a postcode, a name or a region. Empty when it is none of these. */
export function departmentsOf(typed: string): string[] {
  const q = fold(typed);
  if (/^\d{5}$/.test(q)) return ALL.filter((d) => q.startsWith(d.code) || (q.startsWith("20") && d.region === "Corse")).map((d) => d.code);
  if (/^(\d{2,3}|2[ab])$/.test(q)) return ALL.filter((d) => d.code.toLowerCase() === q).map((d) => d.code);
  if (q.length < 3) return [];
  const exact = ALL.filter((d) => fold(d.name) === q);
  return (exact.length ? exact : ALL.filter((d) => fold(d.name).startsWith(q) || fold(d.region).startsWith(q))).map((d) => d.code);
}
