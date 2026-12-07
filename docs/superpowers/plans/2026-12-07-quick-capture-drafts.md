# Quick Capture Drafts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Capture and resume property/person drafts with safe import deletion and a local review preview.

**Architecture:** Extend the existing private import envelope with optional person-draft metadata. Reuse the existing person form via a scoped form session, the original property review/handoff and durable import cancellation. A small service owns capture, preparation, completion and duplicate recovery; UI remains thin.

**Tech Stack:** Expo 54, React Native, TypeScript, account-scoped storage and node:test/tsx.

**Spec:** `docs/superpowers/specs/2026-12-07-quick-capture-drafts.md`

## Global Constraints

Existing business fields, validation, persistence and offered/wanted → sale/rent → residential/commercial → subtype journey remain unchanged. No land, paid services or Android publication. Work on `codex/quick-capture-drafts-20261207`; integrate through a PR with checks and return to `codex/latest-pilot-2026-11-23` for the final preview. Preserve pre-existing `reports/` files.

## Review Focus

- Repeated taps and write/readback failures retain the same draft identity and user input.
- Missing roles never produce an invalid Person or guessed classification.
- Interrupted final person save recovers its existing result rather than duplicating or overwriting it.
- Cancellation races with autosave/save cannot resurrect drafts or remove saved records.
- Existing imports, media, account isolation and saved receipts remain compatible.

## Tasks

### Lifecycle contracts

- `captureMessageDraft(storage, entry)` retains one stable import identity, confirms readback and never regresses a reviewed/transferred entry.
- `capturePersonDraft(storage, id, values)` retains existing person fields as private optional `personDraft` metadata, without calling the business store.
- `prepareQuickPersonSession(storage, id)` seeds `person:new:quick:import:<id>` once; subsequent resumes retain edits.
- `completeQuickPerson(storage, id, input, store)` serializes against cancellation. Before any business write it durably journals the validated original Person input inside the inbox entry. Retries recover that same input by its stable ID or original normalized phone, even if the caller changed fields; the canonical `resolved.id` is confirmed in a saved receipt. No other existing person is overwritten on recovery.
- Saved status is resolved against actual business records, not `status === transferred` (handoff precedes final save). The cancellation lock decides whether to cancel an unsaved draft or remove a saved receipt with a tombstone. It only clears that import's form sessions, never a saved business record. A pending person-save journal with no resolvable result blocks deletion until recovery.
- Tests include canonical-phone save followed by failed receipt confirmation and changed caller input; transferred-but-unsaved deletion; saved receipt removal; interrupted cancellation retry; and stale writes after deletion.

1. Draft lifecycle and person handoff
   - [ ] Add failing behavioral tests in `artifacts/mobile/tests/quickCapture.test.ts` for durable capture, preparation, retry, validation, cancellation and saved-receipt deletion.
   - [ ] Implement `services/quickCapture.ts`, optional validated inbox metadata and minimal cancellation extensions.
   - [ ] Run the new tests to green and regression import tests.
2. Existing UI integration
   - [ ] Add save-for-later to intake, compact person capture using existing fields/contact selection, and unified resume/delete inbox cards.
   - [ ] Extend `app/person/new.tsx` for scoped quick-import restore, save-for-later and final-save completion without altering normal entry.
   - [ ] Reuse the cancellation confirmation for list items and saved receipts; retain the existing forms and permissions.
3. Verification and review
   - [ ] Format changed files; run mobile suite, mobile TypeScript and affected domain checks.
   - [ ] Update the import living documentation; obtain one independent branch review and fix material defects with regression tests.
   - [ ] Commit, push topic branch, create/merge PR after checks, return to release branch, rebuild `npm run preview:web`, verify `/__source`, and exercise browser draft/save/reload/delete flows. Do not publish Android.

## Execution ledger

- Baseline: `39eb6dc5d7980992aa04885ea629042ac4845c21`; only pre-existing untracked `reports/`.
- Ruling: use the user-required topic branch in the current checkout, preserving installed dependencies and generated artifacts; do not create a second worktree or interrupt for an optional isolation preference.
- Design review: r2 independently reviewed; no material findings. Canonical-person recovery and actual saved-target checks are explicit contracts.
- Task 1: RED 10 missing-feature failures, then GREEN 37 quick/import regression tests. Added RED→GREEN edited-person retention and capture-identity conflict tests; final mobile suite includes 13 new quick-capture cases.
- Task 2: implemented existing intake/person form integration, contact-draft mode and per-import delete confirmation. Business schemas and original property/request forms unchanged.
- Verification so far: 1,202 mobile tests, 29 domain tests, mobile TypeScript and domain TypeScript passed; changed-file whitespace check passed. Browser/phone verification and PR integration remain pending. No publication performed.
- Branch review round 1 found two UI integration defects: the person exit guard attempted an autosave after cancellation, and contact-draft completion called the guarded cancel/close function during submission. Both were reproduced by failing actual-component callback regressions and fixed in one pass: swallow only confirmed IMPORT_CANCELLED on exit, and use the completion reset/close path. Batch identities now survive until a new picker session begins.
- Post-fix: 15 quick-capture/service/UI tests and full mobile suite 1,204/1,204 passed. Whole-workspace typecheck and web export also passed before the UI fixes; the mobile typecheck is being refreshed after those fixes.
- Review round 2 identified a completed person receipt whose target was later deleted being mistaken for an unresolved save. RED→GREEN receipt regressions now distinguish confirmed savedPersonId from a genuinely pending journal; the list labels missing saved targets as receipts and offers deletion. Ruling: fix this newly evidenced deletion case in a second bounded pass rather than leave an approved requirement incomplete.
- Latest verification: full mobile suite 1,206/1,206 and mobile TypeScript passed; previous domain 29/29 and standalone/workspace typechecks remain applicable. Final independent review, PR checks, integration and source-proven preview remain pending.
- Final independent review r3 (3/3): no confirmed findings; 25 focused service/UI/lifecycle tests independently passed. This is code review, not Android or browser acceptance. Proceed to PR checks and the source-proven local preview; no Android publication authorized.
