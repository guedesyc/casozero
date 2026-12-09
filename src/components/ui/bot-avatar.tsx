'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { renderAvatarSvg, type AvatarDefinition } from 'open-bot-avatar';

// Começa a baixar a parte animada assim que o site abre, para as telas de carregamento já terem o avatar.
const loadLive = () => Promise.all([import('open-bot-avatar/dom'), import('open-bot-avatar/materials/glass')]);
if (typeof window !== 'undefined') void loadLive().catch(() => undefined);

/**
 * Avatar do CasoZero: a caderneta (quadrado com linhas de escrita e a caneta ao lado),
 * feito no editor do open-bot-avatar (MIT).
 */
export const CADERNETA: AvatarDefinition = {
  version: 1,
  id: 'caderneta',
  name: 'Caderneta do CasoZero',
  body: { path: 'M18 14L64 14C68.4 14 72 17.6 72 22L72 78C72 82.4 68.4 86 64 86L18 86C13.6 86 10 82.4 10 78L10 22C10 17.6 13.6 14 18 14Z'
    + 'M21 56L21 60L61 60L61 56ZM21 65L21 69L61 69L61 65ZM21 74L21 78L47 78L47 74Z'
    + 'M81 16L87 16C88.1 16 89 16.9 89 18L89 68L84 80L79 68L79 18C79 16.9 79.9 16 81 16Z' },
  eyes: { x: 41, y: 36, spacing: 17, scale: 1.1 },
};

/** Botões que, com o mouse por cima, deixam o avatar feliz. */
const HAPPY_TARGETS = 'a[href*="cadastro"], .hz-btn';

/**
 * Monta o avatar só no navegador, em vidro: os olhos seguem o mouse (ou o dedo) e ele
 * fica feliz quando a pessoa passa por um botão de cadastro. Se algo falhar, some sem erro.
 */
export function BotAvatar({ className, color = '#40594a', avoidText = false }: { className?: string; color?: string; avoidText?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const live = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  // Imagem parada, desenhada na hora, até a versão animada ficar pronta.
  const still = useMemo(() => { try { return renderAvatarSvg(CADERNETA, { color }); } catch { return ''; } }, [color]);
  useEffect(() => {
    let cleanup: (() => void) | undefined;
    let alive = true;
    loadLive().then(([{ mountAvatar }, { glass }]) => {
      if (!alive || !live.current) return;
      const avatar = mountAvatar(live.current, { definition: CADERNETA, color, material: glass, followPointer: true, label: '' });
      let happy = false;
      const onOver = (e: PointerEvent) => {
        const next = Boolean((e.target as Element | null)?.closest?.(HAPPY_TARGETS));
        if (next !== happy) { happy = next; avatar.update({ mood: happy ? 'happy' : 'neutral' }); }
      };
      document.addEventListener('pointerover', onOver);
      setReady(true);
      cleanup = () => { document.removeEventListener('pointerover', onOver); avatar.destroy(); };
    }).catch(() => undefined);
    return () => { alive = false; cleanup?.(); };
  }, [color]);
  // Fixo na tela: some enquanto houver texto, botão ou campo embaixo dele, para não atrapalhar a leitura.
  useEffect(() => {
    const el = ref.current;
    if (!avoidText || !el) return;
    let frame = 0;
    const check = () => {
      frame = 0;
      const r = el.getBoundingClientRect();
      let covered = false;
      for (const fx of [0.15, 0.5, 0.85]) for (const fy of [0.15, 0.5, 0.85]) {
        if (covered) break;
        const hit = document.elementFromPoint(r.left + r.width * fx, r.top + r.height * fy);
        if (hit && !el.contains(hit) && readable(hit)) covered = true;
      }
      el.classList.toggle('is-hidden', covered);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(check); };
    schedule();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    const timer = window.setInterval(schedule, 800); // conteúdo que muda sem rolar (abas, perguntas abertas)
    return () => { cancelAnimationFrame(frame); window.clearInterval(timer); window.removeEventListener('scroll', schedule); window.removeEventListener('resize', schedule); };
  }, [avoidText]);
  return <div ref={ref} className={className} aria-hidden="true">
    {!ready && still && <div className="bot-still" dangerouslySetInnerHTML={{ __html: still }} />}
    <div ref={live} className="bot-live" />
  </div>;
}

/** Há texto para ler (ou algo para clicar) neste ponto? */
function readable(node: Element) {
  if (node.closest('a, button, input, textarea, select, label, summary, h1, h2, h3, h4, p, li, dt, dd, blockquote, figcaption, td, th')) return true;
  return Array.from(node.childNodes).some(n => n.nodeType === Node.TEXT_NODE && Boolean(n.textContent?.trim()));
}
