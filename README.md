<div align="center">

<img src="public/logo.webp" alt="Pyknijmy" width="440">

### Polskie gry imprezowe w przeglądarce

19 gier · do 15 osób · telefon i komputer · bez kont i instalowania

[**▶ Zagraj teraz**](https://f4ntis.github.io/Pyknijmy/)

[![Deploy](https://github.com/F4ntis/Pyknijmy/actions/workflows/deploy.yml/badge.svg)](https://github.com/F4ntis/Pyknijmy/actions/workflows/deploy.yml)
[![Automatyczne treści](https://github.com/F4ntis/Pyknijmy/actions/workflows/auto.yml/badge.svg)](https://github.com/F4ntis/Pyknijmy/actions/workflows/auto.yml)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?logo=vite&logoColor=white)
![WebRTC](https://img.shields.io/badge/WebRTC-PeerJS-333333?logo=webrtc&logoColor=white)

<img src="docs/ikony.webp" alt="Ikony wszystkich 19 gier" width="100%">

</div>

## Spis treści
[Jak zagrać](#jak-zagrać) · [Gry](#gry) · [Zrzuty ekranu](#zrzuty-ekranu) · [Jak to działa](#jak-to-działa) · [Rozwój projektu](#rozwój-projektu) · [Treści](#treści) · [Łączenie graczy](#łączenie-graczy-przekaźnik-turn) · [Prywatność](#prywatność) · [Ograniczenia](#ograniczenia) · [Licencje](#licencje-i-źródła)

## Jak zagrać
1. Wejdź na [stronę](https://f4ntis.github.io/Pyknijmy/), wpisz nick i kliknij **Załóż pokój**.
2. Wyślij znajomym link z przycisku **Kopiuj link do pokoju** albo podaj kod (w lobby jest ukryty, dopóki go nie pokażesz).
3. Wybierz grę i kliknij **Start**.

Wszystko działa dotykiem i klawiaturą. Tryby i liczbę rund ustawia Host. Ekran startowy i lobby mają też wersję angielską; treści gier są po polsku.

<p align="center"><img src="docs/screenshots/lobby.webp" alt="Lobby z wyborem gry" width="80%"></p>

## Gry

| Gra | Graczy | O co chodzi |
|---|---|---|
| Czółko | 2–15 | Widzisz hasła innych, swojego nie. Hasła albo obrazki, na żywo lub online. |
| Impostor | 3–15 | Wszyscy znają hasło oprócz impostora. Dyskusja na żywo. |
| Państwa-Miasta | 2–15 | Kategorie na wylosowaną literę, wstępne sprawdzanie i głosowanie. |
| Bomba | 2–15 | Słowo z podanymi literami, zanim wybuchnie. |
| PopSauce | 1–15 | Obrazki, rebusy i cytaty na punkty. |
| Poker Texas Hold'em | 2–15 | Wirtualne żetony, bez prawdziwych pieniędzy. |
| Szyfranci | 4–15 | Dwie drużyny, jednowyrazowe podpowiedzi i jeden zabójca. |
| Bazgroły | 2–15 | Jeden rysuje, reszta zgaduje. |
| Teleturniej | 2–8 (więcej też wejdzie) | ABCD na czas, odsłaniane pytanie, „Bliżej wygrywa” i finał ze stawką. |
| Mafia | 5–15 | Noc, dzień i głosowanie; telefon zastępuje prowadzącego. |
| Zgadnij kto to? | 2–15 | Dwie drużyny, 24 karty i pytania na tak/nie. |
| Jedno słowo | 3–15 | Podpowiedzi po jednym słowie; powtórki znikają. |
| Prawda czy fałsz | 1–15 | Zdanie, dwa przyciski, punkty za szybkość i wyjaśnienie. |
| Blackjack | 1–15 | Oczko przeciw krupierowi na wirtualne żetony. |
| Chińczyk | 2–4 | Klasyczny wyścig pionków z biciem. |
| Zrzutka | 2–10 | Owocowe karty: kolory, znaki i okrzyk „Ostatnia!”. |
| Literki | 2–4 | Słowa na planszy 15×15 z premiami, słownik SJP.PL. |
| Fortuna | 2–8 | Planszówka z kupowaniem, licytacjami, handlem i budowaniem; 7 motywów. |
| Kopanka | 1–8 | Piłka z góry: sprint, podkręcane strzały, bonusy, boty i tryb poziomy na telefonie. |

## Zrzuty ekranu

<table>
<tr><td width="50%"><img src="docs/screenshots/czolko.webp" alt="Czółko"><br><sub>Czółko</sub></td><td width="50%"><img src="docs/screenshots/teleturniej.webp" alt="Teleturniej"><br><sub>Teleturniej</sub></td></tr>
<tr><td width="50%"><img src="docs/screenshots/fortuna.webp" alt="Fortuna"><br><sub>Fortuna</sub></td><td width="50%"><img src="docs/screenshots/chinczyk.webp" alt="Chińczyk"><br><sub>Chińczyk</sub></td></tr>
<tr><td width="50%"><img src="docs/screenshots/zrzutka.webp" alt="Zrzutka"><br><sub>Zrzutka</sub></td><td width="50%"><img src="docs/screenshots/kopanka.webp" alt="Kopanka"><br><sub>Kopanka</sub></td></tr>
<tr><td width="50%"><img src="docs/screenshots/szyfranci.webp" alt="Szyfranci"><br><sub>Szyfranci</sub></td><td width="50%"><img src="docs/screenshots/poker.webp" alt="Poker Texas Hold'em"><br><sub>Poker Texas Hold'em</sub></td></tr>
</table>

## Jak to działa
Strona jest w całości statyczna (GitHub Pages) i nie ma własnego serwera. Pokój prowadzi przeglądarka osoby, która go założyła: gracze łączą się z nią bezpośrednio przez WebRTC, a serwer sygnałowy PeerJS tylko zestawia połączenie.

**Technologie:** TypeScript, Vite, czysty DOM (bez frameworka), PeerJS, Vitest, GitHub Actions. Ikony gier to własne SVG w `src/ui/gameIcons.ts`.

```
src/
  core/    pokój, sieć (PeerJS), stan, i18n — bez widoków
  games/   index.ts i części wspólne; dalej slowne/, wiedza/, imprezowe/, karty/, plansze/
  ui/      ekrany, ikony i pomocniki DOM
  styles/  CSS; kolejność importów w main.ts ma znaczenie
public/    dane gier i strony pod wyszukiwarki (adresy nie mogą się zmieniać)
scripts/   generatory danych do public/data (npm run data:*)
tests/     vitest
```
Słownik pojęć projektu: [CONTEXT.md](CONTEXT.md).

## Rozwój projektu
Potrzebny Node.js 22 (tej wersji używa CI).

```bash
npm ci
npm run dev     # w trybie dev każda karta to osobny gracz
npm test
npm run build
```

Push na `main` uruchamia testy i publikuje stronę.

**Co dalej:** testy z prawdziwymi graczami i poprawki po nich. Czego jeszcze nie ma: rozdzielania kart w Blackjacku.

## Treści

### Automatyczne uzupełnianie
Co 12 godzin GitHub Actions (`.github/workflows/auto.yml`) przenosi porcję pozycji z `scripts/auto/queue.json` do gier (a gdy kolejka zestawu jest pusta, bierze nowe z Wikidata: rasy, zabytki, kosmos, gry), zapisuje autorów zdjęć na stronę `/zrodla/`, sprawdza, czy zdjęcia działają, uruchamia testy i publikuje stronę. Nowe pozycje dopisuj do kolejki. Raport jest w zakładce **Actions** przy danym uruchomieniu; tam też przycisk **Run workflow**.

### Dodawanie haseł
| Co | Gdzie |
|---|---|
| Kategorie do Czółka i Impostora | `public/data/categories/*.json` + wpis w `public/data/index.json` |
| Zestawy Państw-Miast | `public/data/kategorie_pm.json` |
| Listy do sprawdzania odpowiedzi | `public/data/pm/*.json` (`npm run data:pm` odtwarza państwa i miasta) |
| PopSauce | `scripts/popsauce/`, potem `npm run data:popsauce` |
| Szyfranci i Jedno słowo | `public/data/szyfranci/slowa.json` |
| Prawda czy fałsz | `public/data/prawda-falsz.json` |
| Podstrony dla wyszukiwarek | `scripts/seo_pages.json`, potem `npm run data:seo` |
| Bazgroły | `public/data/bazgroly/hasla.json` |
| Teleturniej | `public/data/teleturniej/pytania.json` (pierwsza odpowiedź jest poprawna, `d` to trudność 1–3); `npm run data:quiz` odtwarza pytania ze zbiorów (`g: 1`) |
| Zgadnij kto to? | `public/data/kto-to.json` (karta: `name`, `emoji`, opcjonalnie `img` — adres https albo plik w `public/data/`) |
| Wolne gry (screeny) | `scripts/popsauce/wolne_gry.config.json`, potem `npm run data:commons && npm run data:popsauce` |
| Słownik Bomby | `slowa.txt` z sjp.pl do `raw/`, potem `npm run data:bomb` |

<details>
<summary><b>Screeny z gier z RAWG (opcjonalnie)</b></summary>

1. Weź darmowy klucz z https://rawg.io/apidocs.
2. `RAWG_KEY=twój_klucz npm run data:rawg` i otwórz `rawg-podglad/index.html`.
3. Zaznacz screeny, pobierz `screeny.json`, zapisz jako `scripts/popsauce/screeny.json`.
4. `npm run data:popsauce`.

Klucza nie wpisuj do żadnego pliku w repo. Przed publikacją przeczytaj https://rawg.io/tos_api — regulamin ogranicza rozpowszechnianie treści.

Filmy animowane z obrazkami: klucz z themoviedb.org w `public/data/config.json` (będzie publicznie widoczny).

</details>

## Łączenie graczy (przekaźnik TURN)

Gdy dwa urządzenia nie mogą połączyć się bezpośrednio, ruch idzie przez przekaźnik. Domyślnie to publiczny serwer PeerJS. Własny (np. darmowe konto Open Relay) dodaje się w GitHubie: Settings → Secrets and variables → Actions → **Variables**:

- `TURN_URLS` — adresy po przecinku, np. `turn:host:80,turn:host:443`
- `TURN_USERNAME`
- `TURN_CREDENTIAL`

Potem wystarczy uruchomić publikację („Deploy to GitHub Pages” → Run workflow). Te dane trafiają do kodu strony i każdy może je odczytać, więc używaj wyłącznie konta z darmowym limitem, bez podpiętej karty.

## Prywatność
Brak kont, reklam i analityki w kodzie gry. Nick, wygląd i ustawienia zostają w przeglądarce. Gracze łączą się przez WebRTC, więc widzą wzajemnie swoje adresy IP na poziomie połączenia. Serwer sygnałowy PeerJS pośredniczy w zestawieniu, a obrazki i opisy słów pobierane są z zewnętrznych serwisów (m.in. Wikipedia). W repozytorium nie ma sekretów ani plików `.env`.

## Ograniczenia
- Przekaźniki TURN PeerJS są darmowe i bez gwarancji; część sieci (LTE, VPN, uczelniane) może blokować połączenia.
- Odświeżenie lub uśpienie karty Hosta może zamknąć pokój.
- Odpowiedzi (PopSauce, Teleturniej) leżą w publicznych plikach JSON; Host widzi w narzędziach przeglądarki cały stan gry.
- Pytania i listy haseł nie przeszły niezależnej kontroli faktów — zgłaszaj błędy.
- `robots.txt` w podkatalogu GitHub Pages nie jest czytany przez Google; sitemapę dodaj w Search Console.

<details>
<summary><b>Pozycjonowanie poza kodem</b></summary>

Nikt nie zagwarantuje miejsca w TOP3. Pomaga: zgłoszenie `sitemap.xml` w Search Console i prośba o indeksację podstron, linki z profili i repozytorium, katalogi gier przeglądarkowych, krótkie filmy z rozgrywki, wpisy na forach i Discordach (bez spamu) oraz własna domena.

</details>

## Licencje i źródła
- Słownik Bomby i zestawy liter: [SJP.PL](https://sjp.pl/sl/growy/), CC BY 4.0.
- Miasta w Państwach-Miastach: [GeoNames](https://www.geonames.org/) (CC BY 4.0) przez pakiet all-the-cities. Państwa: world-countries. Zwierzęta, rośliny i imiona: listy własne.
- Zdjęcia i opisy z [Wikipedii / Wikimedia](https://pl.wikipedia.org/) na licencjach autorów. PopSauce: flag-icons (MIT), Simple Icons (CC0, znaki towarowe należą do właścicieli), Natural Earth (domena publiczna), GroceryStoreDataset (MIT, Marcus Klasson), akabab/superhero-api, jacebrowning/memegen, libretro-thumbnails, Steam, TVmaze (CC BY-SA), PokeAPI/sprites (© Nintendo / Game Freak), [Mammonopedia](https://mammonopedia.pl/) (CC BY-SA 4.0; kategoria „Mammonologia”). Obrazki postaci, gier, memów i Pokémonów należą do ich właścicieli i są wczytywane w trakcie gry.
- Screeny z gier (jeśli dodane): [RAWG](https://rawg.io/), prawa mają wydawcy gier.
- Font: Nunito (OFL).
