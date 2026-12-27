"""python3 scripts/test_collect.py"""
import unittest

from collect import MAX_MISSED_DAYS, drop_stale, wrong_place


def job(**k):
    return {"id": "nz-1", "cc": "nz", "title": "Chef", "company": "A", "posted": "2026-12-20", "first_seen": "2026-12-20", **k}


class Stale(unittest.TestCase):
    def run_days(self, j, days, seen=(), ok=("nz",)):
        for d in days:
            keep, _ = drop_stale([j], set(seen), set(ok), d)
        return bool(keep)

    def test_dropped_after_missed_days_not_runs(self):
        j = job(last_seen="2026-12-21", missed=0)
        self.assertTrue(self.run_days(j, ["2026-12-22"] * 5))
        self.assertEqual(j["missed"], 1)
        self.assertTrue(self.run_days(j, ["2026-12-23"]))
        self.assertFalse(self.run_days(j, ["2026-12-24"]))

    def test_failed_searches_never_count(self):
        self.assertTrue(self.run_days(job(last_seen="2026-12-21", missed=2), ["2026-12-22", "2026-12-25"], ok=()))

    def test_seen_again_resets(self):
        j = job(last_seen="2026-12-21", missed=2)
        self.assertTrue(self.run_days(j, ["2026-12-22"], seen=["nz-1"]))
        self.assertEqual(j["missed"], 0)

    def test_jobs_stored_before_this_check(self):
        self.assertFalse(self.run_days(job(first_seen="2026-12-10"), ["2026-12-22"]))
        self.assertTrue(self.run_days(job(first_seen="2026-12-21"), ["2026-12-22"]))
        self.assertTrue(self.run_days(job(first_seen="2026-12-10"), ["2026-12-22"], seen=["nz-1"]))

    def test_old_and_misplaced_ads(self):
        self.assertFalse(self.run_days(job(posted="2026-10-01"), ["2026-12-22"], seen=["nz-1"]))
        self.assertTrue(wrong_place(job(snippet="dim sum bar in Warrington town centre")))
        self.assertFalse(wrong_place(job(snippet="Busy Auckland kitchen")))


if __name__ == "__main__":
    unittest.main()
