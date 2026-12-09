import { describe, it, expect } from 'vitest';
import { juger, premiereProposition, sansHesitations, aPropose } from '../src/core/judge';

describe('hésitations', () => {
  it('retire les mots d’hésitation', () => {
    expect(sansHesitations('Euh… heu… attends, je crois que c’est la Loire')).toBe('la loire');
    expect(aPropose('euh hum bah')).toBe(false);
    expect(aPropose('euh Saturne')).toBe(true);
  });
  it('ne garde que la première vraie proposition', () => {
    expect(premiereProposition('euh… Napoléon… non, Louis XIV')).toBe('napoleon');
    expect(premiereProposition('Rennes ou Saint-Malo')).toBe('rennes');
    expect(premiereProposition('le confessionnal')).toBe('confessionnal');
  });
});

describe('correction', () => {
  it('accepte la réponse exacte, avec ou sans article', () => {
    expect(juger('La Loire', ['La Loire']).ok).toBe(true);
    expect(juger('loire', ['La Loire']).ok).toBe(true);
    expect(juger("c'est le fémur", ['Le fémur']).ok).toBe(true);
  });
  it('accepte une variante', () => {
    expect(juger('Hercule', ['Héraclès', 'Hercule']).ok).toBe(true);
    expect(juger('Saint-Exupéry', ['Antoine de Saint-Exupéry', 'Saint-Exupéry']).ok).toBe(true);
  });
  it('tolère les fautes de transcription', () => {
    expect(juger('chlorophile', ['La chlorophylle']).ok).toBe(true);
    expect(juger('tartiflète', ['La tartiflette']).ok).toBe(true);
  });
  it('reconnaît à l’oreille', () => {
    expect(juger('jéodézie', ['Géodésie']).ok).toBe(true);
  });
  it('gère les nombres dits en lettres', () => {
    expect(juger('six', ['6']).ok).toBe(true);
    expect(juger('onze', ['11']).ok).toBe(true);
    expect(juger('cinq', ['6']).ok).toBe(false);
  });
  it('refuse une mauvaise réponse', () => {
    expect(juger('géographie', ['Géodésie']).ok).toBe(false);
    expect(juger('Tabernacle', ['Le confessionnal']).ok).toBe(false);
    expect(juger('Jupiter', ['Saturne']).ok).toBe(false);
  });
  it('juge sur la première proposition, pas sur la correction', () => {
    expect(juger('euh Napoléon non Louis XIV', ['Louis XIV']).ok).toBe(false);
    expect(juger('Louis XIV non Napoléon', ['Louis XIV']).ok).toBe(true);
  });
  it('rien dit = faux', () => {
    expect(juger('', ['Saturne']).ok).toBe(false);
    expect(juger('euh…', ['Saturne']).ok).toBe(false);
  });
});
