"""The number guard: a rate far out of line with the rest of today's list is held back,
never spoken and never posted. It is listed in the report so it can be fixed on the site.

Rule, for each category's list of today's rates:
  * 6 or more rates: the usual range is the middle half of the list (Q1..Q3), widened by
    1.5 times its width on each side (the standard "outlier" rule). The middle half is
    treated as at least GUARD_MIN_SPREAD rupees wide, so tiny differences never count.
  * fewer than 6 rates: a rate more than GUARD_GAP rupees (or GUARD_PCT of the middle
    value, whichever is bigger) away from the middle value is held back.
The limits can be changed in the workflow file (GUARD_GAP, GUARD_PCT, GUARD_MIN_SPREAD)."""
import os


def _num(name, default):
    try:
        return float(os.environ.get(name, default))
    except ValueError:
        return float(default)


def _quantile(sorted_vals, q):
    pos = (len(sorted_vals) - 1) * q
    lo = int(pos)
    hi = min(lo + 1, len(sorted_vals) - 1)
    return sorted_vals[lo] + (sorted_vals[hi] - sorted_vals[lo]) * (pos - lo)


def split(rates):
    """Returns (kept, held_back, (low, high)) for a list of Rate objects."""
    if len(rates) < 2:
        return list(rates), [], None
    vals = sorted(r.value for r in rates)
    gap = _num("GUARD_GAP", 70)
    pct = _num("GUARD_PCT", 0.20)
    min_spread = _num("GUARD_MIN_SPREAD", 30)
    if len(vals) >= 6:
        q1, q3 = _quantile(vals, 0.25), _quantile(vals, 0.75)
        width = max(q3 - q1, min_spread)
        mid = (q1 + q3) / 2
        low, high = mid - width / 2 - 1.5 * width, mid + width / 2 + 1.5 * width
    else:
        med = _quantile(vals, 0.5)
        allow = max(gap, pct * med)
        low, high = med - allow, med + allow
    kept = [r for r in rates if low <= r.value <= high]
    held = [r for r in rates if not low <= r.value <= high]
    return kept, held, (round(low), round(high))
