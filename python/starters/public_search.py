def times_a(A, e, q) -> list[int]:
    """A * e modulo q: one number for each row of A."""
    return [sum(a * x for a, x in zip(row, e)) % q for row in A]


def recover(oracle) -> tuple[list[int], list[int]]:
    info = oracle.info()
    A, q, u = info["A"], info["q"], info["u"]
    ciphertexts = info["ciphertexts"]
    print("identity:", info["identity"])
    print("A =", A, " q =", q)
    print("u =", u, " max_abs_sum =", info["max_abs_sum"])
    print("first ciphertext:", ciphertexts[0])

    key = [0, 0, 0, 0]
    print("A * key modulo q:", times_a(A, key, q))

    # TODO: find a key e = [e1, e2, e3, e4] from these public values, such that
    #   1. times_a(A, e, q) == u, and
    #   2. |e1| + |e2| + |e3| + |e4| is at most info["max_abs_sum"].
    # Then use the key to read the bit (0 or 1) of every ciphertext, in order.
    # For now this returns the zero key and 16 zeros, so it wins no games.
    bits = [0] * len(ciphertexts)
    return key, bits
