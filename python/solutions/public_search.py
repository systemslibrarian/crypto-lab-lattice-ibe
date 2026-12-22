def short_key(A, q, u, bound=64):
    """Find e = [e1, e2, e3, e4] with A * e = u (mod q) and every number from -bound to bound.

    Meet in the middle, like the Public toy search card on the page. The first two columns of
    A belong to e1 and e2, the last two to e3 and e4. So the two halves can be searched
    separately: 2 * 129 * 129 = 33,282 steps instead of 129 ** 4, about 277 million.
    """
    numbers = range(-bound, bound + 1)

    # 1. Remember every value that the first half can make with small numbers.
    first_half = {}
    for e1 in numbers:
        for e2 in numbers:
            made = ((A[0][0] * e1 + A[0][1] * e2) % q, (A[1][0] * e1 + A[1][1] * e2) % q)
            first_half[made] = (e1, e2)

    # 2. For each small second half, look up whether the first half can make the rest of u.
    for e3 in numbers:
        for e4 in numbers:
            rest = ((u[0] - A[0][2] * e3 - A[0][3] * e4) % q, (u[1] - A[1][2] * e3 - A[1][3] * e4) % q)
            if rest in first_half:
                e1, e2 = first_half[rest]
                return [e1, e2, e3, e4]
    return [0, 0, 0, 0]  # not reached: every u has at least 12 keys like this


def decrypt(key, p, c, q):
    """Read one bit with a key that fits.

    Because A * e = u (mod q), the value c - (e1*p1 + e2*p2 + e3*p3 + e4*p4) (mod q) is the
    bit times q // 2, plus noise of at most 1 + |e1| + |e2| + |e3| + |e4|. That noise is
    small, so the bit is 0 when the value is closer to 0, and 1 when it is closer to q // 2.
    """
    value = (c - sum(e * x for e, x in zip(key, p))) % q
    distance_to_zero = min(value, q - value)
    distance_to_half = abs(value - q // 2)
    return 0 if distance_to_zero <= distance_to_half else 1


def recover(oracle) -> tuple[list[int], list[int]]:
    info = oracle.info()
    A, q, u = info["A"], info["q"], info["u"]

    # Only public values go in: no trapdoor, no help from the authority.
    key = short_key(A, q, u)

    bits = [decrypt(key, ciphertext["p"], ciphertext["c"], q) for ciphertext in info["ciphertexts"]]
    return key, bits
