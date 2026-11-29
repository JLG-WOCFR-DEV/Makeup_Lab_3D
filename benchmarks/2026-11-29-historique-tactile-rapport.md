# Lot 2 — Annuler et rétablir au toucher

Deux doigts posés brièvement sur le canevas annulent une action de peinture. Trois doigts la rétablissent. Le raccourci utilise le même historique asynchrone que les boutons du studio.

Les doigts doivent rejoindre le premier dans la fenêtre de 80 ms déjà réservée à l’arbitrage de la peinture. L’action se déclenche au dernier relâchement dans les 250 ms, avec une tolérance de déplacement de 6 pixels CSS. Une annulation de pointeur, un quatrième doigt, le remplacement d’un contact ou un dépôt déjà commencé écartent le raccourci.

Les dix tests du reconnaisseur passent. Sur Chromium headless en émulation tactile 390 × 844, le banc envoie des événements tactiles natifs au canevas visible. Sur le look Clean girl, le tap à deux doigts passe de 48 à 47 gestes et le tap à trois doigts restaure les 48 identifiants dans l’ordre initial. La rotation à deux doigts conserve le journal. TypeScript passe et React Doctor ne signale aucun nouveau diagnostic. La sensation au doigt et la latence physique restent à mesurer sur téléphone.
