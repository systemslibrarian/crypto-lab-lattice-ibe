"""Checks for the take-home kit. Run from this folder's parent: python3 -m unittest discover -s tests"""

import json
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
sys.dont_write_bytecode = True

import oracle  # noqa: E402
import run_game  # noqa: E402

FIXTURE = json.loads((ROOT / "fixtures" / "public-search.json").read_text(encoding="utf-8"))
GAME = FIXTURE["game"]


def fixture_round():
    ciphertexts = [
        oracle.encrypt(GAME["u"], bit, s, x, x_scalar)
        for bit, s, x, x_scalar in zip(GAME["bits"], GAME["secrets"], GAME["vector_errors"], GAME["scalar_errors"])
    ]
    return oracle.Round(GAME["identity"], GAME["u"], GAME["bits"], ciphertexts)


def fixture_game():
    return oracle.Game("public-search", fixture_round())


def solution():
    return run_game.load_program(ROOT / "solutions" / "public_search.py")()


class FixtureTests(unittest.TestCase):
    def test_identity_hash_and_ciphertexts_are_reproduced(self):
        self.assertEqual((oracle.Q, oracle.HALF_Q, oracle.MAX_ABS_SUM), (FIXTURE["q"], FIXTURE["half_q"], FIXTURE["max_abs_sum"]))
        self.assertEqual((oracle.INFO_LIMIT, oracle.CIPHERTEXT_COUNT, oracle.KEY_LIMIT), (8, 16, 4093))
        self.assertEqual([list(row) for row in oracle.A], FIXTURE["A"])
        for entry in FIXTURE["identities"]:
            self.assertEqual(oracle.identity_to_u(entry["identity"]), entry["u"], entry["identity"])
        self.assertTrue(any(entry["rejected_words"] for entry in FIXTURE["identities"]))
        round_ = fixture_round()
        self.assertEqual([{"p": c.p, "c": c.c} for c in round_.ciphertexts], GAME["ciphertexts"])
        for key in GAME["box_keys"]:
            self.assertEqual(oracle.times_a(key), GAME["u"])
            self.assertEqual([oracle.decode(key, c) for c in round_.ciphertexts], GAME["bits"])
        self.assertEqual([oracle.decode(GAME["linear_algebra_key"], c) for c in round_.ciphertexts], GAME["linear_algebra_key_bits"])
        self.assertEqual([oracle.decode([0, 0, 0, 0], c) for c in round_.ciphertexts], GAME["zero_key_bits"])

    def test_every_answer_in_the_fixture_gets_its_verdict(self):
        round_ = fixture_round()
        for answer in FIXTURE["answers"]:
            result = oracle.judge(answer["key"], answer["bits"], round_)
            self.assertEqual((result.won, result.title), (answer["won"], answer["title"]), answer["name"])

    def test_the_details_explain_the_broken_rule(self):
        round_ = fixture_round()
        key, bits = GAME["box_keys"][0], GAME["bits"]
        flipped = bits[:5] + [1 - bits[5]] + bits[6:]
        for answer, words in (
            (([0, 0, 0, 0], bits), "A*e modulo 4093 is [0, 0], but the target u of student-5eed2027@example.edu is [300, 252]"),
            ((GAME["linear_algebra_key"], bits), "is 1077; for a short key it is at most 1021"),
            ((key, flipped), "1 of the 16 bits you returned is wrong, the first at position 5, counting from 0"),
            ((key, bits), "is 139; any short key that fits decrypts"),
        ):
            self.assertIn(words, oracle.judge(*answer, round_).detail)

    def test_the_solution_search_finds_one_of_the_box_keys(self):
        short_key = run_game.load_program(ROOT / "solutions" / "public_search.py")().__globals__["short_key"]
        self.assertIn(short_key(FIXTURE["A"], FIXTURE["q"], GAME["u"]), GAME["box_keys"])
        for example in FIXTURE["linear_algebra_examples"]:
            self.assertEqual(oracle.times_a(example["key"]), example["u"])
            self.assertEqual(oracle.identity_to_u(example["identity"]), example["u"])
            self.assertEqual(sum(map(abs, example["key"])) <= oracle.MAX_ABS_SUM, example["is_short"])


