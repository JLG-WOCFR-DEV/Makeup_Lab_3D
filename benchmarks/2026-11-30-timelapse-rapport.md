# Vidéo du look et essayage photo sur ordinateur

Le Site v54 propose **Exporter → Timelapse WebM**. Le Studio crée un portrait de face de 576 × 720 px. Il répartit jusqu’à seize images entre le début et la fin du journal de gestes. La dernière image utilise les champs exacts de l’étude. Le bouton Annuler interrompt le calcul.

## Recette sur le Site public

- **Vidéo.** Dans un profil Chromium vierge de 1 440 × 900 px, ouverture de Clean girl (48 gestes), export du projet, annulation pendant le calcul, puis nouvel export vidéo. Le WebM téléchargé se décode en VP8, avec 56 images sur 4,65 s. Une seconde exportation du projet donne les mêmes empreintes SHA-256 pour le manifeste, le journal, la description de la peinture et ses champs binaires. Quand la capacité d’encodage est désactivée dans le navigateur de test, le dialogue explique l’échec et sa fermeture rend le focus à Exporter. Le pilote n’a relevé aucune erreur de page. [Pilote vidéo](../scripts/timelapse-drive.mjs)
- **Photo.** Sur un portrait synthétique de Zuri, Soft glam (156 gestes) donne un PNG de 952 × 1 093 px. L’image avant maquillage diffère de l’image maquillée, qui revient au pixel près au second basculement. En v52, le navigateur avait envoyé une requête de télémétrie de 137 octets à Google. En v54, la politique de connexion de la page de production bloque cette requête. Le navigateur confirme le blocage de `odml.pa.googleapis.com/v1/log` et le téléchargement réussit. [Pilote photo](../scripts/photo-tryon-public-drive.mjs)
- **Démarrage.** Sur le banc local Mac M4 / WebGPU, avec le découpage de production et trois profils à cache froid, la première image du visage arrive à 3,582 s, 2,719 s et 2,664 s. Le pinceau devient disponible à 8,607 s, 6,604 s et 7,191 s respectivement.

## Paquet et compatibilité

La v53 a dépassé la limite de taille imposée par Sites. La v54 compresse aussi les grands fichiers JavaScript de la version active. Le Worker occupe 60 780 708 octets. L’archive conserve les 1 046 anciennes routes en dehors de la page d’entrée. Sur le Site public, les 596 ressources embarquées hors HTML ont rendu les octets attendus, les 449 objets de stockage ont répondu et deux ont été relus en entier. La révision Sites est `e9c95a294353ba0a5b098773bd994467fc55680c`. [Site publié](https://makeup-lab-3d.jewoc.chatgpt.site)

Le rendu vidéo utilise une deuxième scène, chargée à la demande dans un cadre de même origine. Sa source est une page fixe fournie avec le Studio. React Doctor signale que ce cadre n’a pas d’attribut sandbox. Le dialogue appelle son moteur en accès direct de même origine. La prise en charge de WebM a été vérifiée dans Chrome sur ordinateur.

## Suite locale

Le premier passage avec deux workers a mis en évidence un oubli dans le test du registre de stockage. Il interprétait le nom du fichier WebM téléchargé comme une clé de préférence. Le contrôle distingue désormais cette extension, comme celles des autres formats d’export. Les tests du registre et de la capture passent avec leur délai d’origine. Douze autres cas ont dépassé le délai de 5 s lors de ce premier passage. Le contrôle isolé des pendantes sur Tuya réussit en 2,803 s avec le délai d’origine.

Sur le passage complet en série avec un délai de diagnostic de 30 s, Vitest compte 1 930 réussites, un dépassement de délai (les pendantes de Tuya, 37,732 s sous charge) et une sonde de génération d’image désactivée par défaut. Aucun autre cas n’échoue.
