import '@vitejs/plugin-react/preamble';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { FaceUIProof } from './face-ui-proof';
const root = createRoot(document.getElementById('root')!); root.render(createElement(FaceUIProof));
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount());
