import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register service worker immediately so the app shell, all 70 textbook chapters,
// cover artwork, and math fonts are saved on-device for offline app use.
registerSW({ immediate: true });

createRoot(document.getElementById('root')!).render(<App />);
