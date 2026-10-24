import '@vitejs/plugin-react/preamble';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { PickupUIProof } from './pickup-ui-proof';
const root = createRoot(document.getElementById('root')!); root.render(createElement(PickupUIProof));
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount());
