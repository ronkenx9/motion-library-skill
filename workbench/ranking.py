"""Descriptive, leave-one-post-out engagement comparisons."""

from collections import Counter
from datetime import date
from fractions import Fraction
from statistics import median


def _date(value):
    try:
        parsed = date.fromisoformat(value)
        return parsed if parsed.isoformat() == value else None
    except (TypeError, ValueError):
        return None


def _key(value):
    return value.strip().casefold() if isinstance(value, str) else ""


def _measure(row, result):
    metrics = row.get("metrics")
    if not isinstance(metrics, dict):
        return None, "No metric snapshot."
    views = metrics.get("views")
    if type(views) is not int or views <= 0:
        return None, "A positive view count is required."
    counts = [metrics.get(name) for name in ("likes", "comments", "shares")]
    if any(type(n) is not int or n < 0 for n in counts):
        return None, "Likes, comments and shares must all be nonnegative counts."
    rate = Fraction(sum(counts), views)
    result["rate"] = float(rate)
    if views < 500:
        return None, "Fewer than 500 views."
    group = (_key(row.get("platform")), _key(row.get("account")),
             _key(metrics.get("source")), row.get("synthetic"))
    if not all(group[:3]) or group[3] not in (0, 1):
        return None, "Missing platform, account, metric source or sample status."
    published, observed = _date(row.get("published")), _date(metrics.get("observed"))
    if not published or not observed or observed <= published:
        return None, "Snapshot must be dated at least one day after publication."
    return (group, published, (observed - published).days, views, rate), ""


def rank(rows: list[dict], evidence_for=None) -> list[dict]:
    """Return annotated copies, ordered by descending score, stable within ties."""
    results = []
    candidates = []
    ids = Counter(row.get("id") for row in rows)
    for row in rows:
        result = dict(row, score=None, rate=None, cohort_n=0, confidence="unrated",
                      reason="", outlier=False)
        results.append(result)
        if row.get("id") in (None, "") or ids[row["id"]] != 1:
            result["reason"] = "A unique post ID is required."
            continue
        measure, result["reason"] = _measure(row, result)
        if measure:
            candidates.append((result, *measure))

    for result, group, published, age, views, rate in candidates:
        eligible = [(peer,peer_rate) for peer, g, pub, days, v, peer_rate in candidates
                    if peer is not result and group == g and abs((published - pub).days) <= 90
                    and abs(age - days) <= 2 and max(v, views) <= 2 * min(v, views)]
        peers = [p for _,p in eligible]
        if result["id"] == evidence_for:
            result["comparators"] = [{"id":peer["id"],"title":peer.get("title",""),"rate":float(rate_),
                                      "observed":peer["metrics"]["observed"]} for peer,rate_ in eligible]
        result["cohort_n"] = len(peers)
        if len(peers) < 5:
            result["reason"] = "Needs at least five comparable other posts."
            continue
        baseline = median(peers)
        if baseline * views < 10:
            result["reason"] = "Peer median implies fewer than ten interactions at these views."
            continue
        score = rate / baseline
        mad = median(abs(p - baseline) for p in peers)
        outlier = score >= 2 and rate >= baseline + max(Fraction(1, 100), 3 * mad)
        result.update(score=float(score), confidence="limited" if len(peers) < 10 else "moderate",
                      outlier=outlier, reason=("Above the outlier threshold." if outlier else
                                              "Scored against the median of comparable posts."))
    return sorted(results, key=lambda r: (r["score"] is None, -(r["score"] or 0)))
