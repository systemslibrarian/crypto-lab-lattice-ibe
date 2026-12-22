import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { CIPHERTEXT_COUNT, INFO_LIMIT, MAX_ABS_SUM } from './challenge/public-search.ts';
import { publicPreimageSearch } from './attack.ts';
import { centeredMod, invertTwoByTwo, matVec } from './math.ts';
import { PUBLIC_MATRIX, PUBLIC_SEARCH_BOUND, Q } from './params.ts';
import { relationFor } from './trapdoor.ts';
import { QUICK_REFERENCE, correctQuickReference, publicSearch } from './student-challenge.ts';

const kitFile = (path: string): string => readFileSync(new URL(`../python/${path}`, import.meta.url), 'utf8');

describe('Challenge panel definition', () => {
  it('shows the kit’s own starter and solution and states the game’s numbers', async () => {
    expect(publicSearch.python?.starter).toBe(kitFile('starters/public_search.py'));
    expect(publicSearch.worked?.pythonSource).toBe(kitFile('solutions/public_search.py'));
    expect(publicSearch.python?.starter).toContain('def recover(oracle) -> tuple[list[int], list[int]]:');
    expect(publicSearch.metric.kind).toBe('recovery');
    expect(publicSearch.metric.explanation).toContain(`at most ${MAX_ABS_SUM}`);
    expect(publicSearch.metric.explanation).toContain(`all ${CIPHERTEXT_COUNT} bits`);
    expect(publicSearch.card?.budget).toContain(`up to ${INFO_LIMIT} times`);
    expect(publicSearch.card?.links?.map((link) => link.href)).toEqual(['https://doi.org/10.1145/1374376.1374407']);
    const game = await publicSearch.createGame();
    const info = await game.oracles.info!([]) as { identity: string; ciphertexts: unknown[] };
    expect(info.identity).toMatch(/^student-[0-9a-f]{8}@example\.edu$/);
    expect(info.ciphertexts).toHaveLength(CIPHERTEXT_COUNT);
  });

  it('tells the truth about both searches: at least 12 keys in the box, and 49 pairs are enough', () => {
    const inverse = invertTwoByTwo(PUBLIC_MATRIX.map((row) => row.slice(0, 2)), Q);
    const small = [-3, -2, -1, 0, 1, 2, 3];
    const pairs = small.flatMap((e3) => small.map((e4) => [e3, e4] as const));
    expect(publicSearch.worked?.explanation).toContain(`one of these ${pairs.length} pairs always gives a short key`);
    expect(publicSearch.worked?.explanation).toContain('at least 12 keys');
    // A sample. The exhaustive counts over all 4093² targets are stated in the README.
    for (let index = 0; index < 5000; index += 1) {
      const u = [(index * 1709) % Q, (index * index + 31 * index) % Q];
      const found = pairs.some(([e3, e4]) => {
        const rest = PUBLIC_MATRIX.map((row, i) => u[i]! - row[2]! * e3 - row[3]! * e4);
        const key = [...matVec(inverse, rest).map((value) => centeredMod(value, Q)), e3, e4];
        if (index < 20) expect(relationFor(key)).toEqual(u);
        return key.reduce((sum, value) => sum + Math.abs(value), 0) <= MAX_ABS_SUM;
      });
      expect(found, `u = ${u.join(', ')}`).toBe(true);
      if (index < 10) expect(publicPreimageSearch(u, PUBLIC_SEARCH_BOUND).matches).toBeGreaterThanOrEqual(12);
    }
  });

  it('replaces the shared quick-reference lines about bytes with this return type', () => {
    const item = (text: string) => ({ textContent: text, innerHTML: text, removed: false, remove() { this.removed = true; } });
    const items = [
      item('Follow the starter’s entry point: recover returns bytes, and build_input() returns serialized bytes.'),
      item('Return shapes: … Recovery and construction use the exact byte format on the card.'),
      item('print(...) works.'),
    ];
    correctQuickReference({ querySelectorAll: () => items } as unknown as ParentNode);
    expect(items.map(({ innerHTML, removed }) => [innerHTML, removed])).toEqual([
      [QUICK_REFERENCE, false],
      [items[1]!.textContent, true],
      ['print(...) works.', false],
    ]);
    expect(QUICK_REFERENCE).toContain('<code>return key, bits</code>');
  });
});
