'use client';
import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

type Theme = 'light' | 'dark';
const KEY = 'casozero-tema';

/**
 * Botões Sol e Lua da página inicial. A escolha fica salva no navegador; sem escolha,
 * segue o tema do sistema. O tema vai no atributo data-theme do <main class="hz">.
 */
export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>('light');
  useEffect(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem(KEY); } catch { /* sem armazenamento */ }
    setTheme(saved === 'dark' || saved === 'light' ? saved : window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  }, []);
  useEffect(() => { document.querySelector('.hz')?.setAttribute('data-theme', theme); }, [theme]);
  const pick = (next: Theme) => { setTheme(next); try { localStorage.setItem(KEY, next); } catch { /* ignore */ } };
  return <div className="hz-theme" role="group" aria-label="Tema">
    <button type="button" className={theme === 'light' ? 'is-on' : ''} aria-pressed={theme === 'light'} aria-label="Tema claro" title="Tema claro" onClick={() => pick('light')}><Sun size={15} /></button>
    <button type="button" className={theme === 'dark' ? 'is-on' : ''} aria-pressed={theme === 'dark'} aria-label="Tema escuro" title="Tema escuro" onClick={() => pick('dark')}><Moon size={15} /></button>
  </div>;
}
