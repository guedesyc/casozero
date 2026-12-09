'use client';
import { useEffect, useRef } from 'react';
import type { AvatarDefinition } from 'open-bot-avatar';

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
export function BotAvatar({ className, color = '#40594a' }: { className?: string; color?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let cleanup: (() => void) | undefined;
    let alive = true;
    Promise.all([import('open-bot-avatar/dom'), import('open-bot-avatar/materials/glass')]).then(([{ mountAvatar }, { glass }]) => {
      if (!alive || !ref.current) return;
      const avatar = mountAvatar(ref.current, { definition: CADERNETA, color, material: glass, followPointer: true, label: '' });
      let happy = false;
      const onOver = (e: PointerEvent) => {
        const next = Boolean((e.target as Element | null)?.closest?.(HAPPY_TARGETS));
        if (next !== happy) { happy = next; avatar.update({ mood: happy ? 'happy' : 'neutral' }); }
      };
      document.addEventListener('pointerover', onOver);
      cleanup = () => { document.removeEventListener('pointerover', onOver); avatar.destroy(); };
    }).catch(() => undefined);
    return () => { alive = false; cleanup?.(); };
  }, [color]);
  return <div ref={ref} className={className} aria-hidden="true" />;
}
