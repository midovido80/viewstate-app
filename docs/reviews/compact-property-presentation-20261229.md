# Compact property presentation — approved direction

The user approved the proposed compact presentation and authorized independent
branch development, verification, PR merge, Android Pilot publication and an
update notification. Topic branch: `codex/compact-property-presentation`.
Baseline source: `80755a485390803e10d760ee9835ea1451ab738b`.

## Scope

- 16px specification/location icons with inline values, no expanding square tiles.
- Title/location alongside price, with wrapping for narrow screens and long text.
- A single summary of up to four applicable known facts.
- Additional details rendered as compact label/value rows, with no empty section.
- Summary facts carry their display-source field identity. The lower section
  excludes only fields actually shown above. Independent land/building areas,
  master bedrooms, floor, furnishing and unknown/zero semantics are preserved.
- Fields, validation, saved records, permissions and matching engine are unchanged.

## Verification

1476 mobile tests, mobile TypeScript, 30 property-domain tests and 11 release
tooling tests passed. Regression cases cover the original bedroom/bathroom/area/
parking duplication, unknown facts, explicit zero, distinct building area, and
an empty additional section. GitHub gates provide the full workspace and iOS
bundle checks before merge.

The real application was rebuilt via the branch-restricted preview on port
8094. Native Chrome responsive review at 320, 390 and 430 pixels confirmed
compact wrapping without the previous large icon tiles. No additional section
appeared for the original summary-only record. Editing the local guest record
to add area 120 m² and floor 2 saved successfully: area stayed in the summary,
and only floor appeared in additional details. The real matching action then
returned the existing unlinked request at 100%, using saved price 475 KWD,
3 bedrooms and 2 bathrooms. Browser review is not a physical-phone check.

Previous Android update group: `40f8eb74-3995-417d-94f0-a959ed07e499`.
Rollback is a checked revert PR followed by guarded publication from the release
branch, without deleting user records or migrating the database. The release
receipt records the actual new group and notification result after publication.
