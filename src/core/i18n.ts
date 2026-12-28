import { load, save } from './storage';

// Interfejs PL/EN. Kluczem jest tekst polski; brak tłumaczenia = zostaje polski.
// Treści gier (pytania, hasła, zasady) są tylko po polsku.
export type Lang = 'pl' | 'en';

const EN: Record<string, string> = {
  'Gry imprezowe na telefony i komputery, do 15 osób. Bez kont i instalacji.': 'Party games for phones and computers, up to 15 players. No accounts, no install. Game content is in Polish.',
  '🎉 Masz zaproszenie do pokoju. Wpisz nick i dołącz.': '🎉 You have been invited. Pick a nickname and join.',
  'Twój nick': 'Your nickname',
  'np. Kuba': 'e.g. Alex',
  'Kod pokoju': 'Room code',
  'Dołącz do pokoju': 'Join room',
  'To nie ten pokój': 'Not this room',
  '🎨 Mój wygląd': '🎨 My look',
  'albo załóż własny pokój': 'or host your own room',
  'Załóż pokój': 'Create room',
  'Tworzę pokój…': 'Creating room…',
  '🔒 Pokój z hasłem': '🔒 Password-protected room',
  'opcjonalne': 'optional',
  'Podaj nick (min. 2 znaki).': 'Enter a nickname (at least 2 characters).',
  'Nie udało się utworzyć pokoju. Sprawdź internet.': 'Could not create the room. Check your connection.',
  'Wpisz kod pokoju.': 'Enter the room code.',
  'Gry': 'Games',
  '⚙️ Ustawienia': '⚙️ Settings',
  'od {n} graczy': '{n}+ players',
  '🙈 Ukryj kod': '🙈 Hide code',
  '👁 Pokaż kod': '👁 Show code',
  '📋 Kopiuj kod': '📋 Copy code',
  'Skopiowano ✔': 'Copied ✔',
  '🔗 Kopiuj link do pokoju': '🔗 Copy invite link',
  'Link skopiowany ✔': 'Link copied ✔',
  'Gracze': 'Players',
  'Zmień nick': 'Change nickname',
  'Kolor': 'Colour',
  '🚪 Wyjdź': '🚪 Leave',
  'Wyjść? Twoje wyjście zamknie pokój dla wszystkich.': 'Leave? This closes the room for everyone.',
  'Wybierz grę': 'Pick a game',
  'Gra wybrana przez Hosta': "Host's pick",
  'Potrzeba min. {n} graczy': 'Need at least {n} players',
  'Czekamy, aż Host wystartuje grę…': 'Waiting for the host to start…'
};

export const getLang = (): Lang => (load('pyknijmy_lang') === 'en' ? 'en' : 'pl');

export function setLang(lang: Lang): void {
  save('pyknijmy_lang', lang);
}

export function t(pl: string, n?: number): string {
  const text = getLang() === 'en' ? (EN[pl] ?? pl) : pl;
  return n === undefined ? text : text.replace('{n}', String(n));
}
