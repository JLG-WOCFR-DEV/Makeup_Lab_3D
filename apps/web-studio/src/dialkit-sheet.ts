/**
 * Place de la feuille DialKit dans la cascade, réservée au démarrage : son texte arrive avec les réglages, chargés à la
 * demande (dialkit-styles.ts), sans passer devant les feuilles des panneaux ouverts entre-temps.
 */
export const dialkitSheet = document.head.appendChild(document.createElement('style'));
