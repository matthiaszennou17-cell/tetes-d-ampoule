import { describe, it, expect } from 'vitest';
import { motsDepuisAlignement } from '../netlify/lib/alignement.js';

const aligner = (texte: string, pas = 0.1) => {
  const characters = [...texte];
  return { characters, character_start_times_seconds: characters.map((_, i) => i * pas), character_end_times_seconds: characters.map((_, i) => (i + 1) * pas) };
};

describe('minutage mot à mot', () => {
  it('un élément par mot, début du premier caractère, fin du dernier', () => {
    const m = motsDepuisAlignement('Quel os, le fémur ?', aligner('Quel os, le fémur ?'));
    expect(m).toHaveLength(5);
    expect(m[0]).toEqual({ debut_ms: 0, fin_ms: 400 });
    expect(m[1]).toEqual({ debut_ms: 500, fin_ms: 700 }); // la virgule n'est pas comptée
    expect(m[4]).toEqual({ debut_ms: 1800, fin_ms: 1900 });
  });
  it('supporte des espaces multiples et un alignement plus court que le texte', () => {
    const m = motsDepuisAlignement('Un  deux trois', aligner('Un deux'));
    expect(m).toHaveLength(3);
    expect(m[1]).toEqual({ debut_ms: 300, fin_ms: 700 });
    expect(m[2].debut_ms).toBe(700);
  });
});
