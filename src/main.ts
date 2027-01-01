import './styles/tokens.css';
import './styles/baza.css';
import './styles/gry.css';
import './styles/uklad.css';
import './styles/telefon-i-komputer.css';
import './styles/styl.css';
import './styles/komputer.css';
import './styles/lobby.css';
import '@fontsource/nunito/latin-500.css';
import '@fontsource/nunito/latin-700.css';
import '@fontsource/nunito/latin-800.css';
import '@fontsource/nunito/latin-ext-500.css';
import '@fontsource/nunito/latin-ext-700.css';
import '@fontsource/nunito/latin-ext-800.css';
import './styles/motyw.css';
import { applyPrefs } from './core/profile';
import { startApp } from './ui/appShell';

applyPrefs();

// Klawiatura iOS: wysokość widocznego obszaru i przesunięcie jako zmienne CSS.
const vv = window.visualViewport;
if (vv) {
  let pending = false;
  const sync = () => {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      const style = document.documentElement.style;
      style.setProperty('--vvh', `${vv.height}px`);
      // Otwarta klawiatura: chowamy dolny pasek i reakcje, żeby zostało miejsce.
      document.documentElement.classList.toggle('kb', window.innerHeight - vv.height > 150);
      style.setProperty('--kb-offset', `${Math.max(0, window.innerHeight - vv.height - vv.offsetTop)}px`);
    });
  };
  vv.addEventListener('resize', sync);
  vv.addEventListener('scroll', sync);
  sync();
}

startApp(document.getElementById('app')!);
