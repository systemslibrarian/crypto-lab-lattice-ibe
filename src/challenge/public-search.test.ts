import { readFileSync } from 'node:fs';
import type { StudentGame } from 'crypto-lab-hidden-bit/experiments';
import { describe, expect, it } from 'vitest';

import { publicPreimageSearch } from '../attack.ts';
import { identityToSyndrome } from '../hash.ts';
import { decryptBit, encryptBit } from '../ibe.ts';
import { PUBLIC_MATRIX, PUBLIC_SEARCH_BOUND, Q } from '../params.ts';
import { relationFor } from '../trapdoor.ts';
import type { RandomSource } from '../types.ts';
import {
  CIPHERTEXT_COUNT,
  absoluteSum,
  CryptoRandom,
  INFO_LIMIT,
  KEY_LIMIT,
  MAX_ABS_SUM,
  createPublicSearchChallenge,
  drawRound,
  evaluateKeyAnswer,
  explainKeyAnswer,
  readKeyAnswer,
  type KeyAnswer,
  type Round,
} from './public-search.ts';

/** Values computed with Python's hashlib and plain integer arithmetic, checked with OpenSSL. */
interface FixtureAnswer {
  name: string; key: number[]; bits: (0 | 1)[]; fits_identity: boolean; is_short: boolean;
  bits_correct: boolean; won: boolean; title: string; wrong_bits: number; bits_this_key_decodes: number;
  a_times_key: number[]; abs_sum: number;
}
const fixture = JSON.parse(
  readFileSync(new URL('../../python/fixtures/public-search.json', import.meta.url), 'utf8'),
) as {
  q: number; A: number[][]; half_q: number; search_bound: number; max_abs_sum: number;
  identities: { identity: string; first_block_sha256: string; u: number[]; rejected_words: number; blocks: number }[];
  game: {
    identity: string; u: number[]; bits: (0 | 1)[]; secrets: number[][]; vector_errors: number[][];
    scalar_errors: number[]; ciphertexts: { p: number[]; c: number }[]; box_keys: number[][];
    linear_algebra_key: number[]; linear_algebra_key_bits: (0 | 1)[]; zero_key_bits: (0 | 1)[];
  };
  linear_algebra_examples: { identity: string; u: number[]; key: number[]; abs_sum: number; is_short: boolean }[];
  answers: FixtureAnswer[];
};

/** Hands out planned values in order, as the lab's encryptBit and drawRound ask for them. */
class ScriptedRandom implements RandomSource {
  private readonly queue: number[];
  constructor(values: readonly number[]) { this.queue = [...values]; }
  private next(): number {
    const value = this.queue.shift();
    if (value === undefined) throw new Error('script exhausted');
    return value;
  }
  nextUint32(): number { return this.next(); }
  nextFloat(): number { throw new Error('not used'); }
  uniformInt(minInclusive: number, maxInclusive: number): number {
    const value = this.next();
    if (value < minInclusive || value > maxInclusive) throw new Error(`script value ${value} outside ${minInclusive}..${maxInclusive}`);
    return value;
  }
}

/** encryptBit draws s1, s2, then two bits for each error (x = first - second). */
const errorDraws = (error: number): number[] => (error === 1 ? [1, 0] : error === -1 ? [0, 1] : [0, 0]);
const encryptionScript = (index: number): number[] => [
  ...fixture.game.secrets[index]!,
  ...fixture.game.vector_errors[index]!.flatMap(errorDraws),
  ...errorDraws(fixture.game.scalar_errors[index]!),
];
const roundScript = (): number[] => [
  Number.parseInt(fixture.game.identity.slice(8, 16), 16),
  ...fixture.game.bits,
  ...fixture.game.bits.flatMap((_, index) => encryptionScript(index)),
];
const fixtureRound = (): Promise<Round> => drawRound(new ScriptedRandom(roundScript()));

type Info = {
  identity: string; u: number[]; A: number[][]; q: number; max_abs_sum: number;
  ciphertexts: { p: number[]; c: number }[];
};
const info = async (game: StudentGame<KeyAnswer>): Promise<Info> => await game.oracles.info!([]) as unknown as Info;

