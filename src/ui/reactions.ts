import { getPrefs, REACTIONS } from '../core/profile';
import type { PlayerPublic } from '../core/contracts';
import { chip, h } from './dom';

/** Przycisk z szybkimi reakcjami i dymki, które przelatują przez ekran. */
export function reactions(send: (emoji: number) => void) {
  const menu = h('div', { class: 'react-menu', hidden: true }, REACTIONS.map((r, i) =>
    h('button', { type: 'button', 'aria-label': `Reakcja ${r}`, onClick: () => { send(i); menu.hidden = true; } }, r)));
  const toggle = h('button', { type: 'button', class: 'react-toggle', 'aria-label': 'Reakcje', onClick: () => (menu.hidden = !menu.hidden) }, '😀');
  const layer = h('div', { class: 'react-layer', 'aria-hidden': 'true' });
  const el = h('div', { class: 'react', hidden: true }, layer, menu, toggle);
  let lane = 0;
  return {
    el,
    show(player: PlayerPublic | undefined, emoji: number) {
      if (!player || !getPrefs().reactions || !REACTIONS[emoji]) return;
      const bubble = h('div', { class: 'bubble', style: `left:${8 + ((lane++ * 23) % 60)}%` }, h('span', {}, REACTIONS[emoji]), chip(player));
      layer.append(bubble);
      setTimeout(() => bubble.remove(), 2600);
      while (layer.childElementCount > 8) layer.firstElementChild!.remove();
    }
  };
}
