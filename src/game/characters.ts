import type { Stats } from './types';

export interface Character {
  id: string;
  name: string;
  catchphrase: string;
  colors: { primary: string; secondary: string };
  stats: Stats;
  special: 'sparkTrail' | 'waveSurge' | 'ram';
}

export const CHARACTERS: Character[] = [
  {
    id: 'emberVale',
    name: 'Ember Vale',
    catchphrase: 'Hammer down!',
    colors: { primary: '#d9622b', secondary: '#2e2e36' },
    stats: { speed: 3, accel: 3, grip: 3, weight: 3 },
    special: 'sparkTrail',
  },
  {
    id: 'tidecaller',
    name: 'Tidecaller',
    catchphrase: 'Ride the tide.',
    colors: { primary: '#1f8f8a', secondary: '#ff7a6b' },
    stats: { speed: 3, accel: 3, grip: 5, weight: 2 },
    special: 'waveSurge',
  },
  {
    id: 'ironMantis',
    name: 'Iron Mantis',
    catchphrase: 'Gears never tire.',
    colors: { primary: '#efe6d2', secondary: '#c8243b' },
    stats: { speed: 3, accel: 2, grip: 3, weight: 5 },
    special: 'ram',
  },
];
