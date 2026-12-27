# BibiLeaf 🌿

Carnet botanique installable, en français et sans compte. L’application fonctionne en local après un premier chargement en ligne. Elle ne contient ni dépendance distante ni synchronisation entre appareils.

## Démarrer

Publier la racine sur un hébergement statique HTTPS ou lancer localement avec Python.

```sh
python -m http.server 8080
```

Ouvrir [localhost:8080](http://localhost:8080). Sur iPhone ou iPad, ouvrir l’adresse HTTPS dans Safari et utiliser le menu de partage pour ajouter BibiLeaf à l’écran d’accueil. Utiliser un navigateur récent pour les boîtes de dialogue natives, les notifications et la décompression des classeurs.

## Utilisation

- **Aujourd’hui** regroupe les routines par plante. La tournée permet de cocher les soins réellement effectués. « Détail » accepte une dose ponctuelle. « Terre humide » propose un nouveau contrôle dans deux jours, sans enregistrer d’arrosage.
- **Plantes** permet la recherche et la création en quatre étapes. La fiche contient le journal, les photos, les observations de croissance et de santé, les boutures et les routines. Les profils sont des suggestions à adapter aux conditions réelles.
- **Agenda** distingue les soins enregistrés des prévisions. Les projections supposent que le soin sera fait à la date prévue. Les retards figurent aujourd’hui. La correction d’une date ne crée pas un deuxième soin.
- **Pièces** donne accès aux plantes d’un même endroit.
- **Atelier** contient huit fiches botaniques, les statistiques, la fiche de garde à personnaliser, les modes hiver et vacances, les imports et les sauvegardes. Les volumes reconnus dans le journal sont en ml, cl ou l.

Les pauses individuelles et globales suspendent les délais sans déplacer les dernières réalisations. Le mode hiver manuel ou automatique s’applique en priorité. Sans intervalle hivernal spécifique, le délai d’une routine sensible est multiplié par 1,5 et arrondi à l’entier inférieur. Les quatre intervalles saisonniers facultatifs suivent l’hémisphère nord.

## Données et sauvegardes

Les photos et les fiches sont stockées dans IndexedDB sur cet appareil. Garder la même adresse, le même navigateur et le même contexte d’installation pour retrouver la collection. Une suppression des données locales peut l’effacer. Fermer les anciens onglets avant la mise à jour. La V3 convertit les fiches V1 et V2 dans la même base. Le journal commence à la mise à jour, les anciens soins non enregistrés ne peuvent pas être reconstitués.

| Format | Usage | Limites |
|---|---|---|
| .bibileaf | Sauvegarde complète ZIP avec collection.json et photos | Non chiffrée, à garder dans un espace privé. Limite de 500 Mo et mémoire disponible sur l’appareil |
| .json | Échange texte V1 à V3 | Sans photos. Les photos locales correspondant aux mêmes identifiants sont réutilisées |
| .xlsx | Édition simple des champs et des huit routines standard | Les routines libres, intervalles saisonniers, photos et journaux restent sur l’appareil pour les identifiants connus |
| .ics | Import dans un agenda sur 30 jours avec alarmes proposées | Instantané sans synchronisation. Les rappels dépendent de l’agenda |
| .txt | Fiche de garde modifiable | Prévisions sans la pause collective |

Une restauration JSON ou .bibileaf remplace la collection et ses réglages après contrôle et confirmation. Faire une sauvegarde complète avant toute restauration. Les écritures sont transactionnelles. En cas de conflit entre onglets, recharger avant de recommencer.

Pour Excel, partir de l’export ou du modèle, garder les titres et l’ordre des colonnes de la première feuille. Utiliser des valeurs simples, sans formules. Un ID identique modifie une fiche, un ID absent en crée une. Les cellules vides conservent les valeurs locales. Les dates au format AAAA-MM-JJ sont recommandées. Le champ « Soins actifs » contient les codes séparés par des virgules ou « aucun ». Le champ « Engrais activé » est prioritaire pour l’engrais. La colonne Photo URL est réservée à la compatibilité V2 et ignorée.

Les notifications locales sont vérifiées à l’ouverture et au retour au premier plan, au maximum une fois par jour. Pour des rappels application fermée, importer le calendrier dans un agenda et y vérifier les alarmes.

## Développement

Aucune compilation. Node.js 22 ou plus récent suffit pour lancer `node --test`. Le code est réparti entre les modèles, le calcul des échéances, IndexedDB, les vues et les échanges de fichiers. Le service worker installe toutes les ressources avant de remplacer le cache. À chaque livraison, mettre à jour le nom du cache, la liste des ressources ainsi que les versions du manifeste, du modèle et de package.json.

Avant livraison, tester une ancienne collection, l’ajout avec photo, l’annulation, les pauses, un import invalide, les restaurations, un aller-retour Excel et la réouverture hors ligne. Vérifier également l’installation sur les appareils cibles.
