"""Regression tests for depth, cycle handling and conservative ranking."""

import unittest

from scan import Fund, candidates, trace


class DiscoveryTests(unittest.TestCase):
    def setUp(self):
        self.funds = {
            key: Fund(key, 100.0, "", "")
            for key in ("first", "second", "third", "fourth")
        }

    def test_extra_layer_uses_product_and_bounds_depth(self):
        owners = {
            "creditor": {"first": 20},
            "first": {"second": 50},
            "second": {"third": 25},
            "third": {"fourth": 100},
        }
        paths = trace({"creditor": 0.1}, set(), owners, self.funds, set())
        rows = candidates(paths, set())
        self.assertEqual([row[0] for row in rows], ["second", "third"])
        self.assertAlmostEqual(rows[0][3], 100.0)
        self.assertAlmostEqual(rows[1][3], 25.0)
        self.assertNotIn("fourth", paths)
        self.assertEqual(rows[0][1], 0)

    def test_cycle_and_risk_flags(self):
        owners = {
            "creditor": {"first": 20},
            "inferred": {"first": 10},
            "first": {"second": 50},
            "second": {"first": 100, "third": 180},
        }
        paths = trace(
            {"creditor": 0.1, "inferred": 0.5},
            {"inferred"},
            owners,
            self.funds,
            {"third"},
        )
        self.assertEqual(len(paths["first"]), 2)
        second, third = candidates(paths, set())
        self.assertAlmostEqual(second[2], 350.0)
        self.assertAlmostEqual(second[3], 100.0)
        self.assertEqual(third[3], 0)
        self.assertEqual(candidates(paths, {"second"})[0][0], "third")

    def test_fund_with_one_layer_also_gets_incremental_exposure(self):
        owners = {"creditor": {"first": 20, "second": 10}, "first": {"second": 50}}
        paths = trace({"creditor": 0.1}, set(), owners, self.funds, set())
        key, baseline, extra, clean, _ = candidates(paths, set())[0]
        self.assertEqual(key, "second")
        self.assertAlmostEqual(baseline, 100.0)
        self.assertAlmostEqual(extra, 100.0)
        self.assertEqual(extra, clean)


if __name__ == "__main__":
    unittest.main()
