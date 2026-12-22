/**
 * Challenge game: find a working private key for a fresh identity from public values alone,
 * then decrypt 16 bits that a sender encrypted to that identity.
 *
 * Every game draws a new identity, 16 new bits and new encryption randomness. The lab's own
 * functions map the identity to its target u (`identityToSyndrome`), encrypt the bits
 * (`encryptBit`) and judge the key (`keyValidForSyndrome`, `decryptBit`). The student receives
 * only public values: A, q, the identity, u and the ciphertexts. The authority's
 * trapdoor is never used here, and nothing here repeats the lab's rules.
 */

import {
  createBudgetedGame,
  type KitJudgement,
  type StudentGame,
  type WireValue,
} from 'crypto-lab-hidden-bit/experiments';

import { identityToSyndrome } from '../hash.ts';
import { decryptBit, encryptBit, keyValidForSyndrome, type DualCiphertext } from '../ibe.ts';
import { HALF_Q, M, PUBLIC_MATRIX, Q } from '../params.ts';
import { SeededRandom } from '../random.ts';
import { relationFor } from '../trapdoor.ts';
import type { RandomSource } from '../types.ts';

/** How many bits each game encrypts to its identity. Guessing all of them wins 1 game in 2^16. */
export const CIPHERTEXT_COUNT = 16;
/** `oracle.info()` is free and always returns the same values within one game. */
export const INFO_LIMIT = 8;
/**
 * A key is short when |e1| + |e2| + |e3| + |e4| is at most this number. The noise left after
 * decryption is then at most 1022, and the lab's decoder reads a bit correctly for every noise
 * from -1022 to 1022, so a short key that fits can never decrypt a bit wrongly.
 */
export const MAX_ABS_SUM = 1021;
/** Each number of a returned key must lie from -q to q, so that all arithmetic stays exact. */
export const KEY_LIMIT = Q;

/** The lab's own unbiased `uniformInt` and `nextFloat`, with every 32-bit word from the browser's CSPRNG. */
export class CryptoRandom extends SeededRandom {
  constructor() {
    super('every word comes from crypto.getRandomValues');
  }

  override nextUint32(): number {
    return globalThis.crypto.getRandomValues(new Uint32Array(1))[0]!;
  }
}

/** One game: an identity, its public target u, the hidden bits and their ciphertexts. */
export interface Round {
  readonly identity: string;
  readonly syndrome: readonly number[];
  readonly bits: readonly (0 | 1)[];
  readonly ciphertexts: readonly DualCiphertext[];
}

/** A new identity, 16 new bits and 16 new ciphertexts made by the lab's `encryptBit`. */
export async function drawRound(random: RandomSource = new CryptoRandom()): Promise<Round> {
  const identity = `student-${random.nextUint32().toString(16).padStart(8, '0')}@example.edu`;
  const { syndrome } = await identityToSyndrome(identity);
  const bits = Array.from({ length: CIPHERTEXT_COUNT }, () => (random.uniformInt(0, 1) === 1 ? 1 : 0) as 0 | 1);
  const ciphertexts = bits.map((bit) => encryptBit(syndrome, bit, random));
  return { identity, syndrome, bits, ciphertexts };
}

/** What `recover(oracle)` returns: `return key, bits`. */
export interface KeyAnswer {
  readonly key: readonly number[];
  readonly bits: readonly (0 | 1)[];
}

export interface KeyEvaluation {
  /** A·e = u modulo q: the key belongs to this identity. */
  readonly fitsIdentity: boolean;
  /** |e1| + |e2| + |e3| + |e4| is at most MAX_ABS_SUM. */
  readonly isShort: boolean;
  /** Every returned bit is the bit that was encrypted. */
  readonly bitsCorrect: boolean;
  readonly won: boolean;
  readonly relation: readonly number[];
  readonly absSum: number;
  /** Positions of the returned bits that differ from the encrypted bits. */
  readonly wrongBits: readonly number[];
  /** How many ciphertexts the lab's decoder reads correctly with the returned key. */
  readonly keyDecodes: number;
}

export function absoluteSum(key: readonly number[]): number {
  return key.reduce((sum, value) => sum + Math.abs(value), 0);
}

/** Judge one answer with the lab's own functions and state each win condition separately. */
export function evaluateKeyAnswer(answer: KeyAnswer, round: Round): KeyEvaluation {
  const fitsIdentity = keyValidForSyndrome(answer.key, round.syndrome);
  const absSum = absoluteSum(answer.key);
  const isShort = absSum <= MAX_ABS_SUM;
  const wrongBits = round.bits.flatMap((bit, index) => (answer.bits[index] === bit ? [] : [index]));
  const bitsCorrect = wrongBits.length === 0;
  const keyDecodes = round.ciphertexts.filter(
    (ciphertext, index) => decryptBit(answer.key, ciphertext).bit === round.bits[index],
  ).length;
  return {
    fitsIdentity,
    isShort,
    bitsCorrect,
    won: fitsIdentity && isShort && bitsCorrect,
    relation: relationFor(answer.key),
    absSum,
    wrongBits,
    keyDecodes,
  };
}

const list = (values: readonly number[]): string => `[${values.join(', ')}]`;

