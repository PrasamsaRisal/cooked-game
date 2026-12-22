import './styles.css';
import { getSettings } from './storage';
import { App } from './ui/app';
import { applyTheme, urlThemeOverride } from './ui/theme';

// Apply the saved pixel theme before the first paint (URL override is for demos/screenshots).
const saved = getSettings();
const override = urlThemeOverride();
applyTheme(override.theme ?? saved.theme, override.crt ?? saved.crt);

// CRT overlay: scanlines + vignette, toggled with html[data-crt]. Purely decorative.
const crt = document.createElement('div');
crt.id = 'crt-overlay';
crt.setAttribute('aria-hidden', 'true');
document.body.append(crt);

const root = document.getElementById('app');
if (root) {
  const app = new App(root);
  app.start();
}
