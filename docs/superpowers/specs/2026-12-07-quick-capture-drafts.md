# Quick capture drafts

The founder approved implementation on December 7, 2026: capture a property message or a person quickly, retain supplied data, complete the existing forms later, and delete an unwanted import. Preview before Android publication; publication is not authorized.

## Behavior

- Intake keeps its existing message and attachment inputs. A primary Save for later action retains an account-local inbox entry without review or a business-record write. Review now remains available.
- People can be captured with the existing name, phone/country, notes and classifications, including an unknown classification. A selected phone contact can be retained as a draft without assigning an invented role. The same person editor completes the draft later.
- The intake inbox shows both kinds, labels drafts versus saved receipts, and resumes their existing fields. Existing property/request review and form handoff remain authoritative; a person requires its existing name, phone and classification validation before final save.
- Each inbox item offers Delete import with a confirmation. Unsaved imports use durable cancellation and clear only their own sessions. Removing a saved receipt retains the saved business record. Saving and cancellation are serialized; late autosave cannot resurrect a deleted import.
- No AI, new business fields, schema migration, matching changes or alternate property/request form. Drafts remain private, account/device-local and outside sync and matching.

## Alternatives and choice

The approved choice is capture-first then complete, rather than moving import buttons alone. Reuse the existing private import inbox and person form, rather than creating a second business repository or treating incomplete people as saved records.

## Verification

Persist/reload both draft kinds, retry an unconfirmed save, complete a person exactly once with existing validation, preserve edits on resume, cancel before/after handoff, prevent stale resurrection, remove saved receipts without deleting records, and keep accounts isolated. Run full mobile tests, TypeScript, affected property-domain checks and browser verification. Final preview uses the designated branch and source proof. No Android update is published.
