import dialkitStyles from 'dialkit/styles.css?raw';
import { dialkitSheet } from './dialkit-sheet';

// The stylesheet's first rule fetches a font from Google; the studio stays local, with system fonts.
dialkitSheet.textContent = dialkitStyles.replace(/@import url\([^)]*\);?/g, '');
