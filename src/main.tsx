import '@fontsource/ibm-plex-sans/latin-400.css';
import '@fontsource/ibm-plex-sans/latin-500.css';
import '@fontsource/ibm-plex-sans/latin-600.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import './styles/app.css';
import { logEvent } from './utils/logger.ts';
import { applyTheme, initialTheme } from './utils/theme.ts';

applyTheme(initialTheme());

const root = document.getElementById('root');
if (!root) throw new Error('Root element is missing');

// Replace React's default reporting so error contents never reach the production console.
createRoot(root, {
  onCaughtError: () => logEvent('WIDGET_CRASHED'),
}).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
