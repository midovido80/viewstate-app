# Full application verification — 2026-12-29

Source: `codex/property-presentation-v1` at `9f3c3187374aea7a37e3f829e4f307751d122dd4`.
The complete application was built through `npm run preview:property-presentation`.
The user subsequently authorized publication after functional verification.

The embedded browser connector was unavailable. Verification continued through
native Chrome UI automation, using a new local guest workspace, without cloud
sign-in, production records or context mocks.

## Observed results

- Created an offered apartment for rent in Salmiya at KWD 450 monthly.
- Opened the real edit form, changed its title to `شقة فحص الحفظ والمطابقة`,
  price to KWD 475, bedrooms to 3 and bathrooms to 2.
- Saved through all three real form steps. The success dialog appeared and the
  detail page displayed the changed title, price and specifications.
- Reloaded the page. The same property ID retained all changed values.
- Opened Match from the property. With no requests it showed the empty state.
- Created a real unlinked apartment rental request: all Kuwait, maximum KWD 500
  monthly, at least 3 bedrooms and 2 bathrooms.
- Match from the request returned the saved apartment at 100%, with explicit
  compatible price, location, bedrooms and bathrooms.
- Match from the property returned the same unlinked request at 100%.

Local fixture IDs: property `dbcd6b8d-5266-45c1-a944-f27b59942785`, request
`d70d3782-c778-4695-980a-7cfdbd7e43d3`. These are browser-local test data,
not published listings.

## Automated verification

1473 mobile tests, mobile TypeScript, 30 property-domain tests and 11 release
tooling tests passed. No data schema, persistence, field or matching-engine
changes are part of this branch.

## Release and recovery boundaries

Publication must use the designated release branch after PR and passing checks,
then `npm run release:check` and `npm run release:pilot`. Keep the source topic
branch. Prior source baseline: `e872a8b5e039fc998941a44f57bd274db58eb5d5`.
Rollback should revert this presentation through another PR, run checks and
publish through the same guarded command. It requires no database rollback or
deletion of user records. OTA delivery and physical-phone appearance remain
separate from this browser verification. The release receipt records actual
publication and the previous update group when available.
