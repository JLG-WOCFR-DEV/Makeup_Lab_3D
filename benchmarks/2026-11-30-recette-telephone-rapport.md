# Recette sur téléphone · Site v46

[Ouvrir le banc sur le téléphone](https://makeup-lab-3d.jewoc.chatgpt.site/mobile-lot4.html). Safari sur iPhone et Chrome sur Android de milieu de gamme constituent les deux essais physiques du lot 4.3.

## Mesurer

1. Noter le modèle, la version du système, le niveau de batterie et les conditions ambiantes. Commencer à température ambiante et conserver la luminosité choisie.
2. Attendre l’ouverture de Soft glam, puis toucher **Démarrer · 10 min**. Chaque minute, tracer dix petits traits au blush sur une joue et tourner le visage à deux doigts. Le chronomètre compte le temps passé au premier plan.
3. Relever au début, à cinq minutes et à la fin la mémoire du processus et la chauffe avec les outils disponibles sur l’appareil. Consigner les unités et la méthode. Une mesure de latence physique demande une vidéo au ralenti montrant le contact du doigt et la première image du trait. Conserver la cadence d’enregistrement.
4. En fin d’essai, ouvrir **Ajouter mes observations**, renseigner le modèle, la chauffe et le retard ressentis, puis toucher **Exporter le relevé JSON**. Le fichier est enregistré sur le téléphone. Joindre le JSON, les mesures disponibles et la vidéo à la recette.

L’export relève la cadence, le temps par image, les contacts et les gestes ajoutés. L’intervalle jusqu’à deux rappels d’animation est un indicateur logiciel. Le navigateur indique la taille du tas JavaScript lorsqu’il y a accès. Les observations de chauffe et de retard sont déclarées par la personne qui teste.

## Contrôles automatisés

L’essai s’ouvre sur le look d’exemple avec le blush sélectionné. Le lecteur pédagogique est fermé pour laisser la joue accessible. Ce parcours utilise la page de production et une fonction de lecture limitée aux métriques du banc. La page d’essai et le studio sont servis sur la même origine.

Le test d’horloge dans Chromium et WebKit compte 600 secondes visibles après une interruption de 600 secondes en arrière-plan. Il vérifie la durée, l’interruption et les observations inscrites dans le JSON téléchargé. Deux essais locaux sans écran, en fenêtre tactile de 390 × 844, ont vérifié un contact, un dépôt et un export sur le bundle de production. Chromium a ajouté deux gestes en 14 002 ms, WebKit un geste en 14 619 ms. [Test d’horloge et d’export](../scripts/mobile-lot4-clock-proof.mjs)

Le build vérifie les types et la compatibilité des 911 routes de ressources de la v45. React Doctor rapporte zéro diagnostic sur les changements inspectés. La qualification physique reste ouverte.

Sur le Site publié, le même parcours de 14 secondes a produit un JSON dans les deux moteurs. Chromium a enregistré 15 échantillons et deux gestes ajoutés. WebKit a enregistré 14 échantillons et un geste ajouté. Ces deux essais automatisés portent le marqueur `shortRun`.