/** The worked solution in TypeScript: the lab's own public search, then the lab's decoder. */
function solve(given: Info): KeyAnswer {
  const key = publicPreimageSearch(given.u, PUBLIC_SEARCH_BOUND).key!;
  return { key, bits: given.ciphertexts.map((ciphertext) => decryptBit(key, ciphertext).bit) };
}

/** The control: the same program with the search removed, so it decodes with the zero key. */
function zeroKey(given: Info): KeyAnswer {
  const key = [0, 0, 0, 0];
  return { key, bits: given.ciphertexts.map((ciphertext) => decryptBit(key, ciphertext).bit) };
}

const play = async (game: StudentGame<KeyAnswer>, answer: KeyAnswer) =>
  await game.finish(game.parseResult([answer.key, answer.bits]));

describe('Lattice IBE public-search Challenge', () => {
  it('pins the limits and discloses only the public values', async () => {
    expect([CIPHERTEXT_COUNT, INFO_LIMIT, MAX_ABS_SUM, KEY_LIMIT]).toEqual([16, 8, 1021, 4093]);
    expect(fixture.max_abs_sum).toBe(MAX_ABS_SUM);
    const game = await createPublicSearchChallenge({ round: await fixtureRound() });
    const given = await info(game);
    expect(Object.keys(given).sort()).toEqual(['A', 'ciphertexts', 'identity', 'max_abs_sum', 'q', 'u']);
    expect(given).toEqual({
      identity: fixture.game.identity,
      u: fixture.game.u,
      A: fixture.A,
      q: fixture.q,
      max_abs_sum: fixture.max_abs_sum,
      ciphertexts: fixture.game.ciphertexts,
    });
    for (const ciphertext of given.ciphertexts) expect(Object.keys(ciphertext).sort()).toEqual(['c', 'p']);
    expect(await info(game)).toEqual(given);
  });

  it('reproduces the independent fixture with the lab’s own functions', async () => {
    for (const entry of fixture.identities) {
      const mapped = await identityToSyndrome(entry.identity);
      expect([mapped.syndrome, mapped.digestHex, mapped.rejectedWords, mapped.blocks], entry.identity)
        .toEqual([entry.u, entry.first_block_sha256, entry.rejected_words, entry.blocks]);
    }
    const round = await fixtureRound();
    expect([round.identity, round.syndrome, round.bits]).toEqual([fixture.game.identity, fixture.game.u, fixture.game.bits]);
    expect(round.ciphertexts.map(({ p, c }) => ({ p, c }))).toEqual(fixture.game.ciphertexts);
    const single = encryptBit(fixture.game.u, fixture.game.bits[0]!, new ScriptedRandom(encryptionScript(0)));
    expect({ p: single.p, c: single.c }).toEqual(fixture.game.ciphertexts[0]);

    for (const key of fixture.game.box_keys) {
      expect(relationFor(key)).toEqual(fixture.game.u);
      expect(round.ciphertexts.map((ciphertext) => decryptBit(key, ciphertext).bit)).toEqual(fixture.game.bits);
    }
    expect(publicPreimageSearch(fixture.game.u, PUBLIC_SEARCH_BOUND).matches).toBe(fixture.game.box_keys.length);
    const decode = (key: number[]): number[] => round.ciphertexts.map((ciphertext) => decryptBit(key, ciphertext).bit);
    expect(decode(fixture.game.linear_algebra_key)).toEqual(fixture.game.linear_algebra_key_bits);
    expect(decode([0, 0, 0, 0])).toEqual(fixture.game.zero_key_bits);

    for (const answer of fixture.answers) {
      const result = evaluateKeyAnswer(readKeyAnswer([answer.key, answer.bits]), round);
      expect({
        fits_identity: result.fitsIdentity, is_short: result.isShort, bits_correct: result.bitsCorrect, won: result.won,
        title: explainKeyAnswer(result, round).title, wrong_bits: result.wrongBits.length,
        bits_this_key_decodes: result.keyDecodes, a_times_key: result.relation, abs_sum: result.absSum,
      }, answer.name).toEqual({
        fits_identity: answer.fits_identity, is_short: answer.is_short, bits_correct: answer.bits_correct, won: answer.won,
        title: answer.title, wrong_bits: answer.wrong_bits, bits_this_key_decodes: answer.bits_this_key_decodes,
        a_times_key: answer.a_times_key, abs_sum: answer.abs_sum,
      });
    }
  });

  it('is won by the public search in fresh games and never by the zero key', async () => {
    for (let trial = 0; trial < 3; trial += 1) {
      const game = await createPublicSearchChallenge();
      const outcome = await play(game, solve(await info(game)));
      expect(outcome).toMatchObject({ won: true, title: 'All 16 bits decrypted' });

      const control = await createPublicSearchChallenge();
      const lost = await play(control, zeroKey(await info(control)));
      expect(lost).toMatchObject({ won: false, title: 'The key does not fit this identity' });

      const starter = await createPublicSearchChallenge();
      const nothing = await play(starter, { key: [0, 0, 0, 0], bits: Array<0>(CIPHERTEXT_COUNT).fill(0) });
      expect(nothing.won).toBe(false);
    }
  });

  it('draws a new identity, new bits and new ciphertexts for every game', async () => {
    const [first, second] = [await drawRound(), await drawRound()];
    expect(first.identity).toMatch(/^student-[0-9a-f]{8}@example\.edu$/);
    expect(first.identity).not.toBe(second.identity);
    expect(first.syndrome).toEqual((await identityToSyndrome(first.identity)).syndrome);
    expect(first.ciphertexts.map(({ secret }) => secret)).not.toEqual(second.ciphertexts.map(({ secret }) => secret));
    const words = new CryptoRandom();
    expect(new Set(Array.from({ length: 8 }, () => words.nextUint32())).size).toBe(8);
    // Each game mixes zeros and ones. Four games in a row with 16 equal bits: probability 2^-60.
    const mixed = await Promise.all(Array.from({ length: 4 }, () => drawRound()));
    expect(mixed.some((round) => new Set(round.bits).size === 2)).toBe(true);
    // Two games of the page itself are different too, not only two rounds.
    const [gameA, gameB] = [await info(await createPublicSearchChallenge()), await info(await createPublicSearchChallenge())];
    expect(gameA.identity).not.toBe(gameB.identity);
    expect(gameA.u).toEqual((await identityToSyndrome(gameA.identity)).syndrome);
    expect(gameA.ciphertexts).not.toEqual(gameB.ciphertexts);
    for (const round of [first, second, ...mixed]) {
      round.ciphertexts.forEach((ciphertext, index) => expect(ciphertext.encodedBit).toBe(round.bits[index]));
    }
    // A key found in one game does not fit the next game.
    const key = publicPreimageSearch(first.syndrome, PUBLIC_SEARCH_BOUND).key!;
    expect(evaluateKeyAnswer({ key, bits: second.bits }, second).fitsIdentity).toBe(false);
  });

  it('needs a fitting key, a short key and the right bits, each on its own', async () => {
    const round = await fixtureRound();
    const conditions = (key: readonly number[], bits: readonly (0 | 1)[]): unknown => {
      const { fitsIdentity, isShort, bitsCorrect, won } = evaluateKeyAnswer({ key, bits }, round);
      return { fitsIdentity, isShort, bitsCorrect, won };
    };
    const all = { fitsIdentity: true, isShort: true, bitsCorrect: true, won: true };
    const key = fixture.game.box_keys[0]!;
    const bits = fixture.game.bits;
    expect(conditions(key, bits)).toEqual(all);
    expect(conditions([key[0]!, key[1]!, key[2]!, key[3]! + 1], bits)).toEqual({ ...all, fitsIdentity: false, won: false });
    expect(conditions(fixture.game.linear_algebra_key, bits)).toEqual({ ...all, isShort: false, won: false });
    // A long key that fits: add q to one number. It still decodes some bits, but it is not short.
    expect(conditions([key[0]! + Q, key[1]!, key[2]!, key[3]!], bits)).toEqual({ ...all, isShort: false, won: false });
    const flipped = bits.map((bit, index) => (index === 15 ? 1 - bit : bit) as 0 | 1);
    expect(conditions(key, flipped)).toEqual({ ...all, bitsCorrect: false, won: false });
    // Any short key that fits wins, also one outside the box that the page searches.
    const wide = fixture.answers.find((answer) => answer.name === 'short key outside the search box')!;
    expect(Math.max(...wide.key.map(Math.abs))).toBeGreaterThan(PUBLIC_SEARCH_BOUND);
    expect(conditions(wide.key, bits)).toEqual(all);
  });

  it('puts the short limit exactly where the lab’s decoder can first fail', () => {
    // Noise x' - e·x with x = (1, 0, 0, 0) and x' = -1 is -1 - e1. For bit 1 the decoder fails from noise -1023 on.
    const ciphertextFor = (key: readonly number[]) => {
      const u = relationFor(key);
      return { u, ciphertext: encryptBit(u, 1, new ScriptedRandom([7, 11, 1, 0, 0, 0, 0, 0, 0, 0, 0, 1])) };
    };
    for (const [e1, decodes, short] of [[1021, 1, true], [1022, 0, false]] as const) {
      const key = [e1, 0, 0, 0];
      const { u, ciphertext } = ciphertextFor(key);
      expect(decryptBit(key, ciphertext).bit, `e1 = ${e1}`).toBe(decodes);
      const round: Round = { identity: 'student-boundary@example.edu', syndrome: u, bits: Array<1>(16).fill(1), ciphertexts: Array(16).fill(ciphertext) };
      const result = evaluateKeyAnswer({ key, bits: round.bits }, round);
      expect([result.fitsIdentity, result.absSum, result.isShort]).toEqual([true, e1, short]);
    }
    expect(absoluteSum([-300, 300, -221, 200])).toBe(MAX_ABS_SUM);
  });

  it('lets linear algebra alone win only when its key happens to be short', async () => {
    for (const example of fixture.linear_algebra_examples) {
      expect(relationFor(example.key)).toEqual(example.u);
      expect((await identityToSyndrome(example.identity)).syndrome).toEqual(example.u);
      const round = await drawRound(new ScriptedRandom([
        Number.parseInt(example.identity.slice(8, 16), 16),
        ...fixture.game.bits,
        ...fixture.game.bits.flatMap((_, index) => encryptionScript(index)),
      ]));
      const bits = round.ciphertexts.map((ciphertext) => decryptBit(example.key, ciphertext).bit);
      const result = evaluateKeyAnswer({ key: example.key, bits }, round);
      expect([result.absSum, result.isShort, result.won], example.identity).toEqual([example.abs_sum, example.is_short, example.is_short]);
    }
  });

  it('names the first thing that went wrong in plain words', async () => {
    const round = await fixtureRound();
    const explain = (key: readonly number[], bits: readonly (0 | 1)[]): string => {
      const { title, detail } = explainKeyAnswer(evaluateKeyAnswer({ key, bits }, round), round);
      return `${title}: ${detail}`;
    };
    const key = fixture.game.box_keys[0]!;
    const bits = fixture.game.bits;
    expect(explain(key, bits)).toBe(
      `All 16 bits decrypted: Your key fits ${fixture.game.identity}, |e1| + |e2| + |e3| + |e4| is 139, and all 16 bits are right. The authority never gave you this key. Any short key that fits decrypts, not only the authority's own key.`,
    );
    expect(explain([0, 0, 0, 0], fixture.game.zero_key_bits)).toBe(
      `The key does not fit this identity: A·e modulo 4093 is [0, 0], but the target u of ${fixture.game.identity} is [${fixture.game.u.join(', ')}]. They must be the same two numbers.`,
    );
    expect(explain(fixture.game.linear_algebra_key, bits)).toBe(
      'The key fits, but it is too long: A·e = u holds, but |e1| + |e2| + |e3| + |e4| is 1077. A key is short only when this sum is at most 1021. Then the noise left after decryption is at most 1022, and it can never change a bit.',
    );
    const one = bits.map((bit, index) => (index === 5 ? 1 - bit : bit) as 0 | 1);
    expect(explain(key, one)).toBe(
      "The key works, but some bits are wrong: 1 of the 16 bits you returned differs from the encrypted bits. The first wrong bit is at position 5, counting from 0. With your key, this lab's decoder reads 16 of the 16 bits correctly: compute c − e·p modulo q, then choose 0 if the result is closer to 0 than to 2046, and 1 otherwise. Modulo q, 4092 is only 1 step away from 0.",
    );
    const two = one.map((bit, index) => (index === 9 ? 1 - bit : bit) as 0 | 1);
    expect(explain(key, two)).toContain('2 of the 16 bits you returned differ from');
  });

  it('stops the game on a wrong return type, an argument to info() or too many calls', async () => {
    const key = fixture.game.box_keys[0]!;
    const bits = fixture.game.bits;
    expect(readKeyAnswer([key, bits])).toEqual({ key, bits });
    expect(readKeyAnswer([[4093, -4093, -0, 0], [-0, ...bits.slice(1)]])).toEqual({ key: [4093, -4093, 0, 0], bits: [0, ...bits.slice(1)] });
    expect(Object.is(readKeyAnswer([[-0, 0, 0, 0], bits]).key[0], 0)).toBe(true);
    const refusals: [unknown, RegExp][] = [
      [7, /must return two lists: return key, bits\. .*returned a number/],
      [null, /returned None/],
      [true, /returned True or False/],
      ['0110', /returned text/],
      [new Uint8Array(2), /returned bytes/],
      [{ key, bits }, /returned a dictionary/],
      [[key], /returned a list of 1 item\./],
      [[key, bits, bits], /returned a list of 3 items/],
      [[bits, key], /The key must be a list of 4 whole numbers.*a list of 16 items/],
      [[key.slice(0, 3), bits], /The key must be a list of 4 whole numbers/],
      [[new Uint8Array(4), bits], /Your key is bytes/],
      [[[1, 2, 3, '4'], bits], /key\[3\] must be a whole number from -4093 to 4093\. Adding or subtracting q/],
      [[[1, 2, 3, 1.5], bits], /key\[3\] must/],
      [[[1, 2, 4094, 4], bits], /key\[2\] must/],
      [[[-4094, 2, 3, 4], bits], /key\[0\] must/],
      [[[1, 2, 3, true], bits], /key\[3\] must/],
      [[key, bits.slice(1)], /bits must be a list of 16 numbers.*a list of 15 items/],
      [[key, [...bits, 0]], /bits must be a list of 16 numbers.*a list of 17 items/],
      [[key, new Uint8Array(16)], /Your bits are bytes/],
      [[key, [...bits.slice(1), 2]], /bits\[15\] must be the number 0 or 1\.$/],
      [[key, [true, ...bits.slice(1)]], /bits\[0\] must be the number 0 or 1, not True or False/],
      [[key, ['1', ...bits.slice(1)]], /bits\[0\] must be the number 0 or 1\.$/],
    ];
    for (const [raw, message] of refusals) expect(() => readKeyAnswer(raw), String(message)).toThrow(message);

    const game = await createPublicSearchChallenge({ round: await fixtureRound() });
    expect(game.parseResult([key, bits])).toEqual({ key, bits });
    for (const argument of [null, 'please', [1], {}]) {
      const asked = await createPublicSearchChallenge({ round: await fixtureRound() });
      await expect(asked.oracles.info!(argument)).rejects.toThrow(/nothing between the parentheses/);
      await expect(asked.oracles.info!([])).rejects.toThrow(/ended/);
    }
    const busy = await createPublicSearchChallenge({ round: await fixtureRound() });
    for (let call = 0; call < INFO_LIMIT; call += 1) await busy.oracles.info!([]);
    await expect(busy.oracles.info!([])).rejects.toThrow(/at most 8 calls/);
  });

  it('records every decision with the result', async () => {
    const game = await createPublicSearchChallenge({ round: await fixtureRound() });
    const key = fixture.game.linear_algebra_key;
    const outcome = await play(game, { key, bits: fixture.game.linear_algebra_key_bits });
    expect(outcome.record).toEqual({
      exercise: 'public-search',
      identity: fixture.game.identity,
      u: fixture.game.u,
      returned_key: key,
      returned_bits: fixture.game.linear_algebra_key_bits,
      encrypted_bits: fixture.game.bits,
      a_times_key: fixture.game.u,
      abs_sum: 1077,
      fits_identity: true,
      is_short: false,
      bits_correct: false,
      wrong_bit_positions: fixture.game.bits.flatMap((bit, index) => (fixture.game.linear_algebra_key_bits[index] === bit ? [] : [index])),
      bits_this_key_decodes: 12,
    });
    expect(outcome.queries).toEqual([]);
    expect(PUBLIC_MATRIX).toEqual(fixture.A);
  });
});
