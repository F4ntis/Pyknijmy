# Pyknijmy — plan dopracowania

Każdy etap kończy się testami, sprawdzeniem w przeglądarce (telefon i komputer, 2+ graczy) i pushem na `main`. Dzięki temu przerwa na limit nie gubi pracy.

## Co pokazał przegląd kodu (WebRTC)

| # | Problem | Skutek dla gracza | Poprawka |
|---|---|---|---|
| W1 | Zegar gry to `setInterval` w karcie Hosta; przeglądarki spowalniają go w tle do ok. 1 raz na sekundę | Gra się przycina, Kopanka działa w zwolnionym tempie | Zegar w Web Workerze |
| W2 | Po uśpieniu i wybudzeniu Hosta limit ciszy (20 s) może odłączyć wszystkich naraz (podejrzenie, najpierw test) | Nagłe „utracono połączenie” u całej ekipy | Po długiej przerwie zegara dać graczom nowy czas na odpowiedź |
| W3 | Klient próbuje wrócić 10 razy co 2 s, potem uznaje, że pokój zamknięto; powrót do karty nie wznawia prób | Po dłuższym zablokowaniu telefonu trzeba klikać ręcznie | Rosnące odstępy, wznowienie po powrocie do karty i po zmianie sieci |
| W4 | Gdy Host straci serwer sygnałowy na dłużej, nikt o tym nie wie | Nowi nie mogą dołączyć, bez wyjaśnienia | Komunikat u Hosta i kontrolowane ponawianie |
| W5 | Jeden ogólny komunikat o nieudanym połączeniu | Nie wiadomo, czy to kod, sieć czy blokada | Osobne komunikaty i test połączenia (STUN/przekaźnik) w Ustawieniach |
| W6 | Przekaźnik tylko darmowy PeerJS, port 3478 | LTE, VPN i sieci uczelniane mogą nie łączyć | Zapasowy przekaźnik na porcie 443 (**decyzja 1**) |
| W7 | Pełny stan gry idzie przy każdej zmianie, w Kopance 10 razy na sekundę | Opóźnienia na słabym łączu | Osobne małe pakiety pozycji; przewidywanie ruchu własnego pionka |

Poza planem: przejęcie pokoju po wyjściu Hosta. To przebudowa warstwy sieciowej i osobna decyzja.

## Etap 1 — połączenia
W1–W5 i W7, W6 po decyzji. Testy: odświeżenie Hosta i gracza, przerwa w sieci, karta w tle, 8 graczy naraz.

## Etap 2 — poprawki
- Fortuna: pełne nazwy pól, licytacja i handel.
- Blackjack: rozdzielanie kart.
- Sześć nowych gier: partie do samego końca w przeglądarce, podstrony dla wyszukiwarek, angielskie napisy.
- Prawda czy fałsz: sprawdzenie wszystkich faktów i linków.

## Etap 3 — obrazki i kategorie
- Nowe zestawy do „Zgadnij kto to?” i Czółka z danych, które już są w grze: Pokémony, superbohaterowie, flagi, marki, gry. Dziś zestawy są 3, a brainrot ma obrazki na 4 z 24 kart.
- Kategorie haseł: z 19 do ok. 27 (np. motoryzacja, fantasy, nauka, święta).
- Bazgroły: wybór kategorii (dziś jedna wspólna lista 880 haseł).
- Teleturniej: wyrównanie kategorii (Geografia to 352 z 887 pytań).
- Prawda czy fałsz: z 46 do ok. 200 zdań z kategoriami.
- PopSauce: nowe paczki z obrazkami z otwartych źródeł (Wikimedia, z podpisem autora).
- Państwa-Miasta i Fortuna: nowe zestawy i motywy.

## Etap 4 — nowe tryby (**decyzja 2**)

| Gra | Proponowany tryb |
|---|---|
| Czółko | Na czas: jak najwięcej haseł w 60 s |
| Impostor | Pytania: impostor dostaje inne pytanie niż reszta |
| Państwa-Miasta | Sprint: 45 s i tylko trudne litery |
| Bomba | Długie słowa (min. 6 liter) i zakazana litera |
| PopSauce | Przetrwanie: błąd lub spóźnienie zabiera życie |
| Bazgroły | Jedna kreska; znikający rysunek |
| Teleturniej | Drużyny |
| Mafia | Nowe role: Błazen i Ochroniarz |
| Szyfranci | Kooperacja dla 2–3 osób |
| Prawda czy fałsz | Przetrwanie |
| Poker | Turniej z rosnącymi ciemnymi |
| Zrzutka | Kumulowanie +2 i +4 |
| Chińczyk | Szybka gra: 2 pionki |
| Fortuna | Krótka partia z rozdanymi polami |
| Kopanka | Sprint i duża piłka |

## Decyzje
1. **Zapasowy przekaźnik:** potrzebne darmowe konto u dostawcy TURN (np. Metered). Dane dostępu będą widoczne w kodzie strony, bo nie ma serwera. Domyślnie: pomijam.
2. **Tryby:** całą tabelę czy wybrane gry? Domyślnie: cała, w kolejności z tabeli.
3. **Obrazki brainrot:** nie mam dla nich pewnego otwartego źródła. Domyślnie: zostają emoji, chyba że przyślesz pliki, do których masz prawa.
