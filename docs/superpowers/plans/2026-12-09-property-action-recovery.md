# Property action recovery implementation plan

> **For agentic workers:** Use systematic debugging and test-driven implementation. Track verification below.

**Goal:** Let users resolve an edit draft when deleting a property or changing its status, preserve pending writes, and return to Requests after deleting a request.

**Architecture:** Keep the existing exact-record deletion, account isolation, recovery journals and deletion fences. Add an explicit draft resolution path rather than bypassing the pending-work guard. Shared Home navigation is tracked in the companion navigation plan; sync diagnosis is limited to evidence-backed classification and safe support codes.

**Tech stack:** Existing Expo SDK 54 / React Native, TypeScript, Node test runner and tsx. No new dependency.

**Spec:** The user's December 9 request authorizes these corrections and tests before Android publication. Existing contracts are in `docs/unified-back-policy.md` and `docs/viewstate-next/property-lifecycle-20261107.md`; both need their corresponding behavior statements updated.

## Constraints and choices

- Retain fields, validation, saved property classification and account boundaries.
- Never discard a draft implicitly or delete through an unresolved save/update journal.
- Capture the reviewed draft and use its exact identity/generation when discarding; preserve newer drafts and changed saved records.
- Prefer a direct resolution dialog over sending the user through the full editor merely to discard work. Keep a separate Continue editing action.
- Existing draft attachment cleanup is used only for newly owned media; current saved attachments remain protected.
- Do not publish Android or mutate real user records during verification.

## Tasks

- [x] Write regression tests for discriminating pending work, confirmed draft discard, newer drafts, pending writes, changed property, unreadable draft and failed removal readback. Run them and observe the missing behavior.
- [x] Implement `propertyActionRecovery.ts` and property detail recovery UI. Retry the intended delete or status action only after exact confirmed discard succeeds. Keep pending-write repair routes distinct.
- [x] Add regression for request-delete destination and use the existing `tab=requests` route contract.
- [ ] Run focused tests, full mobile tests, mobile TypeScript, property-domain tests/typecheck, and web preview from the designated branch with `/__source` proof.
- [ ] Review the full diff independently, address findings, and present results and device-only limitations before publication.

## Review focus

- A changed draft after confirmation stays intact.
- Pending saves/updates cannot be discarded as ordinary drafts.
- Storage failure never starts the destructive action.
- Status changes preserve the selected intended status after resolution.
- Returning Home on a later form step saves its draft and skips Previous-step behavior.

## Execution notes

- Independent review identified a concurrent prepared-update interleaving. The discard guard now holds the existing draft and update-evidence locks together, rechecks the saved record and pending evidence, and retains concurrently prepared or committed work. Deterministic regressions cover both cases and a lock-boundary interleaving.
- The account-bound editor was passing scoped storage in the expected-draft position when discarding. Its adapter now injects storage in argument 3. A runtime regression reproduces the previous false result and verifies another account's draft remains untouched.
- A second fresh independent review found no required changes. Its focused run passed 47 tests. Browser/device coverage is tracked separately; the actual phone sync exception remains unknown.
