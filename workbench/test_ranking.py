import unittest
from copy import deepcopy

try:
    from .ranking import rank
except ImportError:
    from ranking import rank


def post(i, actions=20, views=1000):
    return dict(id=i, platform="TikTok", account="maker", synthetic=1, published="2026-05-03",
                metrics=dict(source="export", observed="2026-05-10", views=views,
                             likes=actions, comments=0, shares=0))


class RankingTests(unittest.TestCase):
    def test_six_posts_and_stable_order(self):
        rows = [post(i) for i in range(5)] + [post(5, 60), dict(post(6), metrics=None)]
        original = deepcopy(rows)
        output = rank(rows)
        self.assertEqual(rows, original)
        self.assertEqual([r["id"] for r in output], [5, 0, 1, 2, 3, 4, 6])
        top = output[0]
        self.assertEqual((top["cohort_n"], top["score"], top["rate"], top["confidence"]),
                         (5, 3.0, .06, "limited"))
        self.assertTrue(top["outlier"])
        self.assertFalse(any(r["outlier"] for r in output[1:]))

    def test_all_cohort_dimensions(self):
        outsiders = [dict(post(6), platform="IG"), dict(post(7), account="other"),
                     dict(post(8), synthetic=0), post(9, views=2001), post(10, views=499)]
        for i, values in enumerate([{"source": "public"}, {"observed": "2026-05-13"}], 11):
            row = post(i)
            row["metrics"].update(values)
            outsiders.append(row)
        old = dict(post(13), published="2025-05-03")
        old["metrics"]["observed"] = "2025-05-10"
        rows = [post(i) for i in range(5)] + outsiders + [old]
        output = rank(rows)
        self.assertEqual(output[0]["cohort_n"], 4)
        self.assertIsNone(output[0]["score"])
        self.assertTrue(output[0]["reason"])

    def test_missing_and_invalid_inputs(self):
        for values in ({"views": None}, {"views": 0}, {"likes": -1}, {"comments": None},
                       {"shares": "5"}):
            with self.subTest(values=values):
                row = post(1)
                row["metrics"].update(values)
                result = rank([row])[0]
                self.assertIsNone(result["rate"])
                self.assertIsNone(result["score"])
        for observed in ("2026-05-03", "2026-04-30", "20260510", None):
            row = post(6)
            row["metrics"]["observed"] = observed
            self.assertIsNone(rank([post(i) for i in range(5)] + [row])[-1]["score"])

    def test_sparse_baseline_but_not_zero_target_abstains(self):
        for baseline_actions in (0, 9):
            rows = [post(i, baseline_actions) for i in range(5)] + [post(5, 100)]
            result = next(r for r in rank(rows) if r["id"] == 5)
            self.assertEqual(result["cohort_n"], 5)
            self.assertIsNone(result["score"])
        rows = [post(i, 10) for i in range(5)] + [post(5, 0)]
        self.assertEqual(rank(rows)[-1]["score"], 0)

    def test_dispersion_and_point_floor(self):
        for counts, views, expected in (([0, 5, 20, 40, 80, 40], 1000, False),
                                        ([10] * 5 + [25], 2000, False),
                                        ([10] * 5 + [20], 1000, True)):
            result = next(r for r in rank([post(i, n, views) for i, n in enumerate(counts)])
                          if r["id"] == 5)
            self.assertGreaterEqual(result["score"], 2)
            self.assertEqual(result["outlier"], expected)

    def test_duplicate_ids_do_not_pad_the_cohort(self):
        rows = [post(i) for i in range(5)] + [post(4), post(5, 60)]
        self.assertTrue(all(r["score"] is None for r in rank(rows)))

    def test_rate_normalizes_exposure_and_includes_all_actions(self):
        rows = [post(i, views=1000) for i in range(10)] + [post(10, 40, views=2000)]
        rows[-1]["metrics"].update(comments=20, shares=20)
        result = rank(rows)[0]
        self.assertEqual((result["rate"], result["score"], result["confidence"]),
                         (.04, 2.0, "moderate"))


if __name__ == "__main__":
    unittest.main()
