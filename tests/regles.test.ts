import { describe, it, expect } from 'vitest';
import { cibleQualifies, valeurQuestion, bonneReponse, mancheFinie, completerQualifies, gagnantBuzz, buzzPossible } from '../src/core/regles';
import type { Joueur } from '../src/core/types';

const joueurs = (n: number): Joueur[] => Array.from({ length: n }, (_, i) => ({ pid: 'p' + i, nom: 'J' + i, couleur: '#fff', score: 0, qualifie: false, rangQualif: null, elimine: false, connecte: true }));

describe('qualifiés selon le nombre de joueurs', () => {
  it('4 → 3, 8 → 4, 12 → 6', () => {
    expect(cibleQualifies(4)).toBe(3);
    expect(cibleQualifies(3)).toBe(3);
    expect(cibleQualifies(6)).toBe(4);
    expect(cibleQualifies(8)).toBe(4);
    expect(cibleQualifies(9)).toBe(6);
    expect(cibleQualifies(12)).toBe(6);
  });
});

describe('valeur des questions', () => {
  it('1, 2, 3 en boucle tant que personne n’est qualifié', () => {
    const j = joueurs(4);
    expect([0, 1, 2, 3, 4].map((k) => valeurQuestion(j, 3, k))).toEqual([1, 2, 3, 1, 2]);
  });
  it('2 points dès un qualifié, 3 points pour la dernière place', () => {
    const j = joueurs(4);
    j[0].qualifie = true;
    expect(valeurQuestion(j, 3, 7)).toBe(2);
    j[1].qualifie = true;
    expect(valeurQuestion(j, 3, 7)).toBe(3);
  });
});

describe('scores et qualification', () => {
  it('qualifie à 9 points et numérote les qualifiés', () => {
    const j = joueurs(4);
    expect(bonneReponse(j, 'p1', 3)).toBe(false);
    expect(bonneReponse(j, 'p1', 3)).toBe(false);
    expect(bonneReponse(j, 'p1', 3)).toBe(true);
    expect(j[1]).toMatchObject({ score: 9, qualifie: true, rangQualif: 1 });
    expect(bonneReponse(j, 'p1', 3)).toBe(false); // déjà qualifié : plus de points
  });
  it('fin de manche et complément par les meilleurs scores', () => {
    const j = joueurs(4);
    j[0].qualifie = true; j[1].score = 5; j[2].score = 7; j[3].score = 2;
    expect(mancheFinie(j, 3)).toBe(false);
    completerQualifies(j, 3);
    expect(j.filter((x) => x.qualifie).map((x) => x.pid)).toEqual(['p0', 'p1', 'p2']);
  });
  it('plus de buzz possible quand tous les joueurs en lice sont bloqués', () => {
    const j = joueurs(3);
    j[0].qualifie = true;
    expect(buzzPossible(j, ['p1'])).toBe(true);
    expect(buzzPossible(j, ['p1', 'p2'])).toBe(false);
  });
});

describe('arbitrage du buzz', () => {
  it('le plus tôt à l’horloge commune gagne, pas le premier arrivé', () => {
    expect(gagnantBuzz([{ pid: 'a', tAppui: 1050, arrivee: 10 }, { pid: 'b', tAppui: 1000, arrivee: 90 }])).toBe('b');
  });
  it('horloge inconnue : ordre d’arrivée', () => {
    expect(gagnantBuzz([{ pid: 'a', tAppui: null, arrivee: 10 }, { pid: 'b', tAppui: null, arrivee: 20 }])).toBe('a');
  });
});
