# Lattice IBE

## What It Is

Lattice IBE is a bounded, executable lesson for the random-oracle identity-based encryption construction of Gentry, Peikert, and Vaikuntanathan (GPV). It maps exact identity bytes to a public lattice syndrome, uses a short basis of the complete q-ary kernel to sample a private preimage, and runs the paper's dual-LWE bit-encryption equations.

Identity-based encryption lets a sender address ciphertext to an identity such as an email address without first retrieving that recipient's certificate. It also creates central key escrow: the authority holding the master trapdoor can derive every recipient key. This lab makes both the mechanism and that trust boundary visible.

A Python Challenge at the end of the page lets students write the public attack themselves: find a short key for a fresh identity from public values alone, then read 16 bits encrypted to it, and measure how often their program wins.

Every displayed value comes from the current browser run. The fixed `n = 2`, `m = 4` profile is intentionally insecure: it fails the source theorem's dimension and distribution requirements, and the page demonstrates a successful public preimage search. This is a mechanism lesson, not production cryptography, an approved post-quantum profile, or a security proof.

## Exhibits

1. **Identity to syndrome** — hash exact printable-ASCII identity bytes with a named SHA-256 domain and unbiased rejection sampling to obtain `u in Z_q^n`.
2. **Central key extraction** — solve for a coset representative, run four visible GPV `SampleD` rounds, return `e = t + v`, and independently verify `A e = u mod q`.
3. **Dual-LWE encryption** — execute `p = A^T s + x` and `c = u^T s + x' + b floor(q / 2)`, then compare the decryption residual by two routes.
4. **Failure controls** — try a changed identity, a mutated key, a valid key for the wrong identity, and an oversized error without collapsing their different outcomes into one generic failure.
5. **Public toy break** — give a meet-in-the-middle search only `(A, q, u)` and a coordinate bound, recover a working private preimage, and decrypt independently with it.
6. **Parameter and interface boundary** — compare the current profile with the paper's prerequisites and place its extraction interface beside the existing BasicIdent and FAME lessons.
7. **Challenge** — write the public key search and the bit decoder in Python, run it in the page against fresh games, and measure the success rate.

The public matrix is `A in Z_q^(n x m)` with prime `q = 4093`, `n = 2`, and `m = 4`. A fixed short row basis `T` is checked at runtime and in tests: an invertible two-column minor proves `rank_q(A) = n`, `A T^T = 0 mod q`, and `|det T| = q^n`. Together those facts prove that `T` spans the complete kernel `Lambda_q^perp(A)` rather than merely a sublattice.

Extraction follows GPV `SampleISIS`:

1. Solve `A t = u mod q` for an arbitrary coset representative `t`.
2. Run randomized nearest plane `SampleD(T, r, -t)` with the GPV one-dimensional weight `exp(-pi (z-c)^2 / s^2)`.
3. Return `e = t + v` and verify `A e = u mod q`.

