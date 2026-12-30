![League of Legends](docs/img/banner.jpg)

# Qu'est-ce qui fait gagner une partie de League of Legends chez les pros ?

Visualisation interactive de données · Université Lyon 1 · M2 · 2026–2027
Groupe 13 : Jawhar Marzougui, Wajdi Hamdoun, Mostafa Harmoush

**Site : <https://jawhar-marzougui.github.io/dataviz-lol-groupe13/>**

Quatre vues D3.js liées pour explorer, sur plusieurs milliers de parties professionnelles,
les facteurs associés à la victoire : avance en or, objectifs neutres, remontées, draft et objets.

![Capture de la vue 3 : nuage des remontées et taux de remontée par ligue](docs/img/capture-vue3.png)

<details>
<summary>Autre capture : vue 1, taux de victoire selon l'écart d'or à 15 min</summary>

![Capture de la vue 1 : taux de victoire selon l'écart d'or](docs/img/capture-vue1.png)

</details>

| Vue | Question (tâche) | Encodage |
|---|---|---|
| 1 · Avance en or | À partir de quel écart d'or une partie est-elle « jouée » ? | Courbes du taux de victoire par tranche de 1 000 or, une couleur par ligue, curseur 10/15/20/25 min avec transition animée |
| 2 · Objectifs | Quel objectif est le plus associé à la victoire ? | Barres horizontales triées + IC 95 % (Wilson), option « à écart d'or égal » (± 1 000 or à 15 min) |
| 3 · Remontées | La partie peut-elle encore basculer ? | Nuage de points (écart à 15 min × écart final), zone des remontées, pinceau de sélection, taux de remontée par ligue |
| 4 · Draft et objets | Quels champions et objets sont associés à la victoire ? | Grille d'icônes par classe, taille = présence, anneau = taux de victoire (divergent) ; détail par champion avec objets |

**Liens entre vues** : les filtres globaux (ligue, année, côté) s'appliquent à toutes les vues.
Une sélection au pinceau dans la vue 3 ajoute sa courbe dans la vue 1, montre dans la vue 2 les objectifs
pris par les équipes sélectionnées et, dans la vue 4, les champions qu'elles ont joués (sur- ou sous-représentés).
Un clic sur un champion dans la vue 4 surligne ses parties dans la vue 3.

## Repères : la carte

<img src="docs/img/lol-map.webp" alt="La Faille de l'invocateur vue du dessus" width="520" align="right">

Deux équipes de cinq s'affrontent sur la Faille de l'invocateur : le **côté bleu** part d'en bas à gauche,
le **côté rouge** d'en haut à droite. L'**or** (sbires, monstres, tours, éliminations) sert à acheter des
objets ; l'écart d'or mesure qui mène. Les **objectifs neutres** sont dans la rivière : larves du Néant,
Héraut et Baron en haut, dragons (âme au 4<sup>e</sup>) en bas, Atakhan (depuis 2025) dans l'une des deux fosses.
Avant la partie, la **draft** : chaque équipe bannit 5 champions puis en choisit 5.

Le site ouvre sur cette carte annotée, avant les quatre vues.

<br clear="right">

## Documents du projet

Le document de cadrage est dans le [wiki du dépôt](https://github.com/jawhar-marzougui/dataviz-lol-groupe13/wiki/Document-de-cadrage).

## Structure

```
preprocessing/            Python (pandas) : téléchargement et pré-traitement
  fetch_ddragon.py        métadonnées champions / objets (Data Dragon, Riot)
  fetch_leaguepedia.py    objets de fin de partie (API Cargo Leaguepedia), cache mensuel
  build_data.py           CSV Oracle's Elixir -> docs/data/games.json et items.json
data/raw/                 données brutes (non versionnées)
docs/                     site statique publié sur GitHub Pages
  index.html, css/, js/   D3 v7 (fourni dans js/vendor/), modules ES sans framework
  img/                    logo et carte (versions allégées pour le web)
  data/                   JSON agrégés produits par build_data.py
```

## Reproduire les données

1. **Oracle's Elixir** (source principale) : télécharger à la main les CSV des années voulues depuis
   <https://oracleselixir.com/tools/downloads> (dossier Google Drive) et les placer dans `data/raw/`
   sans les renommer, par ex. `data/raw/2025_LoL_esports_match_data_from_OraclesElixir.csv`.
   Le téléchargement automatique est bloqué par Google Drive (quota anonyme) : passer par le navigateur.
2. Installer les dépendances et lancer le pré-traitement :

   ```bash
   pip install -r preprocessing/requirements.txt
   python preprocessing/fetch_ddragon.py
   python preprocessing/fetch_leaguepedia.py --start 2024-01 --end 2026-12   # ~40 min, optionnel
   python preprocessing/build_data.py --years 2024 2025 2026
   ```

   `build_data.py` affiche le nombre de parties par ligue et par année et la part de parties avec
   des données d'or à 15 min (la LPL en a souvent peu). Sans les fichiers Leaguepedia, la vue 4
   fonctionne sans les objets (plan de secours prévu dans le cadrage).

## Lancer le site en local

Les modules ES nécessitent un serveur HTTP (pas d'ouverture directe du fichier) :

```bash
python -m http.server 8000 --directory docs
```

puis ouvrir <http://localhost:8000>.

## Déploiement

GitHub Pages publie directement le dossier `docs/` de la branche `main` (paramètres du dépôt :
*Pages → Source : Deploy from a branch → main, /docs*). Après un nouveau pré-traitement, il suffit de
committer `docs/data/` et de pousser.

## Choix et limites

- **Point de vue « équipe »** : chaque partie compte deux fois (une par équipe) ; le filtre « Côté »
  garde les équipes du côté choisi.
- **Données observationnelles** : associations, pas causes. L'option « à écart d'or égal » de la vue 2
  isole en partie l'effet propre d'un objectif.
- **Données partielles** : parties sans écarts d'or (surtout LPL) exclues des vues 1 et 3 ; le nombre
  de parties exclues est affiché sous chaque vue.
- **Années** : la colonne `year` d'Oracle's Elixir désigne la saison ; le fichier 2026 contient quelques
  dizaines de parties de début de saison 2027, qui apparaissent donc sous « 2027 ». Atakhan est traité
  comme inexistant avant 2025 (la colonne existe en 2024 mais vaut 0).
- **Définitions** : remontée = retard ≥ 1 500 or à 15 min puis victoire ; larves du Néant = majorité
  des larves ; âme du dragon = 4 dragons élémentaires ; Atakhan n'existe que depuis 2025.
- **Objets** : jointure Leaguepedia ↔ Oracle's Elixir sur la date (± 3 jours) et l'ensemble des dix
  champions de la partie ; seuls les objets finis (et bottes) sont conservés.
- **Couleurs** : palette catégorielle validée pour le daltonisme (ordre fixe, une couleur par ligue),
  échelle divergente bleu/rouge centrée sur 50 % ; mode sombre automatique ; chaque graphique a une
  vue tableau.

## Sources

Oracle's Elixir (Tim Sevenhuysen) · Leaguepedia (lol.fandom.com, CC BY-SA) · Data Dragon (Riot Games).
League of Legends est une marque de Riot Games ; projet universitaire non affilié.
Logo et carte de la Faille de l'invocateur : Riot Games, utilisés à des fins non commerciales.
