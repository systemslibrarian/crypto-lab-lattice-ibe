"""The Lattice IBE game: a toy identity-based encryption scheme with deliberately tiny sizes.

Every game makes a new identity, hashes it to a public target u, and encrypts 16 random bits
to that identity. Your program receives only public values. It must find a short private key
e with A*e = u (mod q) and use it to read the 16 bits.

This file is a separate Python version of the game on the page. It uses only the Python
standard library, and it never uses the authority's master trapdoor.
"""

import hashlib
import secrets
from collections import namedtuple

EXERCISES = ("public-search",)
INFO_LIMIT = 8
CIPHERTEXT_COUNT = 16

Q = 4093
HALF_Q = Q // 2
A = ((17, 43, 5, 71), (29, 11, 64, 3))
# With a short key, the noise left after decryption is at most 1 + |e1| + |e2| + |e3| + |e4|.
# The decoder reads every bit correctly while that noise is from -1022 to 1022.
MAX_ABS_SUM = 1021
KEY_LIMIT = Q
DOMAIN = b"CRYPTO-LAB-LATTICE-IBE-GPV-ID-v1"

Ciphertext = namedtuple("Ciphertext", "p c")
Round = namedtuple("Round", "identity u bits ciphertexts")
Result = namedtuple("Result", "won title detail")