The public relation checks the modular equation. Adding `q` to a coordinate preserves that equation while changing the vector’s length. The sampler uses floating-point weights and truncates each integer draw to eight widths around its center. The fixed width ratio gives no asymptotic distribution guarantee. [Worked classroom example](https://crypto-lab.systemslibrarian.dev/learn/student-corrections/#lattice-ibe)

The extractor caches the first sampled key for each exact identity, matching the stateful extractor described in GPV section 7.2. A newly initialized authority can return another valid preimage for the same syndrome.

## Challenge: find a working key and read 16 bits

The Challenge panel after the exhibits runs student-written Python in the page (Pyodide in a separate worker). Every game makes a new identity `student-XXXXXXXX@example.edu` from 32 random bits, maps it to `u` with the lab's own `identityToSyndrome`, and encrypts 16 random bits to it with the lab's own `encryptBit`, using fresh randomness from `crypto.getRandomValues`.

- **What the program receives:** `oracle.info()` returns the identity, `u`, `A`, `q = 4093`, `max_abs_sum = 1021` and the 16 ciphertexts `{p, c}`. It is free and may be called up to 8 times. The bits, the encryption secrets and errors, and the master trapdoor are never sent.
- **What it must return:** `def recover(oracle) -> tuple[list[int], list[int]]` returns `key, bits`: 4 whole numbers from -4093 to 4093, and 16 numbers that are each 0 or 1, in the order of the ciphertexts.
- **How a game is won:** the key fits (`A e = u mod q`, checked with the lab's `keyValidForSyndrome`), the key is short (`|e1| + |e2| + |e3| + |e4| <= 1021`), and all 16 bits equal the encrypted bits. Each condition is checked and explained on its own. With a short key that fits, the decryption noise is at most 1022, and the lab's `decryptBit` reads every bit correctly for noise from -1022 to 1022. So any short key that fits decrypts, not only the authority's own key, and the game accepts it. The key is part of the answer because at this size the bits alone could also be read without any key, by solving `p = A^T s + x` for the sender's `s`.
- **Predicted results:** the worked solution (the meet-in-the-middle search of the Public toy search card, then the decoder) wins every game: an exhaustive count over all 4093² targets shows that every `u` has 12 to 22 keys with all four numbers from -64 to 64. The starter returns the zero key and wins no game. The browser control is the solution with its search removed; its zero key fits only `u = (0, 0)`, probability 1/4093² per game. Linear algebra alone (`e3 = e4 = 0`) always fits, but its key is short in exactly 2,086,925 of the 4093² targets, 12.46% of games. A few more tries are enough: solving again for each pair `(e3, e4)` with numbers from -3 to 3 (49 pairs) gives a short key for every one of the 4093² targets, also counted exhaustively, so this shorter public search wins every game too, and the worked explanation says so. Trying the 129⁴ keys of the box one at a time and stopping at the first match usually needs more than the 4-second limit, and a timeout stops the run. A random guess for all 16 bits is right with probability 1/65,536, and a win also needs a key that fits.
- **No fixed version:** this lab has no secure profile. The panel explains that such searches cannot finish at the sizes the paper asks for, and the parameter table lists the conditions the toy does not meet.
- **Python kit:** the build serves `lattice-ibe-python-kit.zip` with the starter, the worked solution, an independent standard-library version of the game (`python/oracle.py`), `run_game.py` and the kit's tests. `python/fixtures/public-search.json` holds expected values made with Python's `hashlib` and plain integer arithmetic (first SHA-256 blocks checked with the OpenSSL command line); the TypeScript tests and the kit tests both reproduce them.

## When to Use It

Use this lab to study how a GPV-style authority maps an identity to a lattice target, how trapdoor preimage sampling supplies the corresponding private key, and how dual-LWE encryption consumes that relation. It is also useful for comparing lattice extraction with pairing-based IBE and attribute-based encryption.

Do **not** use this code, its parameters, its deterministic randomness, or its one-bit ciphertext format to protect data. Do not treat the successful round trip as evidence that the toy profile is post-quantum secure.

## Live Demo

Open <https://systemslibrarian.github.io/crypto-lab-lattice-ibe/>. Choose two exact identities, a message bit, and a reproducible teaching seed; then run the complete profile and inspect the hash, sampled key, ciphertext equations, public attack, negative controls, and parameter ledger.

## What Can Go Wrong

- The public bounded search finds a working private preimage because the dimensions are deliberately tiny.
- A changed identity produces a different target, so the first identity's key fails the public relation.
- A one-coordinate key mutation is rejected by `A e = u mod q` before decryption.
- A valid key for the wrong identity still makes the unauthenticated bit decoder output a bit; that output is not an authentication signal.
- An oversized scalar error flips the decoded bit, demonstrating that correctness depends on the noise bound.
- Changing any input retires the old result immediately. Invalid or equal identities produce a named error and no stale verdict.

The profile has a valid prime modulus and a complete q-ary-kernel basis, but it does not meet the cited asymptotic floors `m >= 5 n lg q` for the trapdoor-generation context or `m >= 2 n lg q` for the dual system. It also uses a fixed matrix rather than `TrapGen`, a deterministic xorshift generator rather than cryptographic randomness, and centered-binomial teaching errors instead of GPV's discretized normal distribution.

## Real-World Usage

IBE systems replace certificate lookup with authority-mediated key extraction. That can simplify addressing, but it makes the private-key generator a high-value escrow authority whose compromise affects every identity it serves. Enrollment, revocation, auditing, distributed trust, and key lifecycle controls are therefore deployment questions, not details that the algebra resolves automatically.

“Post-quantum” describes the source construction under its LWE/SIS assumptions and parameter hypotheses. NIST's current post-quantum portfolio contains KEMs and signatures; this GPV IBE profile is not an approved deployment scheme, and ML-KEM is not a drop-in replacement for identity- or policy-derived private-key extraction. The official FIPS 203 page carries a November 17, 2025 notice that potential updates have been identified; this lesson uses FIPS 203 only to establish that ML-KEM is a KEM, not any potentially affected algorithm detail.

## How to Run Locally

Use Node.js 22, 24, or 26 and npm 10.9 or newer.

```sh
npm ci
npm run dev
```

The app is entirely client-side and retains no learner data.

## Build & Verify

```sh
npm ci
npm run test:coverage
npm run build
npm run test:claims
npm run test:a11y
npm run test:mutations
npm run test:python
npm run test:challenge-mutations
```

The verified baseline contains 50 unit tests (13 of them for the Challenge), 27 learner-claim browser checks (15 of them in `e2e/challenge.spec.ts`, which the `claims` project runs), five accessibility/reflow/keyboard checks, 12 Python kit tests, 14 named source mutations, and 45 deliberate mistakes in the Challenge's judging code (`scripts/challenge-mutations.mjs`), each caught by its named test. The coverage gate requires at least 95% statements, 90% branches, 95% functions, and 95% lines. Browser claim tests recompute the rendered hash, matrix relation, ciphertext equations, and control outcomes independently. The mutation gate first requires an unmodified baseline, then proves that each named corruption is caught and restores the source bytes exactly.

## Performance

The public attack is intentionally bounded and practical only because the profile has four key coordinates and a declared small search bound. No runtime or storage measurement here estimates a secure GPV deployment. The page supplies no concrete lattice estimator, production parameter set, side-channel analysis, or throughput claim.

## Primary Sources and Versions

- Craig Gentry, Chris Peikert, and Vinod Vaikuntanathan, “How to Use a Short Basis: Trapdoors for Hard Lattices and New Cryptographic Constructions,” author-hosted full version of the STOC 2008 paper, especially sections 2.5, 4.1–4.2, 5.3.1–5.3.2, and 7.1–7.2: <https://people.csail.mit.edu/cpeikert/pubs/trap_lattice.pdf>
- Shweta Agrawal, Dan Boneh, and Xavier Boyen, “Efficient Lattice (H)IBE in the Standard Model,” EUROCRYPT 2010 full version, sections 4–7: <https://crypto.stanford.edu/~dabo/pubs/papers/latticebb.pdf>. This source delimits the unimplemented standard-model HIBE route; the lab does not claim its FRD encoding or `SampleLeft`/`SampleRight` algorithms.
- Xavier Boyen, “Post-quantum Identity-Based Encryption and Attribute-Based Encryption,” *Encyclopedia of Cryptography, Security and Privacy*, DOI `10.1007/978-3-030-71522-9_1464`, source PDF original pages 4580–4584: <https://doi.org/10.1007/978-3-030-71522-9_1464>
- NIST, Post-Quantum Cryptography selected algorithms: <https://csrc.nist.gov/projects/post-quantum-cryptography/post-quantum-cryptography-standardization/selected-algorithms>
- NIST FIPS 203, Module-Lattice-Based Key-Encapsulation Mechanism Standard: <https://csrc.nist.gov/pubs/fips/203/final>

The source-reading and design record is retained in [`brief.md`](brief.md).

## Retained Limitations

This lab does not implement secure `TrapGen`, production dimensions, a concrete security estimate, QROM analysis, CCA security, authentication, multi-bit KEM/DEM composition, ABE policies, enrollment, revocation, constant-time arithmetic, secure memory handling, or a deployment profile. Its seeded randomness is deterministic and exists only so tests and learners can reproduce one run. The omniscient teaching view exposes the master basis; the public-search control is separately implemented and receives no trapdoor input.

The project is educational software released under the MIT License, not cryptographic advice or a production library.

## Further reading

<!-- BEGIN GENERATED FURTHER READING -->

The research papers and specifications behind this lab: where each construction comes from, the attacks and analyses that test it, and the standards it follows. Each note says what that source adds to this lab.

- **GPV construction.** Craig Gentry, Chris Peikert, Vinod Vaikuntanathan. Trapdoors for hard lattices and new cryptographic constructions. STOC 2008, pp. 197–206, 2008. [doi:10.1145/1374376.1374407](https://doi.org/10.1145/1374376.1374407). The original paper defining the GPV trapdoor-based identity-encryption construction.
- **Parallelepiped attack on GGH and NTRU signatures.** Phong Q. Nguyen, Oded Regev. Learning a Parallelepiped: Cryptanalysis of GGH and NTRU Signatures. EUROCRYPT 2006, pp. 271–288, 2006. [doi:10.1007/11761679_17](https://doi.org/10.1007/11761679_17). Cryptanalysis of the GGH and NTRU signature schemes by learning a parallelepiped from their signatures. GPV designed SampleD, the sampler that Central extraction runs, so that its output is oblivious to the geometry of the trapdoor basis; the Parameter boundary table shows that this toy does not establish the width condition that guarantee needs.
- **Learning with Errors survey.** Oded Regev. The Learning with Errors Problem (Invited Survey). IEEE Conference on Computational Complexity (CCC 2010), pp. 191–204, 2010. [doi:10.1109/ccc.2010.26](https://doi.org/10.1109/ccc.2010.26). Describes the Learning with Errors problem, its hardness and its cryptographic applications: the assumption behind the ciphertext p = A^T s + x, c = u^T s + x' + b floor(q / 2) of Dual-LWE encryption.
- **Generalized birthday search.** David Wagner. A Generalized Birthday Problem. CRYPTO 2002, pp. 288–304, 2002. [doi:10.1007/3-540-45708-9_19](https://doi.org/10.1007/3-540-45708-9_19). Generalizes the birthday problem behind collision searches; the Public toy search card and the worked Challenge solution solve its basic two-list case, matching the values of the two halves of A e modulo q.
- **Concrete hardness of LWE.** Martin R. Albrecht, Rachel Player, Sam Scott. On the concrete hardness of Learning with Errors. Journal of Mathematical Cryptology 9(3), pp. 169–203, 2015. [doi:10.1515/jmc-2015-0016](https://doi.org/10.1515/jmc-2015-0016). Collects the algorithms known for solving LWE, reviews lattice reduction and estimates their cost for concrete instances, including the keyless route that the Challenge mentions, solving p = A^T s + x for the sender's s, at sizes far beyond this toy profile.
- **SHA-2 component.** National Institute of Standards and Technology (US). Secure Hash Standard (SHS). FIPS 180-4, NIST, 2015. [doi:10.6028/NIST.FIPS.180-4](https://doi.org/10.6028/NIST.FIPS.180-4). The defining SHA-256 and SHA-512 function specification for the hash component.
- **Standard-model lattice (H)IBE extension.** Shweta Agrawal, Dan Boneh, Xavier Boyen. Efficient Lattice (H)IBE in the Standard Model. EUROCRYPT 2010, LNCS 6110, pp. 553–572, 2010. [doi:10.1007/978-3-642-13190-5_28](https://doi.org/10.1007/978-3-642-13190-5_28). The standard-model lattice (H)IBE construction is the extension reading already named by the lab. Its hierarchy and trapdoor-delegation route differ from the implemented GPV random-oracle teaching profile.
- **Original identity-based cryptography proposal.** Adi Shamir. Identity-Based Cryptosystems and Signature Schemes. CRYPTO ’84, LNCS 196, pp. 47–53, 1985. [doi:10.1007/3-540-39568-7_5](https://doi.org/10.1007/3-540-39568-7_5). Shamir’s original identity-based cryptography proposal gives the trusted key-generation-center context. It predates the GPV lattice construction and does not specify this lab’s key-extraction algorithms.

<!-- END GENERATED FURTHER READING -->

## Related demos

<!-- BEGIN GENERATED RELATED DEMOS -->

- [IBE Gate](https://systemslibrarian.github.io/crypto-lab-ibe-gate/)
- [Attribute Gate](https://systemslibrarian.github.io/crypto-lab-attribute-gate/)
- [GGH Trapdoor](https://systemslibrarian.github.io/crypto-lab-ggh-trapdoor/)
- [Lattice Gentle](https://systemslibrarian.github.io/crypto-lab-lattice-gentle/)

<!-- END GENERATED RELATED DEMOS -->

IBE Gate (BasicIdent) and Attribute Gate (FAME) are pairing lessons and are not post-quantum. All three authority-mediated interfaces place key-issuance power in a central authority.

The page and these two lists share `src/reading.json` and `src/related.json`. Run `npm run reading:write` in the application directory after editing either; the build runs `npm run reading:check`. [The verification record](docs/doi-verification.json) records bibliographic metadata and editions. Existing cryptographic code and dated research claims are unchanged.

---

*One of the browser demos in the [Crypto Lab](https://crypto-lab.systemslibrarian.dev/) suite.*

*"So whether you eat or drink or whatever you do, do it all for the glory of God." — 1 Corinthians 10:31*
