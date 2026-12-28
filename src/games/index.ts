import type { GameId } from '../core/contracts';
import { bazgroly } from './bazgroly';
import { blackjack } from './blackjack';
import { chinczyk } from './chinczyk';
import { zrzutka } from './zrzutka';
import { literki } from './literki';
import { fortuna } from './fortuna';
import { kopanka } from './kopanka';
import { bomba } from './bomba';
import type { GameDef } from './common';
import { czolko } from './czolko';
import { impostor } from './impostor';
import { jednoSlowo } from './jednoSlowo';
import { ktoTo } from './ktoTo';
import { mafia } from './mafia';
import { panstwaMiasta } from './panstwaMiasta';
import { poker } from './poker';
import { popsauce } from './popsauce';
import { prawdaFalsz } from './prawdaFalsz';
import { szyfranci } from './szyfranci';
import { teleturniej } from './teleturniej';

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
