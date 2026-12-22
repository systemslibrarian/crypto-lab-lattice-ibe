import 'crypto-lab-hidden-bit/experiments/style.css';
import {
  mountStudentWorkspace,
  type StudentExercise,
  type StudentWorkspace,
} from 'crypto-lab-hidden-bit/experiments';

import publicSearchSolution from '../python/solutions/public_search.py?raw';
import publicSearchStarter from '../python/starters/public_search.py?raw';
import {
  CIPHERTEXT_COUNT,
  INFO_LIMIT,
  MAX_ABS_SUM,
  createPublicSearchChallenge,
  type KeyAnswer,
} from './challenge/public-search.ts';
import { HALF_Q, Q } from './params.ts';

/** The shared panel can also run JavaScript. This lab offers Python only, so this is never shown. */
const UNUSED_JAVASCRIPT = 'async function attack() { return [[0, 0, 0, 0], []]; }';

const API_HINT = `def recover(oracle) -> tuple[list[int], list[int]]. Call oracle.info() with nothing between the parentheses. It returns a dictionary with "identity", "u" (2 numbers), "A" (2 rows of 4 numbers), "q", "max_abs_sum" and "ciphertexts": a list of ${CIPHERTEXT_COUNT} dictionaries, each with "p" (4 numbers) and "c" (1 number). Return key, bits: the key as 4 whole numbers and the ${CIPHERTEXT_COUNT} bits as numbers 0 or 1, in the order of the ciphertexts.`;

/** The shared quick reference says that recover() returns bytes. Here it returns two lists. */
export const QUICK_REFERENCE = `In this lab, <code>recover(oracle)</code> returns two lists: <code>return key, bits</code>. <code>key</code> holds 4 whole numbers, for example <code>[3, -5, 0, 12]</code>, and <code>bits</code> holds ${CIPHERTEXT_COUNT} numbers, each 0 or 1, in the order of the ciphertexts. Use <code>%</code> for “modulo” and <code>abs(x)</code> for the absolute value.`;

/** Replace the shared lines about bytes with the return type of this exercise. */
export function correctQuickReference(panel: ParentNode): void {
  for (const item of panel.querySelectorAll('#student-python-reference li')) {
    const text = item.textContent ?? '';
    if (text.includes('recover returns bytes')) item.innerHTML = QUICK_REFERENCE;
    else if (text.includes('byte format on the card')) item.remove();
  }
}

const SUCCESS = `Success is the share of fresh games you won. A game counts as won only when your key fits the identity, |e1| + |e2| + |e3| + |e4| is at most ${MAX_ABS_SUM}, and all ${CIPHERTEXT_COUNT} bits are right. A random guess for all ${CIPHERTEXT_COUNT} bits is right in about 1 game in 65,536, and a win also needs a key that fits. The result is about this lab’s tiny teaching profile, not about lattice identity-based encryption at real sizes.`;

const READING = [
  {
    href: 'https://doi.org/10.1145/1374376.1374407',
    label: 'Gentry, Peikert and Vaikuntanathan (STOC 2008): the GPV trapdoors and the identity-based encryption built on them',
  },
];

