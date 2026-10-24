import '@vitejs/plugin-react/preamble';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { FlowUIProof } from './flow-ui-proof';
// Keep the one-time mount outside the React Refresh component module.
const root = createRoot(document.getElementById('root')!);
root.render(createElement(FlowUIProof));
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount());
