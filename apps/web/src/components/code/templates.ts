import type { MessageKey } from "../../i18n";

/** Small complete programs to start from: several files, and something to type when they read it. */
export interface Template {
  id: MessageKey;
  lang: "python" | "node" | "bash" | "powershell";
  entry: string;
  files: Record<string, string>;
  stdin?: string;
}

export const TEMPLATES: Template[] = [
  {
    id: "forge.tpl.tests",
    lang: "python",
    entry: "main.py",
    files: {
      "main.py": 'import unittest\n\nif __name__ == "__main__":\n    unittest.main(module="test_panier", verbosity=2)\n',
      "panier.py": 'class Panier:\n    def __init__(self):\n        self.lignes = {}\n\n    def ajouter(self, nom, prix, quantite=1):\n        if quantite < 1:\n            raise ValueError("quantité invalide")\n        _, deja = self.lignes.get(nom, (prix, 0))\n        self.lignes[nom] = (prix, deja + quantite)\n\n    def total(self):\n        return sum(prix * n for prix, n in self.lignes.values())\n',
      "test_panier.py": 'import unittest\n\nfrom panier import Panier\n\n\nclass TestPanier(unittest.TestCase):\n    def test_total(self):\n        p = Panier()\n        p.ajouter("thé", 4, 2)\n        p.ajouter("thé", 4)\n        self.assertEqual(p.total(), 12)\n\n    def test_quantite_refusee(self):\n        with self.assertRaises(ValueError):\n            Panier().ajouter("thé", 4, 0)\n',
    },
  },
  {
    id: "forge.tpl.algo",
    lang: "python",
    entry: "main.py",
    stdin: "8 3 5 1 9 2\n",
    files: {
      "main.py": 'from time import perf_counter\n\nfrom tris import tri_fusion, tri_insertion\n\nvaleurs = [int(x) for x in input().split()]\nfor tri in (tri_insertion, tri_fusion):\n    debut = perf_counter()\n    resultat = tri(valeurs)\n    print(f"{tri.__name__:15} {resultat}  {(perf_counter() - debut) * 1e6:.0f} µs")\n    assert resultat == sorted(valeurs)\n',
      "tris.py": "def tri_insertion(t):\n    t = list(t)\n    for i in range(1, len(t)):\n        x, j = t[i], i\n        while j and t[j - 1] > x:\n            t[j] = t[j - 1]\n            j -= 1\n        t[j] = x\n    return t\n\n\ndef tri_fusion(t):\n    if len(t) < 2:\n        return list(t)\n    m = len(t) // 2\n    a, b, r = tri_fusion(t[:m]), tri_fusion(t[m:]), []\n    while a and b:\n        r.append((a if a[0] <= b[0] else b).pop(0))\n    return r + a + b\n",
    },
  },
  {
    id: "forge.tpl.csv",
    lang: "python",
    entry: "main.py",
    files: {
      "main.py": 'import csv\nfrom collections import defaultdict\n\ntotaux = defaultdict(float)\nwith open("ventes.csv", encoding="utf-8", newline="") as f:\n    for ligne in csv.DictReader(f):\n        totaux[ligne["ville"]] += float(ligne["montant"])\n\nfor ville, montant in sorted(totaux.items(), key=lambda x: -x[1]):\n    print(f"{ville:10} {montant:8.2f}")\n',
      "ventes.csv": "ville,montant\nLyon,12.50\nNantes,8.00\nLyon,31.20\nLille,5.75\n",
    },
  },
  {
    id: "forge.tpl.nodeTests",
    lang: "node",
    entry: "main.js",
    files: {
      "main.js": 'const assert = require("node:assert/strict");\nconst { test } = require("node:test");\nconst { slug } = require("./slug.js");\n\ntest("enlève les accents et les espaces", () => {\n  assert.equal(slug("  Été à la mer "), "ete-a-la-mer");\n});\ntest("texte vide", () => {\n  assert.equal(slug(""), "");\n});\n',
      "slug.js": 'exports.slug = (s) =>\n  s\n    .normalize("NFD")\n    .replace(/\\p{M}/gu, "")\n    .toLowerCase()\n    .replace(/[^a-z0-9]+/g, "-")\n    .replace(/^-|-$/g, "");\n',
    },
  },
  {
    id: "forge.tpl.input",
    lang: "node",
    entry: "main.js",
    stdin: "3\n4 5\n10 -2\n7 7\n",
    files: {
      "main.js": 'const [n, ...lignes] = require("node:fs").readFileSync(0, "utf8").trim().split("\\n");\nfor (const ligne of lignes.slice(0, Number(n))) {\n  const [a, b] = ligne.split(" ").map(Number);\n  console.log(a + b);\n}\n',
    },
  },
  {
    id: "forge.tpl.bash",
    lang: "bash",
    entry: "main.sh",
    stdin: "erreur disque plein\ninfo démarrage\nerreur réseau\n",
    files: {
      "main.sh": '#!/usr/bin/env bash\nset -euo pipefail\n\n# Compte les lignes par niveau.\ndeclare -A n\nwhile read -r niveau _; do\n  n[$niveau]=$(( ${n[$niveau]:-0} + 1 ))\ndone\nfor k in "${!n[@]}"; do\n  printf "%-8s %d\\n" "$k" "${n[$k]}"\ndone | sort\n',
    },
  },
  {
    id: "forge.tpl.ps",
    lang: "powershell",
    entry: "main.ps1",
    files: {
      "main.ps1": '. "$PSScriptRoot/outils.ps1"\n\n$machines = Import-Csv "$PSScriptRoot/machines.csv"\n$machines | Where-Object { [int]$_.memoire -lt 8 } | ForEach-Object { Write-Alerte $_.nom $_.memoire }\n',
      "outils.ps1": 'function Write-Alerte([string]$Nom, [int]$Memoire) {\n  Write-Output "$Nom : $Memoire Go, à augmenter"\n}\n',
      "machines.csv": "nom,memoire\nposte-a,16\nposte-b,4\nposte-c,6\n",
    },
  },
];