export const publicSearch: StudentExercise<KeyAnswer> = {
  id: 'lattice-ibe-public-search',
  label: 'Find a working key from public values and read 16 bits',
  description:
    'The authority uses its secret trapdoor to find a short key for each identity. At this lab’s tiny sizes, anyone can find a short key without the trapdoor.',
  inputHint:
    `Return two lists: return key, bits. The key is 4 whole numbers e1, e2, e3, e4. The bits are ${CIPHERTEXT_COUNT} numbers, each 0 or 1, in the order of the ciphertexts.`,
  apiHint: API_HINT,
  metric: { kind: 'recovery', explanation: SUCCESS },
  card: {
    construction:
      `The authority publishes a matrix A with 2 rows and 4 columns, and q = ${Q}. An identity’s text is hashed to a target u of 2 numbers (the syndrome u above). A private key for the identity is a list e of 4 whole numbers with A·e = u modulo q, and these numbers must be small. The sender picks a random s of 2 numbers and small errors x (4 numbers) and x′ (1 number), each -1, 0 or 1, and sends a bit b as p = Aᵀs + x and c = uᵀs + x′ + b·${HALF_Q}, all modulo q.`,
    game:
      `You receive a new identity, its target u, A, q and ${CIPHERTEXT_COUNT} ciphertexts sent to that identity. Return a key e that fits (A·e = u modulo q) and is short (|e1| + |e2| + |e3| + |e4| at most ${MAX_ABS_SUM}), and the ${CIPHERTEXT_COUNT} bits.`,
    budget: `Reading the public values is free, and you may do it up to ${INFO_LIMIT} times. There are no other oracle calls. You get one answer per game.`,
    predict:
      `Before you run anything, decide how often a random guess for all ${CIPHERTEXT_COUNT} bits would be right, and how often your program will win once its search works.`,
    notes: [
      `Why the key must be short: with a key that fits, c − e·p modulo q is b·${HALF_Q} plus a small error, the noise. Here e·p means e1·p1 + e2·p2 + e3·p3 + e4·p4. The size of the noise is at most 1 + |e1| + |e2| + |e3| + |e4|. For a short key that is at most ${MAX_ABS_SUM + 1}, and noise of this size can never change the bit.`,
      'The Public toy search card above looks for a key with every number from -64 to 64. There are 129⁴, about 277 million, such lists of 4 numbers. Trying them one at a time is usually too slow for the 4-second limit, and one timeout stops the whole run. Your program needs a faster search.',
    ],
    links: READING,
  },
  starter: UNUSED_JAVASCRIPT,
  python: { starter: publicSearchStarter, apiHint: API_HINT },
  worked: {
    source: UNUSED_JAVASCRIPT,
    pythonSource: publicSearchSolution,
    title: 'Meet in the middle, then decode every bit',
    prediction: 'Every fresh game is won: 100% success.',
    explanation:
      `A·e has two halves: the first two columns of A times (e1, e2), plus the last two columns times (e3, e4). The program stores the 16,641 values that the first half can make with numbers from -64 to 64. Then it tries the 16,641 pairs (e3, e4) and looks up whether a stored value gives the rest of u. That is 33,282 steps instead of 277 million. Every target u has at least 12 keys with all four numbers from -64 to 64, so the search always finds one, and |e1| + |e2| + |e3| + |e4| is then at most 256. Because A·e = u modulo q, the value c − e·p modulo q is b·${HALF_Q} plus a small noise. So the bit is 0 when the value is closer to 0, and 1 when it is closer to ${HALF_Q}. The key does not have to be the authority’s own: any short key that fits decrypts. This toy is so small that an even shorter search works: for each pair (e3, e4) with numbers from -3 to 3, solve A·e = u for e1 and e2, and stop at the first short key. At least one of these 49 pairs always gives a short key. The pair (0, 0) alone does so for about 1 identity in 8. At the sizes that the paper asks for, a key has far more numbers, and searches like these cannot finish. There, finding a short key without the trapdoor is believed to be hard. This lab has no secure profile to compare with. The parameter table above lists the conditions that this toy does not meet.`,
  },
  createGame: () => createPublicSearchChallenge(),
};

export function mountLatticeIbeChallenge(panel: HTMLElement): StudentWorkspace {
  panel.classList.add('student-workspace');
  return mountStudentWorkspace(panel, {
    exercises: [publicSearch],
    kind: 'Recover',
    level: 'Advanced',
    heading: 'Challenge',
    kicker: 'STUDENT-WRITTEN PYTHON',
    goal: 'Find a working private key for a new identity from public values alone, then read 16 bits that were encrypted to it.',
    intro:
      'Above, the authority used its secret trapdoor to give an identity its private key, and a public search found another key that works. Now you write that search yourself in Python and measure how often it works. Your program receives only public values: the matrix, the identity’s target and the ciphertexts. It must find a short key that fits the target and use it to read every bit.',
    rules:
      `Every game makes a new identity, ${CIPHERTEXT_COUNT} new random bits and new encryption randomness. You win a game when your key fits the identity (A·e = u modulo q), |e1| + |e2| + |e3| + |e4| is at most ${MAX_ABS_SUM}, and all ${CIPHERTEXT_COUNT} bits you return are the bits that were encrypted. Any short key that fits is accepted, not only the authority’s own key. An exception, a wrong return type or a timeout stops the run as an error. It is never counted as a win.`,
    runtimeHint:
      'Every game starts your program again from the beginning, with a new identity and new ciphertexts. Your Python runs inside this page, in a separate worker. A program that needs more than 4 seconds is stopped, and the next run starts clean.',
    traceHint:
      'This shows what your program received from oracle.info() and what the game decided. The authority’s trapdoor and the encrypted bits are never shown to your program.',
    languages: ['python'],
    classroom: {
      title: 'A classroom experiment',
      steps: [
        `Before you run anything, write down how often a random guess for all ${CIPHERTEXT_COUNT} bits would be right, and what else a win needs.`,
        'Run the starter. Read the target u and the first ciphertext that it prints, and explain why the zero key does not fit.',
        'Write the decoder, which reads each bit with a key that fits. Then make a key with linear algebra alone: set e3 and e4 to 0, solve A·e = u for e1 and e2, and take each from -2046 to 2046. Run 20 games and count the wins. Explain why this key fits every time but is short only sometimes.',
        'Write a search that finds a short key in every game, and compare your measured success with your prediction.',
        'Explain why any short key that fits decrypts, and why a search like yours cannot finish at the sizes that the paper asks for.',
      ],
      handIn: 'Hand in your program, the exported results and your answers to steps 3 and 5.',
    },
    defaultTrials: 10,
    maxTrials: 20,
    pythonKit: { href: 'lattice-ibe-python-kit.zip', label: 'Download the Python kit' },
    exportFilename: 'lattice-ibe-challenge.json',
    onMount: correctQuickReference,
  });
}