class GameTests(unittest.TestCase):
    def test_each_win_condition_matters_on_its_own(self):
        round_ = fixture_round()
        key, bits = GAME["box_keys"][0], GAME["bits"]

        def title(answer_key, answer_bits=bits):
            return oracle.judge(answer_key, answer_bits, round_).title

        self.assertEqual(title(key), "All 16 bits decrypted")
        self.assertEqual(title(key[:3] + [key[3] + 1]), "The key does not fit this identity")
        self.assertEqual(title(GAME["linear_algebra_key"]), "The key fits, but it is too long")
        self.assertEqual(title([key[0] + oracle.Q] + key[1:]), "The key fits, but it is too long")
        self.assertEqual(title(key, bits[:15] + [1 - bits[15]]), "The key works, but some bits are wrong")

    def test_the_short_limit_is_where_decoding_can_first_fail(self):
        for e1, decoded, verdict in ((1021, 1, "All 16 bits decrypted"), (1022, 0, "The key fits, but it is too long")):
            key = [e1, 0, 0, 0]
            u = oracle.times_a(key)
            ciphertext = oracle.encrypt(u, 1, [7, 11], [1, 0, 0, 0], -1)
            self.assertEqual(oracle.decode(key, ciphertext), decoded)
            round_ = oracle.Round("student-boundary@example.edu", u, [1] * 16, [ciphertext] * 16)
            self.assertEqual(oracle.judge(key, [1] * 16, round_).title, verdict)

    def test_info_gives_public_values_only_and_every_game_is_new(self):
        facts = fixture_game().info()
        self.assertEqual(set(facts), {"identity", "u", "A", "q", "max_abs_sum", "ciphertexts"})
        self.assertEqual(facts["ciphertexts"], GAME["ciphertexts"])
        self.assertEqual((facts["identity"], facts["u"], facts["q"]), (GAME["identity"], GAME["u"], 4093))
        first, second = oracle.create_game("public-search").info(), oracle.create_game("public-search").info()
        self.assertNotEqual(first["identity"], second["identity"])
        self.assertNotEqual(first["ciphertexts"], second["ciphertexts"])
        self.assertEqual(oracle.identity_to_u(first["identity"]), first["u"])

    def test_every_ciphertext_has_new_bits_secrets_and_errors(self):
        # In each check, a correct kit fails with probability below 2^-60.
        rounds = [oracle.new_round() for _ in range(5)]
        self.assertTrue(any(len(set(round_.bits)) == 2 for round_ in rounds))
        self.assertEqual({oracle.small_error() for _ in range(300)}, {-1, 0, 1})
        for round_ in rounds[:2]:
            # With one s for all ciphertexts, no two values of p[0] would differ by more than 2.
            first_numbers = [ciphertext.p[0] for ciphertext in round_.ciphertexts]
            self.assertGreater(max(first_numbers) - min(first_numbers), 2)

    def test_wrong_answers_arguments_and_extra_calls_stop_the_game(self):
        key, bits = GAME["box_keys"][0], GAME["bits"]
        game = fixture_game()
        self.assertTrue(game.finish((key, bits)).won)
        self.assertTrue(fixture_game().finish([tuple(float(v) for v in key), [float(b) for b in bits]]).won)
        # The page accepts every whole number from -q to q (a float such as 3.0 arrives there as 3).
        self.assertEqual(fixture_game().finish([[4093, -4093, -0.0, 0], [-0.0] + bits[1:]]).title, "The key does not fit this identity")
        for wrong in (
            None, 7, "0110", b"ab", {"key": key, "bits": bits}, [key], [key, bits, bits], [bits, key],
            [key[:3], bits], [key + [0], bits], [key, bits + [0]], [b"abcd", bits], [[1, 2, 3, "4"], bits], [[1, 2, 3, 1.5], bits], [[1, 2, 4094, 4], bits],
            [[-4094, 2, 3, 4], bits], [[1, 2, 3, True], bits], [key, bits[1:]], [key, bytes(16)],
            [key, bits[1:] + [2]], [key, [True] + bits[1:]], [key, ["1"] + bits[1:]], [[1, 2, 3, 2.0**60], bits],
        ):
            with self.assertRaises((TypeError, ValueError), msg=repr(wrong)[:60]):
                fixture_game().finish(wrong)
        for wrong, words in (
            ([key, bits, bits], "must return two lists: return key, bits"),
            ([key + [0], bits], "Your key is a list of 5 items"),
            ([[1, 2, 3, "4"], bits], r"key\[3\] must be a whole number from -4093 to 4093"),
            ([key, bits + [0]], "Your bits are a list of 17 items"),
            ([key, [True] + bits[1:]], r"bits\[0\] must be the number 0 or 1, not True or False"),
        ):
            with self.assertRaisesRegex((TypeError, ValueError), words):
                fixture_game().finish(wrong)
        for arguments in ((None,), ("please",), ([1],), ({},), ([], [])):
            with self.assertRaises(TypeError):
                fixture_game().info(*arguments)
        self.assertEqual(fixture_game().info([]), fixture_game().info())
        busy = fixture_game()
        for _ in range(oracle.INFO_LIMIT):
            busy.info()
        with self.assertRaises(RuntimeError):
            busy.info()


class ProgramTests(unittest.TestCase):
    def test_the_solution_wins_fresh_games_and_the_controls_do_not(self):
        for _ in range(3):
            self.assertTrue(run_game.play(solution(), "public-search").won)
        source = (ROOT / "solutions" / "public_search.py").read_text(encoding="utf-8")
        control = source.replace("key = short_key(A, q, u)", "key = [0, 0, 0, 0]")
        self.assertNotEqual(control, source)
        namespace = {}
        exec(compile(control, "control", "exec"), namespace)
        for _ in range(3):
            self.assertEqual(run_game.play(namespace["recover"], "public-search").title, "The key does not fit this identity")

    def test_linear_algebra_with_49_small_pairs_always_finds_a_short_key(self):
        def recover(game):
            info = game.info()
            (a, b, c, d), (e, f, g, h) = info["A"]
            q, u = info["q"], info["u"]
            inverse = pow(a * f - b * e, -1, q)
            for e3 in range(-3, 4):
                for e4 in range(-3, 4):
                    top, bottom = u[0] - c * e3 - d * e4, u[1] - g * e3 - h * e4
                    solved = [inverse * (f * top - b * bottom) % q, inverse * (a * bottom - e * top) % q]
                    key = [v - q if v > q // 2 else v for v in solved] + [e3, e4]
                    if sum(map(abs, key)) <= info["max_abs_sum"]:
                        return key, [oracle.decode(key, oracle.Ciphertext(**ct)) for ct in info["ciphertexts"]]

        for _ in range(50):
            self.assertTrue(run_game.play(recover, "public-search").won)

    def test_the_command_line_picks_the_exercise_and_counts(self):
        for folder, line in (("solutions", "public-search: 2/2 wins"), ("starters", "public-search: 0/2 wins")):
            command = [sys.executable, "-B", str(ROOT / "run_game.py"), str(ROOT / folder / "public_search.py"), "--trials", "2"]
            done = subprocess.run(command, capture_output=True, text=True, check=True)
            self.assertIn(line, done.stdout)


if __name__ == "__main__":
    unittest.main()
