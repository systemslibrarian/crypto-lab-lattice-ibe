# Lattice IBE Python kit

This kit plays the same game as the
[Challenge on the page](https://systemslibrarian.github.io/crypto-lab-lattice-ibe/#challenge),
on your own computer. You need Python 3.10 or newer. There is nothing to install.

## Start here

1. Open `starters/public_search.py` and read it. It prints the public values of one game.
2. Run it. It returns the zero key, so it wins no games yet.

   ```sh
   python3 run_game.py starters/public_search.py
   ```

3. Change the program until it wins every game.

On Windows, type `py` instead of `python3`.

## The exercise

Every game makes a new identity, hashes it to a target `u` (2 numbers), and encrypts 16 random
bits to that identity. For each bit `b`, the sender picks a random `s` (2 numbers) and small
errors `x` (4 numbers) and `x'` (1 number), each -1, 0 or 1. The ciphertext is
`p = A^T s + x` and `c = u^T s + x' + b * 2046`, all modulo q. For `s = (s1, s2)`, the number at
position `j` of `A^T s` is `A[0][j]*s1 + A[1][j]*s2`, and `u^T s` is `u[0]*s1 + u[1]*s2`.

`oracle.info()` returns a dictionary with:

| Key | What it is |
| --- | --- |
| `identity` | the new identity, for example `student-3f9a1c2b@example.edu` |
| `u` | the identity's target: 2 numbers from 0 to q - 1 |
| `A` | the public matrix: 2 rows of 4 numbers |
| `q` | the modulus, 4093 |
| `max_abs_sum` | 1021, the largest allowed `abs(e1) + abs(e2) + abs(e3) + abs(e4)` |
| `ciphertexts` | 16 dictionaries, each with `p` (4 numbers) and `c` (1 number) |

Your program returns `key, bits`: the key as 4 whole numbers e1, e2, e3, e4, and the 16 bits as
numbers 0 or 1, in the order of the ciphertexts. You win a game when

1. the key fits the identity: `A * key` modulo q equals `u`;
2. the key is short: `abs(e1) + abs(e2) + abs(e3) + abs(e4)` is at most 1021;
3. all 16 bits are the bits that were encrypted.

Any short key that fits is accepted, not only the authority's own key. With such a key,
`c - (e1*p1 + e2*p2 + e3*p3 + e4*p4)` modulo q is the bit times 2046 plus a small error, the
noise. The size of the noise is at most 1 + 1021 = 1022, so it can never change the bit. The bit
is 0 when the value is closer to 0, and 1 when it is closer to 2046. Modulo q, 4092 is only 1 step
away from 0. A random guess for all 16 bits is right in about 1 game in 65,536, and a win also
needs a key that fits.

You may call `oracle.info()` up to 8 times per game. Each number of the key must be from -4093
to 4093. A wrong return type, an argument to `info()` or a ninth call ends the game as an error.

`run_game.py` prints what happened in each game, then your success rate with a 95% interval.
Add `--trials 20` to play more games.

As on the page, your program runs in its own Python process and gets only the methods of the oracle.
The secret values stay in the other process. Your program may use 4 seconds for each game. An error, a
broken rule or more time than that ends the whole run, and the stopped game is not a win and not a loss.

## What to expect

- The worked solution wins every game. Every target `u` has at least 12 keys with all four
  numbers from -64 to 64, and the search in `solutions/public_search.py` always finds one.
- Linear algebra alone (set e3 and e4 to 0, solve for e1 and e2, and take each from -2046 to 2046)
  always gives a key that fits, but it is short in only about 1 game in 8 (12.46%).
- This toy is so small that a few more tries are enough. Solve for e1 and e2 again for each pair
  (e3, e4) with numbers from -3 to 3: at least one of these 49 pairs always gives a short key.
- The starter wins no games.

## What is in the kit

- `starters/`: the program for you to finish.
- `solutions/`: one worked answer. Try it yourself first.
- `oracle.py`: the identity hash, the encryption and the rules of the game. It never uses the
  authority's trapdoor.
- `run_game.py`: plays the games and counts the wins.
- `labkit/separate_process.py`: runs your program in its own process.
- `labkit/`: small helper functions. You do not need to read it.
- `tests/` and `fixtures/`: checks for the kit itself. Run them with
  `python3 -m unittest discover -s tests`.

These sizes are deliberately tiny. At the sizes that the GPV paper asks for, searches like these
cannot finish, and finding a short key without the trapdoor is believed to be hard.
