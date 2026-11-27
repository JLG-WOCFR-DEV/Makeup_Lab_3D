# Tutoriels pas à pas par étape — 27 novembre 2026

Demande de l'utilisateur : « J'aimerais aussi des tutoriels disponibles pour chaque étape (pour les gens qui n'y connaissent rien) ».

## Ce qui change

- **Bouton « Tutoriel pas à pas »** dans l'en-tête de chaque étape (`StepHeader`, sous la consigne), et bouton icône (livre, 44 px, libellé accessible « Tutoriel de l'étape … ») dans l'en-tête du panneau mobile (`MobilePanelHeading`, onglets Personnage, Maquillage et Rendu ; pas dans Calques).
- **Dialogue modal natif** (`StepTutorial.tsx`) : 3 à 6 pas numérotés (« Pas 2 sur 6 », barre de progression), Précédent / Suivant, flèches ← → du clavier, Terminer au dernier pas. Échap, la croix, le fond ou Terminer ferment. Focus initial sur « Suivant », posé après `showModal()` ; focus rendu au bouton d'ouverture à la fermeture. Pas de `close()` dans le nettoyage d'effet (StrictMode), comme `ResetDialog`.
- **Contenu** (`step-tutorials.ts`), au vouvoiement comme `novice-help.ts` : à quoi sert l'étape, quel produit choisir (types réels du catalogue), quel outil (Déposer, Estomper, Rotation, Effacer), où et comment poser le geste, tourner/cadrer (clic droit, Espace, deux doigts, molette, boutons de vue), erreurs fréquentes avec Annuler / Cmd-Ctrl + Z / Effacer, puis l'étape suivante conseillée avec un bouton « Aller à … ».
- **Préparations d'interface seulement** : un pas peut proposer « Cadrer les yeux », « Cadrer la bouche », « Voir de ¾ droit », « Cadrer l'oreille droite »… (appel à la même fonction que les boutons de vue) ou « Choisir l'outil Rotation ». Aucune préparation ne choisit Déposer, Estomper ou Effacer, aucune ne peint ni ne modifie l'étude. Le message sous le bouton le dit (« Prépare seulement l'affichage, sans rien poser »).
- **Aucune ouverture automatique.** À la première visite d'une étape, le bouton porte une pastille ; elle disparaît quand on ouvre le tutoriel. Préférence `makeup-lab.tutorials.v1` (liste des étapes ouvertes), hors MakeupLook et hors projet ; valeur illisible ignorée.
- Les touches pressées dans le tutoriel (lettres, flèches, Échap) sont marquées traitées : les raccourcis du studio (outil, rayon, vue, focus) ne les reçoivent pas. L'en-tête mobile ignore désormais un Échap déjà traité (sinon il fermait aussi le panneau).
- App.tsx : seulement un import de type, la fonction `tutorialAction` (cadrage ou outil Rotation) et deux props transmises (`StudioInspector`, `MobilePanelHeading`).

## Tutoriels (13 + écran de banc)

| Étape | Pas | Préparation proposée | Produits cités (types du catalogue) |
|---|---|---|---|
| Visage | 5 | ¾ droit | — |
| Cheveux | 4 | ¾ gauche | — |
| Cils | 3 | Yeux | — |
| Sourcils | 3 | Yeux | — |
| Bijoux | 3 | Oreille droite | — |
| Styles | 3 | — | — |
| Teint | 6 | Face, Rotation | Fond de teint, Correcteur couleur, Anticernes |
| Sculpter | 5 | ¾ droit, Rotation | Contouring crème, Bronzer poudre, Blush poudre, Highlighter |
| Crayon & gel | 4 | Yeux | Crayon sourcils, Gel sourcils |
| Yeux | 6 | Yeux, Rotation | Base paupières, Fard à paupières, Eyeliner crème, Crayon khôl |
| Mascara | 4 | Yeux | Mascara |
| Lèvres | 5 | Bouche · face, Bouche · ¾ gauche | Crayon contour lèvres, Rouge crème, Encre à lèvres, Gloss transparent |
| Rendu | 4 | Face | — |
| `makeup` (banc, `?step=makeup`) | 4 | Face, Rotation | — |

Sources des conseils (`knowledge/maquillage/`) : fond de teint en couche fine du centre vers les bords, couvrant dès la première couche, effet plâtré et ligne de mâchoire (`teint.md` §2, `lecons.md`) ; correcteur avant, anticernes après en petite quantité (§3–4) ; blush « très peu », contour large sous la pommette sans bord dur, dépôt borné à sa région puis estompe des deux côtés (§6, §8, invariant 13, `lecons.md`) ; transition plus foncée que la peau, foncé vers les cils et le tiers externe, « un voile, pas une bande », liner tracé œil ouvert, ne pas estomper le cœur d'un fard sombre (`yeux.md` R1–R4, R10, R21, `lecons.md`) ; mascara racine-zigzag-pointes en couches fines, cils du bas une couche, « pattes d'araignée » (R13–R14) ; rouge jusqu'aux commissures, gloss au centre en dernier, overline excessif (L1, L3, L7, `lecons.md`) ; queue du sourcil jamais plus basse que le départ (S2). Le rendu est présenté comme une approximation, pas une mesure.

## Vérifications

- `tests/step-tutorials.test.ts` (7 tests) : chaque étape de `WORKFLOW_STEPS` a 3 à 7 pas non vides et distincts ; chaque outil déclaré existe dans `TOOL_CHOICES` et figure dans le texte, et tout « outil X » écrit dans un texte est déclaré ; chaque produit cité existe au catalogue, appartient à l'étape (`makeupStepOf`) et est nommé par son type ; chaque étape de maquillage cite des produits, Déposer et Effacer ; les préparations ne sont que des vues existantes ou l'outil Rotation ; étape suivante conseillée ; préférence versionnée et tolérante (stockage simulé). Le premier passage a trouvé deux pas qui perdaient la phrase sur l'outil Rotation : corrigé.
- `tests/novice-help.test.ts` inchangé et vert (placement des aides). `tsc --noEmit` du projet : réussi.
- Banc isolé `scripts/build-tutorials-proof.mjs` (vrais `StepRail`, `StepHeader`, `MobilePanelHeading`, sans moteur 3D, sans étude), servi par `perf-static-serve.mjs 5367` via Portly sur 127.0.0.1, piloté par `scripts/tutorials-drive.mjs` (Playwright + Chrome for Testing, contextes vierges). Bureau 1440 × 900, les 13 étapes du rail ; mobile 390 × 844, les six étapes de maquillage, puis 320 × 640 :
  - pastille avant ouverture, aucune ouverture automatique, pastille retirée après ;
  - dialogue `:modal`, focus initial sur Suivant, flèches, Tab sans sortir vers la page, tous les pas parcourus, chaque préparation cliquée (16 au bureau, 10 sur mobile) et toutes de type vue ou Rotation ;
  - fermeture par Échap, croix, fond et Terminer en alternance, focus restitué à chaque fois ;
  - bouton et dialogue sans recouvrement des boutons du rail ; l'aide au survol du rail (correctif du 26 novembre) reste à côté, 0 bouton recouvert ;
  - « Aller à Mascara » ouvre bien l'étape Mascara (ce contrôle a révélé que le dialogue relisait la nouvelle étape pendant sa fermeture et plantait : l'étape est désormais figée à l'ouverture) ;
  - cibles ≥ 44 px, aucun débordement horizontal (320 px compris), aucune touche transmise aux raccourcis, aucune erreur de page, aucune base IndexedDB et aucune autre clé locale que `makeup-lab.tutorials.v1`.
- Captures : `output/tutorials/` (`bureau-ouverture-pas1.png`, `bureau-teint-pas1.png`, `bureau-teint-pas4.png`, `bureau-dernier-pas.png`, `mobile-teint-pas1.png`, `mobile-teint-pas4.png`, `mobile-dernier-pas.png`, `mobile-320.png`, `report.json`).

## Limites

- Le banc ne monte pas le studio 3D : l'effet réel des préparations (changement de cadrage, outil Rotation) passe par les fonctions existantes `showView` / `patchOptions`, non rejouées ici sur WebGPU.
- Chrome laisse le focus passer par l'interface du navigateur après le dernier bouton d'un dialogue natif ; la page, elle, reste inerte.
- Le mobile n'a été piloté que dans l'onglet Maquillage du banc ; le même composant sert aux onglets Personnage et Rendu. Pas d'essai sur iPhone/Android physique.
- Textes non relus par un débutant réel ; les tutoriels décrivent l'interface au 27 novembre : un libellé renommé (vue, groupe DialKit) doit y être reporté. Les outils et produits sont contrôlés par les tests, pas les libellés des groupes de réglages.
