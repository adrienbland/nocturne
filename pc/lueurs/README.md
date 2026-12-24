# Lueurs : les lumières du clavier d'un PC Windows

Un petit relais pour les claviers gérés par Armoury Crate (Aura). Il écoute Nocturne, prend les couleurs du clavier quand il y a quelque chose à montrer, puis les rend à Armoury Crate. Il n'envoie rien, ne lit pas les touches tapées et n'ouvre aucun port.

## Installer

Dans Nocturne, page **Lumières**, bouton **Relier un PC**. Le fichier `installer-lueurs.cmd` téléchargé à la fin fait tout :

1. il écrit les réglages dans `%APPDATA%\Nocturne\lueurs.json` ;
2. il compile `NocturneLueurs.cs` avec le compilateur déjà présent dans Windows (rien à installer) ;
3. il lance le relais, et le relancera à chaque ouverture de session.

## À la main

Dans une invite de commandes, depuis ce dossier :

```bat
construire.cmd
NocturneLueurs.exe --test
```

`construire.cmd` lance simplement :

```bat
%WINDIR%\Microsoft.NET\Framework64\v4.0.30319\csc.exe /nologo /codepage:65001 /optimize+ /target:winexe /out:NocturneLueurs.exe NocturneLueurs.cs
```

Puis créer `%APPDATA%\Nocturne\lueurs.json`, avec une clé qui a le seul droit « Lumières du clavier » :

```json
{ "url": "https://nocturne.example.com", "token": "nct_…" }
```

L'adresse doit être en `https`, sauf vers le PC lui-même.

| Option | Effet |
| :--- | :--- |
| aucune | lance le relais, sans fenêtre |
| `--test` | six secondes de couleurs, sans serveur |
| `--stop` | l'arrête et rend le clavier |
| `--install` / `--uninstall` | démarrage avec la session Windows, ou plus |

Le journal est dans `%APPDATA%\Nocturne\lueurs.log`. La clé n'y est jamais écrite.

## Ce qui circule

`GET /api/v1/lights`, clé dans `Authorization: Bearer`. Des événements (`text/event-stream`), un `: ping` toutes les 15 secondes. Chaque ligne `data:` est l'un de ces messages, les touches portant leur nom `KeyboardEvent.code` :

```json
{ "keys": { "KeyA": "#ff0000" }, "base": "#000000" }
{ "flash": { "color": "#ff0000", "ms": 250, "keys": ["KeyA"] } }
{ "wave": { "color": "#ffffff", "ms": 900, "from": "KeyF" } }
{ "off": true }
```

- L'image en cours est redite à chaque connexion.
- 16 messages par seconde au plus : une écriture sur le clavier prend environ 20 ms.
- Le clavier est rendu sur `off`, après 10 secondes de coupure, après 5 minutes sans message, au verrouillage de la session et à l'arrêt.

## Retirer

`NocturneLueurs.exe --uninstall`, puis supprimer `%APPDATA%\Nocturne`. Dans Nocturne, page **Lumières**, **Délier** efface la clé.
