'use client';
import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

type Theme = 'light' | 'dark';
export const THEME_KEY = 'casozero-tema';
const EVENT = 'casozero-tema-change';

/** Script que roda antes da página aparecer, para não piscar branco no tema escuro. */
export const THEME_BOOT = `try{var t=localStorage.getItem('${THEME_KEY}');if(t!=='dark'&&t!=='light')t=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';document.documentElement.setAttribute('data-theme',t)}catch(e){}`;

const apply = (theme: Theme) => {
  document.documentElement.setAttribute('data-theme', theme);
  // A página inicial tem o próprio tema, preso ao <main class="hz">.
  document.querySelectorAll('.hz').forEach(el => el.setAttribute('data-theme', theme));
};

/**
 * Botões Sol e Lua. A escolha fica salva no navegador e vale para o site inteiro;
 * sem escolha, segue o tema do sistema. `floating` fixa os botões no canto da tela.
 */
export function ThemeToggle({ floating = false }: { floating?: boolean }) {
  // Começa sem tema: só lê o que o script de abertura já aplicou, sem sobrescrever (há mais de um botão na tela).
  const [theme, setTheme] = useState<Theme | null>(null);
  useEffect(() => {
    setTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
    const sync = () => setTheme(document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');
    window.addEventListener(EVENT, sync);
    return () => window.removeEventListener(EVENT, sync);
  }, []);
  useEffect(() => { if (theme) document.querySelectorAll('.hz').forEach(el => el.setAttribute('data-theme', theme)); }, [theme]);
  const pick = (next: Theme) => { apply(next); try { localStorage.setItem(THEME_KEY, next); } catch { /* sem armazenamento */ } window.dispatchEvent(new Event(EVENT)); };
  return <div className={`hz-theme theme-toggle ${floating ? 'theme-float' : ''}`} role="group" aria-label="Tema">
    <button type="button" className={theme === 'light' ? 'is-on' : ''} aria-pressed={theme === 'light'} aria-label="Tema claro" title="Tema claro" onClick={() => pick('light')}><Sun size={15} /></button>
    <button type="button" className={theme === 'dark' ? 'is-on' : ''} aria-pressed={theme === 'dark'} aria-label="Tema escuro" title="Tema escuro" onClick={() => pick('dark')}><Moon size={15} /></button>
  </div>;
}