/** Say what happened in plain words, naming the first condition that failed. */
export function explainKeyAnswer(
  result: KeyEvaluation,
  round: Round,
): { readonly title: string; readonly detail: string } {
  if (!result.fitsIdentity) {
    return {
      title: 'The key does not fit this identity',
      detail: `A·e modulo ${Q} is ${list(result.relation)}, but the target u of ${round.identity} is ${list(round.syndrome)}. They must be the same two numbers.`,
    };
  }
  if (!result.isShort) {
    return {
      title: 'The key fits, but it is too long',
      detail: `A·e = u holds, but |e1| + |e2| + |e3| + |e4| is ${result.absSum}. A key is short only when this sum is at most ${MAX_ABS_SUM}. Then the noise left after decryption is at most ${MAX_ABS_SUM + 1}, and it can never change a bit.`,
    };
  }
  if (!result.bitsCorrect) {
    const count = result.wrongBits.length;
    return {
      title: 'The key works, but some bits are wrong',
      detail: `${count} of the ${CIPHERTEXT_COUNT} bits you returned ${count === 1 ? 'differs' : 'differ'} from the encrypted bits. The first wrong bit is at position ${result.wrongBits[0]}, counting from 0. With your key, this lab's decoder reads ${result.keyDecodes} of the ${CIPHERTEXT_COUNT} bits correctly: compute c − e·p modulo q, then choose 0 if the result is closer to 0 than to ${HALF_Q}, and 1 otherwise. Modulo q, ${Q - 1} is only 1 step away from 0.`,
    };
  }
  return {
    title: `All ${CIPHERTEXT_COUNT} bits decrypted`,
    detail: `Your key fits ${round.identity}, |e1| + |e2| + |e3| + |e4| is ${result.absSum}, and all ${CIPHERTEXT_COUNT} bits are right. The authority never gave you this key. Any short key that fits decrypts, not only the authority's own key.`,
  };
}

const SHAPE = `recover(oracle) must return two lists: return key, bits. The key holds ${M} whole numbers, and bits holds ${CIPHERTEXT_COUNT} numbers, each 0 or 1.`;

function returned(raw: unknown): string {
  if (raw instanceof Uint8Array) return 'bytes';
  if (Array.isArray(raw)) return `a list of ${raw.length} item${raw.length === 1 ? '' : 's'}`;
  if (raw === null) return 'None';
  if (typeof raw === 'boolean') return 'True or False';
  if (typeof raw === 'number') return 'a number';
  if (typeof raw === 'string') return 'text';
  return 'a dictionary';
}

/** Check the shape of the answer. A wrong shape ends the game as an error, never as a loss. */
export function readKeyAnswer(raw: unknown): KeyAnswer {
  if (!Array.isArray(raw) || raw.length !== 2) {
    throw new Error(`${SHAPE} Your program returned ${returned(raw)}.`);
  }
  const [key, bits] = raw as [unknown, unknown];
  if (!Array.isArray(key) || key.length !== M) {
    throw new Error(`The key must be a list of ${M} whole numbers, for example [3, -5, 0, 12]. Your key is ${returned(key)}.`);
  }
  const badNumber = key.findIndex(
    (value: unknown) => typeof value !== 'number' || !Number.isSafeInteger(value) || Math.abs(value) > KEY_LIMIT,
  );
  if (badNumber >= 0) {
    throw new Error(`key[${badNumber}] must be a whole number from -${KEY_LIMIT} to ${KEY_LIMIT}. Adding or subtracting q does not change A·e modulo q, so you can bring a number closer to 0.`);
  }
  if (!Array.isArray(bits) || bits.length !== CIPHERTEXT_COUNT) {
    throw new Error(`bits must be a list of ${CIPHERTEXT_COUNT} numbers, one for each ciphertext, each 0 or 1. Your bits are ${returned(bits)}.`);
  }
  const badBit = bits.findIndex((value: unknown) => value !== 0 && value !== 1);
  if (badBit >= 0) {
    throw new Error(`bits[${badBit}] must be the number 0 or 1${typeof bits[badBit] === 'boolean' ? ', not True or False' : ''}.`);
  }
  return {
    key: key.map((value: number) => value + 0),
    bits: bits.map((value: number) => (value === 1 ? 1 : 0)),
  };
}

export interface PublicSearchOptions {
  /** A fixed game for tests. Real games always draw a new one. */
  readonly round?: Round;
}

/** One fresh game for the browser Challenge. */
export async function createPublicSearchChallenge(
  options: PublicSearchOptions = {},
): Promise<StudentGame<KeyAnswer>> {
  const round = options.round ?? await drawRound();
  const info: WireValue = {
    identity: round.identity,
    u: [...round.syndrome],
    A: PUBLIC_MATRIX.map((row) => [...row]),
    q: Q,
    max_abs_sum: MAX_ABS_SUM,
    ciphertexts: round.ciphertexts.map(({ p, c }) => ({ p: [...p], c })),
  };

  return createBudgetedGame<KeyAnswer>({
    budget: 0,
    publicLimit: INFO_LIMIT,
    methods: {
      info: {
        counted: false,
        run(argument: unknown): WireValue {
          const empty = Array.isArray(argument) && argument.length === 0;
          if (!empty) throw new Error('Call oracle.info() with nothing between the parentheses.');
          return info;
        },
      },
    },
    parseResult: readKeyAnswer,
    judge(answer: KeyAnswer): KitJudgement {
      const result = evaluateKeyAnswer(answer, round);
      return {
        won: result.won,
        ...explainKeyAnswer(result, round),
        record: {
          exercise: 'public-search',
          identity: round.identity,
          u: [...round.syndrome],
          returned_key: [...answer.key],
          returned_bits: [...answer.bits],
          encrypted_bits: [...round.bits],
          a_times_key: [...result.relation],
          abs_sum: result.absSum,
          fits_identity: result.fitsIdentity,
          is_short: result.isShort,
          bits_correct: result.bitsCorrect,
          wrong_bit_positions: [...result.wrongBits],
          bits_this_key_decodes: result.keyDecodes,
        },
      };
    },
  });
}
