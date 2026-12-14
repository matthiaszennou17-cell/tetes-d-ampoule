import { describe, it, expect } from 'vitest';
import { niveauVise, prochaineQuestion, apresReponse, classer, nbThemes } from '../src/core/regles2';
import { zone, quiPeutBuzzer, adversaire, aQuiProposer } from '../src/core/regles3';
import { QUESTIONS_MANCHE2, THEMES_MANCHE2 } from '../src/core/questions2';
import { QUESTIONS_MANCHE3 } from '../src/core/questions3';
import type { Question } from '../src/core/types';

const q = (id: string, niveau: 1 | 2 | 3): Question => ({ id, theme: 't', texte: id, reponse: id, niveau });

describe('Quatre à la suite', () => {
  it('la difficulté monte dans la série', () => {
    expect([0, 1, 2, 3].map(niveauVise)).toEqual([1, 1, 2, 3]);
    const dispo = [q('a', 1), q('b', 2), q('c', 3)];
    expect(prochaineQuestion(dispo, 0)?.id).toBe('a');
    expect(prochaineQuestion(dispo, 2)?.id).toBe('b');
    expect(prochaineQuestion(dispo, 3)?.id).toBe('c');
    expect(prochaineQuestion([q('b', 2), q('c', 3)], 0)?.id).toBe('b'); // plus de niveau 1 : le plus proche
  });
  it('une erreur remet la série à zéro, le score garde la meilleure série, 4 arrête le tour', () => {
    let r = apresReponse(0, 0, true);
    r = apresReponse(r.serie, r.meilleur, true);
    expect(r).toEqual({ serie: 2, meilleur: 2, fini: false });
    r = apresReponse(r.serie, r.meilleur, false);
    expect(r).toEqual({ serie: 0, meilleur: 2, fini: false });
    r = { serie: 3, meilleur: 3, fini: false };
    expect(apresReponse(r.serie, r.meilleur, true)).toEqual({ serie: 4, meilleur: 4, fini: true });
  });
  it('un thème de plus que de joueurs', () => { expect(nbThemes(3)).toBe(4); expect(nbThemes(6)).toBe(7); });
  it('classement et jeu décisif', () => {
    const s = (...v: number[]) => v.map((score, i) => ({ pid: 'p' + i, score }));
    expect(classer(s(4, 2, 1), 2)).toEqual({ qualifies: ['p0', 'p1'], departage: [], restantes: 0 });
    expect(classer(s(4, 2, 2), 2)).toEqual({ qualifies: ['p0'], departage: ['p1', 'p2'], restantes: 1 });
    expect(classer(s(3, 3, 3), 2)).toEqual({ qualifies: [], departage: ['p0', 'p1', 'p2'], restantes: 2 });
    expect(classer(s(3, 3, 1, 0), 2)).toEqual({ qualifies: ['p0', 'p1'], departage: [], restantes: 0 });
    expect(classer(s(1, 0), 2).qualifies).toEqual(['p0', 'p1']);
  });
  it('la banque de démo couvre 7 thèmes et les 3 niveaux', () => {
    expect(THEMES_MANCHE2.length).toBeGreaterThanOrEqual(7);
    for (const t of THEMES_MANCHE2) {
      const n = QUESTIONS_MANCHE2.filter((x) => x.theme === t).map((x) => x.niveau);
      expect(new Set(n)).toEqual(new Set([1, 2, 3]));
    }
  });
});

describe('Face-à-face', () => {
  const f = ['a', 'b'];
  it('zones 4/3/2/1 sur 8/6/4/2 s', () => {
    expect([0, 7999, 8000, 13999, 14000, 17999, 18000, 19999].map((t) => zone(t)?.points)).toEqual([4, 4, 3, 3, 2, 2, 1, 1]);
    expect(zone(20000)).toBeNull();
  });
  it('la main buzze dans les zones 4 et 2, l’autre dans les zones 3 et 1', () => {
    expect([1000, 9000, 15000, 19000, 21000].map((t) => quiPeutBuzzer(f, 'a', t))).toEqual(['a', 'b', 'a', 'b', null]);
    expect(adversaire(f, 'a')).toBe('b');
    expect([0, 1, 2].map((n) => aQuiProposer(f, n))).toEqual(['a', 'b', 'a']);
  });
  it('chaque fil a au moins 4 indices', () => {
    for (const x of QUESTIONS_MANCHE3) expect(x.indices!.length).toBeGreaterThanOrEqual(4);
  });
});
