import { useSyncExternalStore } from "react";
import type { Place } from "./heavens";

/**
 * From where the sky is looked at, on this device. Nobody is asked where they are: the first guess
 * is the large city of the clock's time zone, and it can be changed in the observatory.
 */
export interface Town extends Place {
  name: string;
}
const T = (name: string, lat: number, lon: number): Town => ({ name, lat, lon });
export const TOWNS: Town[] = [
  T("Ajaccio", 41.93, 8.74),
  T("Alger", 36.75, 3.06),
  T("Athènes", 37.98, 23.73),
  T("Berlin", 52.52, 13.4),
  T("Besançon", 47.24, 6.02),
  T("Bordeaux", 44.84, -0.58),
  T("Brest", 48.39, -4.49),
  T("Bruxelles", 50.85, 4.35),
  T("Buenos Aires", -34.6, -58.38),
  T("Casablanca", 33.57, -7.59),
  T("Clermont-Ferrand", 45.78, 3.08),
  T("Dakar", 14.69, -17.45),
  T("Dijon", 47.32, 5.04),
  T("Dublin", 53.35, -6.26),
  T("Fort-de-France", 14.6, -61.07),
  T("Genève", 46.2, 6.14),
  T("Grenoble", 45.19, 5.72),
  T("La Rochelle", 46.16, -1.15),
  T("Le Mans", 48.0, 0.2),
  T("Lille", 50.63, 3.06),
  T("Limoges", 45.83, 1.26),
  T("Lisbonne", 38.72, -9.14),
  T("Londres", 51.51, -0.13),
  T("Los Angeles", 34.05, -118.24),
  T("Luxembourg", 49.61, 6.13),
  T("Lyon", 45.76, 4.84),
  T("Madrid", 40.42, -3.7),
  T("Marseille", 43.3, 5.37),
  T("Montpellier", 43.61, 3.88),
  T("Montréal", 45.5, -73.57),
  T("Nancy", 48.69, 6.18),
  T("Nantes", 47.22, -1.55),
  T("New York", 40.71, -74.01),
  T("Nice", 43.7, 7.27),
  T("Nouméa", -22.27, 166.44),
  T("Orléans", 47.9, 1.9),
  T("Oslo", 59.91, 10.75),
  T("Papeete", -17.54, -149.57),
  T("Paris", 48.86, 2.35),
  T("Pau", 43.3, -0.37),
  T("Perpignan", 42.69, 2.9),
  T("Québec", 46.81, -71.21),
  T("Reims", 49.26, 4.03),
  T("Rennes", 48.11, -1.68),
  T("Reykjavik", 64.15, -21.94),
  T("Rome", 41.9, 12.5),
  T("Rouen", 49.44, 1.1),
  T("Saint-Denis (Réunion)", -20.88, 55.45),
  T("Strasbourg", 48.57, 7.75),
  T("Sydney", -33.87, 151.21),
  T("Tokyo", 35.68, 139.69),
  T("Toulouse", 43.6, 1.44),
  T("Tours", 47.39, 0.69),
  T("Tunis", 36.81, 10.18),
  T("Zurich", 47.38, 8.54),
];
const ZONES: Record<string, string> = { "Europe/London": "Londres", "Europe/Lisbon": "Lisbonne", "Europe/Brussels": "Bruxelles", "America/Toronto": "Montréal", "America/Montreal": "Montréal", "Europe/Athens": "Athènes", "Africa/Algiers": "Alger", "Indian/Reunion": "Saint-Denis (Réunion)", "America/Martinique": "Fort-de-France", "Pacific/Noumea": "Nouméa", "Pacific/Tahiti": "Papeete" };

const KEY = "nocturne.sky";
function first(): Town {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as Town | null;
    if (v && Number.isFinite(v.lat) && Number.isFinite(v.lon) && Math.abs(v.lat) <= 90) return v;
  } catch {
    /* the guess, then */
  }
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone ?? "";
  const name = ZONES[zone] ?? zone.split("/").at(-1)?.replace(/_/g, " ");
  return TOWNS.find((t) => t.name === name) ?? TOWNS.find((t) => t.name === "Paris")!;
}
let town: Town | undefined;
const heard = new Set<() => void>();
export const getTown = () => (town ??= first());
export function setTown(t: Town) {
  town = t;
  localStorage.setItem(KEY, JSON.stringify(t));
  heard.forEach((l) => l());
}
export const useTown = () => useSyncExternalStore((l) => (heard.add(l), () => heard.delete(l)), getTown);
