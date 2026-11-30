import { createRoot } from 'react-dom/client';
import '@fontsource-variable/lexend';
import '@fontsource/pixelify-sans/400.css';
import '@fontsource/pixelify-sans/600.css';
import '@fontsource/pixelify-sans/700.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/500.css';
import '@fontsource/jetbrains-mono/700.css';
import './styles.css';
import { App, AppBoundary } from './App';
import { initEmbedBridge } from './embed/bridge';
import { initGuide } from './lab/steps';

initGuide();
initEmbedBridge();

createRoot(document.getElementById('root')!).render(
  <AppBoundary>
    <App />
  </AppBoundary>,
);
