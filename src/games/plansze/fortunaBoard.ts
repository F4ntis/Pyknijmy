/** Układ planszy Fortuny (24 pola) i nazwy w motywach. */
import type { RoomSettings } from '../../core/contracts';

export const SIZE = 24;
export const JAIL = 6;
export const PARKING = 12;
export const GO_JAIL = 18;
export const CORNER = [0, JAIL, PARKING, GO_JAIL];
export const CHANCE = [3, 11, 15];
export const STATIONS = [9, 21];
export const GROUPS = [[1, 2], [4, 5], [7, 8, 10], [13, 14], [16, 17, 19], [20, 22, 23]];
const PRICES = [60, 100, 140, 200, 260, 340];
export const GROUP_COLORS = ['#c98a5e', '#7fd6ff', '#ff8fc7', '#ffa24c', '#ff6b6b', '#6ccf4f'];

export type Theme = RoomSettings['fortunaTheme'];
/** 6 dzielnic (2, 2, 3, 2, 3, 3 pola) i 2 węzły przesiadkowe. */
export const THEMES: Record<Theme, { label: string; groups: string[][]; stations: [string, string] }> = {
  slask: { label: 'Śląsk', groups: [['Knurów', 'Pyskowice'], ['Żory', 'Jaworzno'], ['Bytom', 'Zabrze', 'Chorzów'], ['Rybnik', 'Tychy'], ['Ruda Śl.', 'Sosnowiec', 'Bielsko'], ['Tarn. Góry', 'Gliwice', 'Katowice']], stations: ['Dworzec', 'Lotnisko'] },
  kosmos: { label: 'Kosmos', groups: [['Ceres', 'Westa'], ['Merkury', 'Wenus'], ['Mars', 'Fobos', 'Deimos'], ['Io', 'Europa'], ['Tytan', 'Uran', 'Neptun'], ['Proxima', 'Wega', 'Andromeda']], stations: ['Rakieta', 'Prom'] },
  net: { label: 'Internet', groups: [['Czat', 'Forum'], ['Blog', 'Podcast'], ['Mem', 'GIF', 'Klip'], ['Stream', 'Rolka'], ['Serwer', 'Chmura', 'E-sport'], ['Trend', 'Viral', 'Algorytm']], stations: ['Router', 'Wi-Fi'] },
  polska: { label: 'Polska', groups: [['Radom', 'Kielce'], ['Opole', 'Rzeszów'], ['Toruń', 'Lublin', 'Łódź'], ['Szczecin', 'Poznań'], ['Gdynia', 'Sopot', 'Gdańsk'], ['Wrocław', 'Kraków', 'Warszawa']], stations: ['PKP', 'Lotnisko'] },
  swiat: { label: 'Świat', groups: [['Kair', 'Delhi'], ['Ateny', 'Praga'], ['Wiedeń', 'Madryt', 'Rzym'], ['Berlin', 'Seul'], ['Sydney', 'Dubaj', 'Paryż'], ['Londyn', 'Tokio', 'Nowy Jork']], stations: ['Heathrow', 'Changi'] },
  jedzenie: { label: 'Jedzenie', groups: [['Chleb', 'Bułka'], ['Żurek', 'Rosół'], ['Pierogi', 'Bigos', 'Kebab'], ['Pizza', 'Burger'], ['Sushi', 'Ramen', 'Sernik'], ['Homar', 'Trufle', 'Kawior']], stations: ['Food truck', 'Piekarnia'] },
  gry: { label: 'Gry wideo', groups: [['Pong', 'Tetris'], ['Pac-Man', 'Mario'], ['Sonic', 'Zelda', 'Doom'], ['Gothic', 'Portal'], ['Skyrim', 'Fortnite', 'Diablo'], ['Wiedźmin', 'Minecraft', 'GTA']], stations: ['Steam', 'Switch'] }
};

export function priceOf(i: number): number {
  if (STATIONS.includes(i)) return 200;
  const g = GROUPS.findIndex((x) => x.includes(i));
  return g < 0 ? 0 : PRICES[g];
}

export function squareName(theme: Theme, i: number): string {
  const t = THEMES[theme];
  if (i === 0) return 'Start';
  if (i === JAIL) return 'Areszt';
  if (i === PARKING) return 'Parking';
  if (i === GO_JAIL) return 'Do aresztu!';
  if (CHANCE.includes(i)) return 'Los';
  if (STATIONS.includes(i)) return t.stations[STATIONS.indexOf(i)];
  const g = GROUPS.findIndex((x) => x.includes(i));
  return t.groups[g][GROUPS[g].indexOf(i)];
}
