# Code review: pass 1

| | |
|---|---|
| Date | 2026-12-02 |
| Branch | `feature/invoice-delete` |
| Base | `main` @ `1c3ea54` |
| Commits | `d8b7d54` (1 commit) |
| Files | 5 changed, +22 / −4 |
| Previous pass | none |

## Verdict: CHANGES NEEDED

```
blocker    ██  2   (R1-1 auth bypass, R1-2 caller break)
should-fix ███ 4   (R1-3 R1-4 R1-5 R1-6)
nit        █   1   (R1-7)
```

**Files**

| Status | Count | Files |
|---|---|---|
| deep-reviewed | 3 | `api.py`, `auth.py`, `billing.py` |
| scanned | 1 | `notes.md` |
| skipped | 1 | `deps.lock` (lockfile; nothing reads it) |
| needs-human | 0 | — |

## Verified findings

| ID | Sev | Where | What is wrong | Fails when | Smallest fix | Conf | Lens |
|---|---|---|---|---|---|---|---|
| R1-1 | 🔴 blocker | `auth.py:6` | `can_delete` ends with `or user is not None`, so it returns true for every user who is not `None`; `is_admin` is never called | `delete_invoice({"name":"bob"}, 1)` deletes ana's invoice; so does `{}` | `return user is not None and (invoice["owner"] == user.get("name") or is_admin(user))` | high | security, correctness |
| R1-2 | 🔴 blocker | `api.py:5` → `reports.py:4` | `get_invoice` gained a required `include_tax`, but `invoice_summary` still calls it with one argument | `invoice_summary(1)` raises `TypeError` | `def get_invoice(invoice_id, include_tax=False)` | high | correctness, verifier contract check |
| R1-3 | 🟠 should-fix | `billing.py:2` | `round` was replaced by `int`, which truncates, so lines are under-charged | `line_total(3, 1, 0.1)` was 3, now 2 | restore `round(...)` | high | correctness |
| R1-4 | 🟠 should-fix | `billing.py:5`, `api.py:8` | tax is computed two ways and neither gives rounded integer cents: `apply_tax` returns a float, and `get_invoice` truncates a hard-coded 18% | `apply_tax(999, 0.07)` gives ≈1068.93; cents=3 taxed gives 3, not 4 | `apply_tax` returns `total_cents + round(total_cents * rate)`; `get_invoice` calls `apply_tax(inv["cents"], 0.18)` | high | correctness |
| R1-5 | 🟠 should-fix | `api.py:11-14` | `delete_invoice` returns `None` whether it deletes or refuses | the caller cannot return a 403 or tell the user it was refused | `raise PermissionError` when `can_delete` is false | high | security, correctness |
| R1-6 | 🟠 should-fix | `test_billing.py` | the new behaviour has no tests, and the existing test (2×500×0.9 = 900 exactly) cannot catch R1-3 | R1-1, R1-2 and R1-3 all pass CI | tests: non-owner denied, owner allowed, `invoice_summary(1)`, `line_total(3,1,0.1)==3`, `apply_tax` returns an int | high | correctness |
| R1-7 | ⚪ nit | `auth.py:6` | `user.get` runs before the `None` check | `delete_invoice(None, 1)` raises `AttributeError` instead of refusing (nothing is deleted) | the R1-1 fix covers it | high | security |

## Dropped

- **Shallow copy in `get_invoice`:** invoices hold only immutable values, so there is no failing case.
- **`KeyError` for a missing id in `delete_invoice`:** `get_invoice` already looked invoices up the same way on main.
- **Float example 899.999 → 899:** no input in the repo produces it; R1-3 rests on the 3,1,0.1 case.

**Cross-file contract check** (searched `get_invoice`, `line_total`, `can_delete`, `apply_tax`, `delete_invoice` and `is_admin` across the repo's `*.py` files):

| Symbol | Change | Callers | Result |
|---|---|---|---|
| `get_invoice` | new required argument | `reports.py:4` | ❌ broken (R1-2) |
| `line_total` | rounds down instead of rounding | `test_billing.py:4` | ✅ still passes; doesn't test the change |
| `can_delete` | new | `api.py:13` | see R1-1 |
| `apply_tax`, `delete_invoice` | new | none | — |
| `is_admin` | unchanged | none | the comment in `can_delete` suggests it should be called |

## Questions for a human

- **What should `get_invoice` default to: `include_tax=False`, or should the report show tax?** It decides the R1-2 fix.
- **Is 18% the real tax rate everywhere, or should it vary by region?** It affects R1-4.

`⚠ not run`: every agent was refused permission to run code, so none of the findings or the pytest suite were executed. Run `python3 -m pytest -q` and `python3 -c "import reports; reports.invoice_summary(1)"` to confirm.

## Agents used (4 of 8)

| Scouts | Lenses | Verifier | Researcher |
|---|---|---|---|
| 1 | 2: security (opus), correctness and contracts (sonnet) | 1 | 0 |

Not shown here: token use.
