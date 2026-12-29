# Property presentation — candidate 1

Unapproved visual candidate on `codex/property-presentation-v1`, based on release
commit `e872a8b5e039fc998941a44f57bd274db58eb5d5`. Do not merge or publish
before the user accepts the appearance.

Only cards and the detail identity block change. Existing fields, validation,
persistence, permissions, matching and editing actions remain unchanged.

## Isolated visual review

From the repository root with existing workspace dependencies installed:

```powershell
node tools/property-presentation-review/build.cjs
node tools/property-presentation-review/serve.cjs
```

Open <http://127.0.0.1:8093/>. Select 320, 390 or 430 pixel phone widths.
`gallery-source.json` identifies the built branch, commit and component hash.
The output under `.preview` is disposable and ignored.

This gallery renders actual card, summary, fact, photo-gallery and compact-spec
components with isolated context boundaries. It is not a full application
session. Surrounding detail sections demonstrate the composition; account,
sharing, video playback and source calls are not exercised by this gallery.
The apartment photo is an original generated illustration and all records are
fictional. It makes no production writes.

The media fixture deliberately retains a stable resource object, matching the
real context lifetime; recreating that object on every render retriggers the
cover effect and can freeze the isolated gallery.

For separate phone captures use `?capture=cards` or `?capture=detail`.
Review screenshots are stored in `docs/reviews/property-presentation-v1`.
The cards and details were checked at 320 pixels without horizontal overflow,
and the card action menu was opened and dismissed successfully.

## Validation

- Mobile suite: 1473 passed.
- Mobile TypeScript: passed.
- Property-domain suite: 30 passed.
- Full integrated-route and physical-device validation remain required before
  publication. The first visual review does not approve a release.
