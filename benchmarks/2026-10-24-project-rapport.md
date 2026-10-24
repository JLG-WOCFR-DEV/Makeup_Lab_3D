# Fichiers et reprise d’une étude — 24 octobre 2026

Cette étape ajoute les archives .makeup, les checkpoints Float32 exacts et la
sauvegarde volontaire dans IndexedDB. Elle fait progresser J5. Le P0 complet
reste en cours. Le format est documenté dans `PROJECT_FORMAT.md`.

## Résultat

Exporter propose Projet .makeup ou Gestes JSON. Le premier conserve les champs
numériques sans les quantifier ; le second conserve la reconstruction par les
gestes. Enregistrer conserve le projet complet dans ce navigateur. La reprise
se fait à l’horloge sauvegardée, en pause. Aucune image personnelle ni ressource
d’avatar n’est ajoutée à ces fichiers.

Une capture suspend brièvement les modifications et le temps logique pour
prendre un état cohérent. Elle ne crée pas de champs de peinture CPU dans le
moteur GPU. La reprise CPU restaure les mêmes valeurs ; les ressources GPU
sont remplacées et initialisées avec ces valeurs, sans remettre les buffers
à zéro ni rejouer les gestes.

## Contrôles

55 tests passent, dont douze pour les projets et checkpoints. TypeScript et
build de production passent (`tmp_65caf030`). React Doctor est à 92/100 avec
code de sortie 0 (`tmp_6d27da2f`), sans baisse. Le scan différentiel n’a pas de
base HEAD dans ce dossier ; le scan complet est le contrôle retenu. Le premier
lancement interactif du scanner a été arrêté par son timeout ; il ne constitue
pas la validation terminale.

Les trois rapports `2026-10-24-project-{gpu,cpu,webgl}.json` passent dix contrôles
chacun avec le vrai Studio, le MetaHuman et un viewport 840 × 700, DPR 1 :

- vingt gestes synthétiques, dont quatre historiques et seize avec matière ;
- annuler cinq puis rétablir cinq, puis comparer tous les champs ;
- archive et décompression STORE/DEFLATE dans le worker du navigateur ;
- binaire corrompu refusé sans modifier l’étude ;
- transaction IndexedDB, fermeture/réouverture de la connexion et relecture ;
- remplacement des ressources et import du checkpoint sans rejeu ;
- masque incompatible refusé sans modifier l’étude ;
- reprise dans la référence CPU et séchage de trente secondes.

Toutes les valeurs Float32 sont exactement conservées à la restauration.
La comparaison des images avant/après restauration donne 0/255 d’écart maximal
sur les trois modes de cette machine. Après séchage, l’écart maximal de champ
GPU/CPU est de 7,451 × 10⁻⁹ ; il est nul dans les deux parcours CPU.
Aucune erreur console n’est capturée pendant ces parcours. Ce ne sont ni
un benchmark 1080p, ni une garantie d’identité de pixels entre machines.

Le parcours UI a importé le fichier `.makeup` généré par la référence CPU dans
le Studio WebGPU. L’étude ensuite ouverte, comportant 32 gestes, a été enregistrée
puis restaurée par rechargement complet, à 20,0 s. Voir
`2026-10-24-project-ui.json`. Les tests synthétiques restent distincts de ce
parcours. La capture `output/playwright/project-files-menu.jpg` montre les deux
formats et l’étude restaurée ; `project-restore.jpg` compare le rendu du harness.

| Contrôle UI | Résultat observé | Utilité |
| --- | --- | --- |
| Boutons de fichiers | Au moins 44 px de hauteur et de largeur | Cibles accessibles |
| Options d’export | 60 px de hauteur | Choix lisibles |
| Échap dans le menu | Ferme le popover, focus rendu à Exporter | Reprise clavier |
| Import .makeup | Champs restaurés sans rejeu | Conservation de l’état calculé |

Le checkpoint courant occupe 1 745 920 octets. Le fichier synthétique de vingt
gestes mesure environ 1,76 Mo. Le chunk principal est à environ 393 ko gzip,
le module d’archive séparé à 8,33 ko gzip et le worker ZIP à 6,29 ko non compressé.
Le warning de taille du chunk principal reste visible. Les 20 SHA256 de
l’archive source restent conformes.

## Limites et suite

Il y a une seule étude courante par origine de navigateur. Pas encore de
bibliothèque de fichiers ni de conflits entre onglets. Les sauvegardes restent
volontaires. Le cache périodique de checkpoints pour accélérer undo/redo n’est
pas encore implémenté ; les cartes exactes servent à la reprise d’un projet.
Les constantes des solveurs et formats doivent rester versionnées.

Restent dans le P0 : diffusion autonome et prélèvement du pinceau, références
visuelles et looks démo, matériaux avancés de peau, mapping en profil,
profils de qualité, mesures 1080p et démo interactive de dix minutes, puis
pont image/vidéo. L’installation Unreal et ses caches restent sur le NVMe.

## Reprise des outils

Pour les preuves automatisées, privilégier les pages de harness et leurs copies
IndexedDB isolées. L’appel CUA du sélecteur de fichier a finalement réussi mais
a retenu l’outil pendant plusieurs heures malgré son timeout demandé. Ne pas
le relancer pour répéter le même contrôle ; aucune durée produit n’est déduite
de ce délai d’automatisation. Les téléchargements via CUA ont également déjà
retenu des appels. Les fichiers de démonstration peuvent être générés via Portly.
