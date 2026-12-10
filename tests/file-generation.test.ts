import { describe, expect, it } from 'vitest';
import { FileGeneration } from '../src/voix/jean-pierre';

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe('file de génération ElevenLabs', () => {
  it('ne dépasse jamais 2 générations simultanées', async () => {
    const f = new FileGeneration(2);
    let actifs = 0, max = 0;
    await Promise.all(Array.from({ length: 7 }, () => f.tour(() => false, async () => { actifs++; max = Math.max(max, actifs); await pause(5); actifs--; })));
    expect(max).toBe(2);
  });
  it('fait passer une phrase urgente devant les préchargements', async () => {
    const f = new FileGeneration(1);
    const ordre: string[] = [];
    const job = (n: string, urgent = false) => f.tour(() => urgent, async () => { ordre.push(n); await pause(2); });
    await Promise.all([job('a'), job('b'), job('c'), job('urgent', true)]);
    expect(ordre).toEqual(['a', 'urgent', 'b', 'c']);
  });
});
