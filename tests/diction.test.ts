import { describe, it, expect } from 'vitest';
import { decouper, pointDeReprise, suspenseAuto, texteVoix, texteVoixSuspense, PROFILS, type Profil } from '../src/voix/diction';
import { QUESTIONS_MANCHE1 } from '../src/core/questions';

// Profil de test pour la mécanique des pauses (les profils réels laissent la voix respirer seule)
const P: Profil = { vitesse: 1, pauseApresAnnonce: 450, respiration: 80, suspense: 350, entreIndices: 250, reprise: 'segment', reculMax: 6 };

describe('balisage des questions', () => {
  it('retire les « | » du texte affiché et du texte envoyé à la voix', () => {
    const t = 'Quel peintre, né aux Pays-Bas, | a peint les Tournesols ?';
    expect(decouper(t, P).mots.join(' ')).toBe('Quel peintre, né aux Pays-Bas, a peint les Tournesols ?');
    expect(texteVoix(t)).toBe('Quel peintre, né aux Pays-Bas, a peint les Tournesols ?');
  });
  it('respiration aux virgules, suspense au « | », rien après le dernier mot', () => {
    const d = decouper('Quel peintre, né aux Pays-Bas, | a peint les Tournesols ?', P);
    expect(d.pauses[1]).toBe(P.respiration);                 // « peintre, »
    expect(d.pauses[4]).toBe(P.respiration + P.suspense);    // « Pays-Bas, | »
    expect(d.pauses[d.mots.length - 1]).toBe(0);
    expect(d.segments).toEqual([0, 2, 5]);
  });
  it('neuf points gagnants : aucune pause tenue dans la question (la voix respire seule)', () => {
    const d = decouper('Quel compositeur autrichien, enfant prodige né à Salzbourg en 1756, a écrit l’opéra La Flûte enchantée ?', PROFILS.neufPoints);
    expect(d.pauses.every((p) => p === 0)).toBe(true);
  });
  it('le suspense est écrit dans le texte de la voix, sans changer le nombre de mots', () => {
    const t = 'Quel compositeur autrichien, enfant prodige né à Salzbourg en 1756, a écrit l’opéra La Flûte enchantée ?';
    const v = texteVoixSuspense(t);
    expect(v).toBe('Quel compositeur autrichien, enfant prodige né à Salzbourg en 1756… a écrit l’opéra La Flûte enchantée ?');
    expect(v.split(' ')).toHaveLength(t.split(' ').length);
    expect(texteVoixSuspense('Quel peintre, | né aux Pays-Bas, a peint les Tournesols ?')).toBe('Quel peintre… né aux Pays-Bas, a peint les Tournesols ?');
  });
  it('pause entre indices (phrases) pour le face-à-face', () => {
    const F = PROFILS.faceAFace;
    const d = decouper('Je suis né en Corse. Je suis devenu empereur. Qui suis-je ?', F);
    expect(d.indices).toEqual([0, 5, 9]);
    expect(d.pauses[4]).toBe(F.entreIndices);
  });
  it('quatre à la suite : aucune pause', () => {
    const d = decouper('Quelle ville, capitale du Japon, | accueille les Jeux de 2020 ?', PROFILS.quatreALaSuite);
    expect(d.pauses.every((p) => p === 0)).toBe(true);
  });
});

describe('suspense automatique', () => {
  it('à la dernière virgule, dans la seconde moitié de la question', () => {
    const m = 'Quel compositeur autrichien, enfant prodige né à Salzbourg en 1756, a écrit l’opéra La Flûte enchantée ?'.split(' ');
    expect(m[suspenseAuto(m)]).toBe('1756,');
  });
  it('pas de suspense sur une question courte ou sans virgule', () => {
    expect(suspenseAuto('Combien de cordes compte une guitare classique ?'.split(' '))).toBe(-1);
    expect(suspenseAuto('Quel os, le plus long, relie la hanche au genou ?'.split(' '))).toBe(-1);
  });
  it('un « | » explicite remplace le suspense automatique', () => {
    const d = decouper('Quel compositeur autrichien, | enfant prodige né à Salzbourg en 1756, a écrit l’opéra La Flûte enchantée ?', P);
    expect(d.pauses[2]).toBe(P.respiration + P.suspense);
    expect(d.pauses[9]).toBe(P.respiration);
  });
  it('la banque de démo reste lisible : pas plus de 1,2 s de pauses ajoutées par question', () => {
    for (const q of QUESTIONS_MANCHE1) {
      const d = decouper(q.texte, P);
      expect(d.pauses.reduce((s, p) => s + p, 0)).toBeLessThanOrEqual(1200);
    }
  });
});

describe('reprise après une mauvaise réponse', () => {
  const d = decouper('Quel peintre néerlandais, auteur des Tournesols et de La Nuit étoilée, s’est coupé une partie de l’oreille ?', P);
  it('reprend au début du segment en cours', () => {
    expect(pointDeReprise(d, 6, P)).toBe(3); // arrêté sur « et » → relit « auteur des Tournesols »
  });
  it('arrêté pendant une pause : repart au mot suivant', () => {
    expect(pointDeReprise(d, 3, P)).toBe(3);
  });
  it('ne relit jamais plus de reculMax mots', () => {
    const long = decouper('Un deux trois quatre cinq six sept huit neuf dix onze douze ?', P);
    expect(pointDeReprise(long, 10, P)).toBe(10);
  });
  it('neuf points gagnants : reprend un mot avant l’arrêt', () => {
    expect(pointDeReprise(d, 6, PROFILS.neufPoints)).toBe(5);
    expect(pointDeReprise(d, 0, PROFILS.neufPoints)).toBe(0);
  });
  it('quatre à la suite : repart au mot exact ; face-à-face : au début de l’indice', () => {
    expect(pointDeReprise(d, 6, PROFILS.quatreALaSuite)).toBe(6);
    const f = decouper('Je suis né en Corse. Je suis devenu empereur des Français. Qui suis-je ?', PROFILS.faceAFace);
    expect(pointDeReprise(f, 8, PROFILS.faceAFace)).toBe(5);
  });
});

import { annonce, reponseFausse, sansTags } from '../src/voix/repliques';
describe('petites phrases variées', () => {
  it('jamais deux fois de suite la même réponse fausse', () => {
    let avant = '';
    for (let i = 0; i < 50; i++) { const r = reponseFausse(); expect(r).not.toBe(avant); avant = r; }
  });
  it('annonces : valeur et thème toujours présents, tags retirés à l’affichage', () => {
    for (let i = 0; i < 30; i++) {
      const a = sansTags(annonce(2, 'Musique'));
      expect(a).toMatch(/deux points/i); expect(a).toMatch(/Musique/); expect(a).not.toMatch(/\[/);
    }
  });
});
