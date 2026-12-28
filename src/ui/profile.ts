import { t } from '../core/i18n';
import { testConnection } from '../core/network';
import { AVATARS, getPrefs, setPrefs, SHAPES, TITLES, type Look, type Prefs } from '../core/profile';
import { h } from './dom';

/** Edytor awatara, kształtu i tytułu. */
export function lookEditor(initial: Look, onChange: (look: Look) => void): HTMLElement {
  let look = { ...initial };
  const body = h('div', { class: 'stack' });
  const pick = (patch: Partial<Look>) => {
    look = { ...look, ...patch };
    onChange(look);
    draw();
  };
  const option = (label: string, active: boolean, onClick: () => void, attrs: Record<string, unknown> = {}) =>
    h('button', { type: 'button', class: active ? 'selected' : '', 'aria-pressed': String(active), onClick, ...attrs }, label);
  const title = h('select', { 'aria-label': 'Tytuł pod nickiem' }, TITLES.map((t, i) => h('option', { value: i }, t || 'Bez tytułu')));
  title.addEventListener('change', () => pick({ title: Number(title.value) }));
  const draw = () => {
    title.value = String(look.title);
    const scroll = body.querySelector('.avatars')?.scrollTop ?? 0;
    body.replaceChildren(
      h('div', { class: 'muted' }, 'Awatar'),
      h('div', { class: 'avatars' },
        option('123', look.avatar === -1, () => pick({ avatar: -1 }), { title: 'Numer gracza' }),
        AVATARS.map((a, i) => option(a, look.avatar === i, () => pick({ avatar: i }), { 'aria-label': `Awatar ${a}` }))),
      h('div', { class: 'muted' }, 'Kształt znaczka'),
      h('div', { class: 'wrap' }, SHAPES.map((s, i) => option(s, look.shape === i, () => pick({ shape: i })))),
      h('label', { class: 'field' }, h('span', { class: 'muted' }, 'Tytuł pod nickiem'), title));
    body.querySelector('.avatars')!.scrollTop = scroll;
  };
  draw();
  return body;
}

/** Przycisk ⚙️ i okno z ustawieniami tego urządzenia. */
export function settingsButton(): HTMLButtonElement {
  const button = h('button', { type: 'button', class: 'gear', 'aria-label': 'Ustawienia wyglądu i dźwięku' }, '⚙️', h('span', { class: 'wide' }, ' ', t('Ustawienia')));
  button.addEventListener('click', openSettings);
  return button;
}

function connectionTest(): HTMLElement {
  const out = h('p', { class: 'muted', role: 'status' });
  const button = h('button', { type: 'button' }, '📶 Sprawdź połączenie');
  button.addEventListener('click', () => {
    button.disabled = true;
    out.textContent = 'Sprawdzam…';
    void testConnection().then(
      (r) => {
        const mark = (ok: boolean) => (ok ? '✔' : '✖');
        out.textContent = `Sieć lokalna ${mark(r.direct)} · adres publiczny ${mark(r.public)} · przekaźnik ${mark(r.relay)}. ${
          r.relay ? 'Połączenie powinno działać.' : r.public ? 'Zwykle zadziała, ale w części sieci nie.' : 'Ta sieć może blokować grę. Spróbuj innej sieci lub wyłącz VPN.'
        }`;
        button.disabled = false;
      },
      () => { out.textContent = 'Ta przeglądarka nie obsługuje WebRTC.'; button.disabled = false; });
  });
  return h('div', { class: 'stack' }, button, out);
}

function openSettings(): void {
  const body = h('div', { class: 'stack' });
  const dialog = h('dialog', { class: 'card settings', 'aria-label': 'Ustawienia' }, body);
  const group = <K extends keyof Prefs>(title: string, key: K, values: [Prefs[K], string][]) =>
    h('div', {}, h('div', { class: 'muted' }, title), h('div', { class: 'wrap' }, values.map(([v, label]) => {
      const active = getPrefs()[key] === v;
      return h('button', { type: 'button', class: active ? 'selected' : '', 'aria-pressed': String(active), onClick: () => { setPrefs({ [key]: v }); draw(); } }, label);
    })));
  const draw = () => body.replaceChildren(
    h('h2', {}, '⚙️ Ustawienia'),
    group('Motyw', 'theme', [['auto', 'Auto'], ['light', '☀️ Jasny'], ['dark', '🌙 Ciemny']]),
    group('Tło', 'bg', [['party', '🎉 Impreza'], ['sunset', '🌅 Zachód'], ['ocean', '🌊 Ocean'], ['forest', '🌲 Las'], ['plain', '⬜ Białe']]),
    group('Wielkość tekstu', 'text', [['normal', 'Normalny'], ['big', 'Duży'], ['huge', 'Bardzo duży']]),
    group('Głośność', 'volume', [[0, '🔇'], [1, 'Cicho'], [2, 'Średnio'], [3, 'Głośno']]),
    group('Wibracje', 'vibration', [[true, 'Tak'], [false, 'Nie']]),
    group('Animacje', 'motion', [[true, 'Tak'], [false, 'Nie']]),
    group('Reakcje innych', 'reactions', [[true, 'Pokazuj'], [false, 'Ukryj']]),
    connectionTest(),
    h('button', { type: 'button', class: 'primary', onClick: () => dialog.close() }, 'Gotowe'));
  draw();
  dialog.addEventListener('click', (e) => e.target === dialog && dialog.close());
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}
