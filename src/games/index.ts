import type { GameId } from '../core/contracts';
import { bazgroly } from './imprezowe/bazgroly';
import { blackjack } from './karty/blackjack';
import { chinczyk } from './plansze/chinczyk';
import { zrzutka } from './karty/zrzutka';
import { literki } from './slowne/literki';
import { fortuna } from './plansze/fortuna';
import { kopanka } from './plansze/kopanka';
import { bomba } from './slowne/bomba';
import type { GameDef } from './common';
import { czolko } from './imprezowe/czolko';
import { impostor } from './imprezowe/impostor';
import { jednoSlowo } from './slowne/jednoSlowo';
import { ktoTo } from './imprezowe/ktoTo';
import { mafia } from './imprezowe/mafia';
import { panstwaMiasta } from './slowne/panstwaMiasta';
import { poker } from './karty/poker';
import { popsauce } from './wiedza/popsauce';
import { prawdaFalsz } from './wiedza/prawdaFalsz';
import { szyfranci } from './slowne/szyfranci';
import { teleturniej } from './wiedza/teleturniej';

export const GAMES: Record<GameId, GameDef> = {
  czolko,
  impostor,
  'panstwa-miasta': panstwaMiasta,
  'bomba-jklm': bomba,
  'popsauce-jklm': popsauce,
  'poker-holdem': poker,
  szyfranci,
  bazgroly,
  teleturniej,
  mafia,
  'kto-to': ktoTo,
  'jedno-slowo': jednoSlowo,
  'prawda-falsz': prawdaFalsz,
  kopanka,
  fortuna,
  literki,
  zrzutka,
  chinczyk,
  blackjack
};
