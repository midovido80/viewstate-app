# Large media synchronization and manual backup

Scope: reduce JS event-loop blocking and peak media buffers during first synchronization and manual backup. Business fields, validation, matching and add/edit journeys are unchanged.

## Implementation

- Native SHA-256 reads at most 64 KiB at a time, yielding after an 8 ms cooperative work budget. Identical SHA-256 identities and cloud object paths are retained.
- Native upload stages one immutable private cache copy and sends its URI through the installed Expo native transfer API. Downloads use private cache files and are hashed before moving into a newly named owned document file. Original files are never overwritten or removed. Existing cloud objects are verified on duplicate-object responses; incorrect objects are rejected.
- Timeouts cancel stalled native transfers after five minutes. Tokens and owner scopes are checked before and after asynchronous operations. No new native library or runtime is needed.
- Manual backup writes an uncompressed ZIP incrementally, then reopens it and verifies the complete archive hash, every member's size and SHA-256, exact output length and source snapshot/file versions. Raw storage, unreadable recovery records and raw database export are retained. Missing referenced media produce an explicitly incomplete archive.
- Native export supports up to 2 GiB of input; web retains the explicit 128 MiB cap. No attachment is silently dropped. Storage failure and source changes abort the export without changing source records. Only newly generated unsuccessful cache outputs are cleaned up.
- Backup waits for an active synchronization, pauses new sync runs during capture/export, and resumes them afterwards. The record-write queue is held only for snapshot capture, not media processing. Users can navigate and save edits; edits detected during export require retrying the archive to keep its snapshot consistent.
- The per-owner backup job retains progress/result across page navigation and prevents duplicate exports. The UI distinguishes waiting, preparation and verification. Successful handoff to the system chooser still does not claim that the user saved an external copy.

## Verification

- Full mobile suite: 1,437 tests passed; mobile TypeScript passed. Property-domain suites passed.
- New regression coverage: bounded exact hashing, ZIP member byte equality/CRC with an independent reader, corrupt archive rejection, changed source/size limits, backup pause/resume, job navigation/deduplication, native URI transport, duplicate cloud verification, tampered downloads, account revocation and native timeout cancellation.
- Synthetic desktop stress: one 160 MiB video plus six 4 MiB photos (184 MiB total). Maximum source/output chunk: 65,536 bytes; whole media reads: zero. Reopened ZIP passed independent JSZip CRC and SHA-256 checks for every attachment. Timer heartbeat continued during streamed processing (689 callbacks in the recorded run; maximum observed gap 32 ms). These measurements are desktop evidence, not Android frame-time measurements.
- Chromium production-component harness: real web exporter with a 64 MiB synthetic Blob. Navigation, a separate button and return to the data page worked before completion; busy state survived remount. Downloaded bytes/CRC matched; foreign-account data and login-session keys were excluded; source writes: zero; browser errors: zero.
- No connected physical Android device was available. Native transport is verified against installed SDK types and a fake-native regression harness; actual phone performance, storage chooser behavior and notification receipt require device confirmation.

No migrations, business-data deletes, cloud resets or replacement of original attachments are part of this change.