def identity_to_u(identity):
    """SHA-256 over the domain, a zero byte, a 4-byte counter and the identity; 16-bit words; reject words >= 16*q."""
    limit = (0x10000 // Q) * Q
    u, counter = [], 0
    while len(u) < 2:
        digest = hashlib.sha256(DOMAIN + b"\x00" + counter.to_bytes(4, "big") + identity.encode("utf-8")).digest()
        for offset in range(0, len(digest), 2):
            word = int.from_bytes(digest[offset:offset + 2], "big")
            if len(u) < 2 and word < limit:
                u.append(word % Q)
        counter += 1
    return u


def times_a(key):
    """A * key modulo q, one number for each row of A."""
    return [sum(a * e for a, e in zip(row, key)) % Q for row in A]


def encrypt(u, bit, s, x, x_scalar):
    """Dual-LWE bit encryption: p = A^T s + x and c = u.s + x' + bit * floor(q/2), all modulo q."""
    p = [(A[0][column] * s[0] + A[1][column] * s[1] + x[column]) % Q for column in range(4)]
    c = (u[0] * s[0] + u[1] * s[1] + x_scalar + bit * HALF_Q) % Q
    return Ciphertext(p, c)


def small_error():
    """-1, 0 or 1 with probabilities 1/4, 1/2 and 1/4: the difference of two random bits."""
    return secrets.randbelow(2) - secrets.randbelow(2)


def decode(key, ciphertext):
    """c - key.p modulo q, read as 0 when it is at least as close to 0 as to floor(q/2)."""
    value = (ciphertext.c - sum(e * x for e, x in zip(key, ciphertext.p))) % Q
    to_zero = min(value, Q - value)
    to_half = min((value - HALF_Q) % Q, (HALF_Q - value) % Q)
    return 0 if to_zero <= to_half else 1


def new_round():
    """A new identity, 16 new bits and 16 new ciphertexts."""
    identity = f"student-{secrets.randbits(32):08x}@example.edu"
    u = identity_to_u(identity)
    bits = [secrets.randbelow(2) for _ in range(CIPHERTEXT_COUNT)]
    ciphertexts = [
        encrypt(u, bit, [secrets.randbelow(Q), secrets.randbelow(Q)], [small_error() for _ in range(4)], small_error())
        for bit in bits
    ]
    return Round(identity, u, bits, ciphertexts)


def _what(value):
    if isinstance(value, bytes):
        return "bytes"
    if isinstance(value, (list, tuple)):
        return f"a list of {len(value)} item{'' if len(value) == 1 else 's'}"
    if value is None:
        return "None"
    if isinstance(value, bool):
        return "True or False"
    if isinstance(value, (int, float)):
        return "a number"
    if isinstance(value, str):
        return "text"
    return "a dictionary"


def _whole(value):
    """The page receives JSON numbers, so 3.0 counts as 3 there. True and False are not numbers."""
    if isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value
    if isinstance(value, float) and value.is_integer() and abs(value) <= 2**53 - 1:
        return int(value)
    return None


def read_answer(answer):
    """Check the shape of `return key, bits`. A wrong shape is an error, never a loss."""
    if not isinstance(answer, (list, tuple)) or len(answer) != 2:
        raise TypeError(
            "recover(oracle) must return two lists: return key, bits. The key holds 4 whole numbers, "
            f"and bits holds 16 numbers, each 0 or 1. Your program returned {_what(answer)}."
        )
    key, bits = answer
    if not isinstance(key, (list, tuple)) or len(key) != 4:
        raise TypeError(f"The key must be a list of 4 whole numbers, for example [3, -5, 0, 12]. Your key is {_what(key)}.")
    numbers = [_whole(value) for value in key]
    for index, number in enumerate(numbers):
        if number is None or abs(number) > KEY_LIMIT:
            raise ValueError(f"key[{index}] must be a whole number from -{KEY_LIMIT} to {KEY_LIMIT}. Adding or subtracting q does not change A*e modulo q, so you can bring a number closer to 0.")
    if not isinstance(bits, (list, tuple)) or len(bits) != CIPHERTEXT_COUNT:
        raise TypeError(f"bits must be a list of {CIPHERTEXT_COUNT} numbers, one for each ciphertext, each 0 or 1. Your bits are {_what(bits)}.")
    for index, value in enumerate(bits):
        if _whole(value) not in (0, 1):
            extra = ", not True or False" if isinstance(value, bool) else ""
            raise ValueError(f"bits[{index}] must be the number 0 or 1{extra}.")
    return numbers, [_whole(value) for value in bits]


def judge(key, bits, round_):
    """Name the first rule that the answer breaks, in the same order as the page."""
    relation = times_a(key)
    total = sum(abs(e) for e in key)
    wrong = [index for index, bit in enumerate(round_.bits) if bits[index] != bit]
    if relation != list(round_.u):
        return Result(False, "The key does not fit this identity",
                      f"A*e modulo {Q} is {relation}, but the target u of {round_.identity} is {list(round_.u)}; they must be the same two numbers.")
    if total > MAX_ABS_SUM:
        return Result(False, "The key fits, but it is too long",
                      f"|e1| + |e2| + |e3| + |e4| is {total}; for a short key it is at most {MAX_ABS_SUM}, so that the noise can never change a bit")
    if wrong:
        decoded = sum(decode(key, ciphertext) == bit for ciphertext, bit in zip(round_.ciphertexts, round_.bits))
        return Result(False, "The key works, but some bits are wrong",
                      f"{len(wrong)} of the {CIPHERTEXT_COUNT} bits you returned {'is' if len(wrong) == 1 else 'are'} wrong, the first at position {wrong[0]}, counting from 0; with your key, the lab's decoder reads {decoded} of {CIPHERTEXT_COUNT} correctly")
    return Result(True, f"All {CIPHERTEXT_COUNT} bits decrypted",
                  f"|e1| + |e2| + |e3| + |e4| is {total}; any short key that fits decrypts, not only the authority's own")


class Game:
    """One fresh game. Your program receives this object as `oracle`."""

    def __init__(self, exercise="public-search", round_=None):
        if exercise not in EXERCISES:
            raise ValueError(f"choose one of: {', '.join(EXERCISES)}")
        self._round = round_ or new_round()
        self._calls = 0

    def info(self, *arguments):
        """The public values: identity, u, A, q, max_abs_sum and the 16 ciphertexts."""
        self._calls += 1
        if self._calls > INFO_LIMIT:
            raise RuntimeError(f"This game allows at most {INFO_LIMIT} calls to its public helper oracles.")
        # The page receives oracle.info() and oracle.info([]) alike, as an empty list.
        empty = not arguments or (len(arguments) == 1 and isinstance(arguments[0], (list, tuple)) and not arguments[0])
        if not empty:
            raise TypeError("Call oracle.info() with nothing between the parentheses.")
        return {
            "identity": self._round.identity,
            "u": list(self._round.u),
            "A": [list(row) for row in A],
            "q": Q,
            "max_abs_sum": MAX_ABS_SUM,
            "ciphertexts": [{"p": list(ciphertext.p), "c": ciphertext.c} for ciphertext in self._round.ciphertexts],
        }

    def finish(self, answer):
        key, bits = read_answer(answer)
        return judge(key, bits, self._round)


def create_game(exercise):
    return Game(exercise)
