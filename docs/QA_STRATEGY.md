# QA Strategy for Boozer

A phased, hobby-scale testing plan to prevent regressions and learn real-world QA practices.

## Tier 1: Regression Prevention (Start Here)

### ☐ Mobile Decimal Handling Tests
- Test comma vs. period decimal separators
- Test European & US locale edge cases
- Prevents: Another "fixed on desktop, broke on iPhone" cycle
- Effort: 30 min
- Where: `tests/lib/number-input.test.ts`

### ☑ Form Validation Tests
- ItemForm: empty name, empty category rejection
- PurchaseForm: valid price range, item selection required
- StoreForm: optional geolocation, valid/invalid coordinate pairs and clearing existing coordinates (`tests/components/StoreForm.test.tsx`)
- Effort: 1 hour
- Where: `tests/components/*.test.tsx` (new files)

### ☐ Pre-Deployment Checklist
- Desktop test, iPhone test, offline test, auth test
- Document in README or as GitHub PR template
- Effort: 15 min
- Reference: Checklist in QA plan above

---

## Tier 2: Real-World Learning (Month 2)

### ☐ Server Action Test (createItem)
- Learn mocking Supabase
- Test success, validation, duplicate detection
- Effort: 1-1.5 hours
- Where: `tests/lib/actions/items.test.ts`

### ☐ Multi-User Isolation (Manual)
- Test RLS with two browser windows
- Document steps before inviting friends
- Effort: 15 min
- Where: Document in `docs/` folder

---

## Tier 3: Ongoing Pattern

- [ ] When you fix a bug → write a regression test
- [ ] When you add a feature → add one happy-path test

## Tier 4: AI behavior regression

See [AI Regression Suite](AI_REGRESSION_SUITE.md) for versioned manual ChatGPT/MCP cases, deterministic grading, safety gates and evidence capture. Run synthetic writes only in DEV with exact approval; do not confuse model-behavior evaluation with frontend, SQL or MCP unit tests.

The v0.2 suite includes offline evidence validators under `tests/ai-evals/` in normal CI. The native UI cases require real host evidence; synthetic tests never establish a live AI pass.
