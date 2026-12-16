# iOS compatibility work — 16 December 2026

Source base: `38456b9ea18b6b3a4cc7bd900ddd761658f6395e`, designated release branch `codex/latest-pilot-2026-11-23`. Topic branch: `codex/ios-platform-parity`.

## Implemented

- iPhone bundle identifier `com.midovido80.viewstateapp`, build number, and URL query declarations for WhatsApp and Google Maps.
- Separate iOS runtime `viewstate-next-ios-1` and EAS channel `viewstate-ios-pilot`. Existing Android identity, permissions, runtime, update channel and internal build profile are unchanged.
- EAS profiles `ios-simulator`, `ios-preview` (registered physical devices), and `ios-production` (store/TestFlight).
- Push registration, refresh, account-safe sign-out/revocation, notification interaction, foreground handling and notification settings now include iOS. Android retains its existing notification channel, permission request and sound-test trigger. iOS requests alert/badge/sound permissions and uses iOS sound settings without Android channel APIs.
- OTA update checking/retry UI now includes installed iOS builds. Development previews still cannot install updates.
- WhatsApp contact compose and reviewed property-text compose now work through the existing native scheme on iOS. Nothing sends a message automatically. Selected media still uses the existing system-share workflow.
- iOS version/settings wording uses iOS build information. Import explains the current iPhone exception instead of asking an iPhone user to install an APK.
- A forward-only SQL migration and worker validation allow iOS update announcements on their own channel/runtime pair. Cross-platform pairs are rejected. These backend changes must be deployed before iOS update-announcement delivery is enabled in production; preparing them does not deploy them.
- CI exports the iOS JavaScript/assets bundle on future changes.

## Deliberate exception

Incoming WhatsApp/system-share reception and local image OCR remain Android-only, as authorized. On iPhone, paste and manual attachment selection remain available. No iOS Share Extension, chat access or WhatsApp Cloud API was added.

## Verification

- Baseline mobile suite: 1,286 passing tests.
- Final mobile suite: 1,297 passing tests, including iOS/Android push, WhatsApp compose, iOS file-open/share fallback and OTA recovery.
- Mobile TypeScript: passed.
- Property-domain tests: 30 passed; property-domain TypeScript passed.
- PostgreSQL integration/RLS suite: 31 passed, including owner scoping, Android/iOS update isolation and announcement idempotency.
- Release-source safety suite: 10 passed.
- Android and iOS production JavaScript/Hermes exports: passed.
- Expo native-config introspection: passed; generated iOS configuration includes contacts/photo/location usage descriptions, URL schemes and push entitlement.
- Formatting checks and changed-file whitespace: passed.
- The same Android push behavior assertions passed against the original Git source and the changed source. A checked-in Android/shared-config baseline asserts that iOS setup does not change the Android release configuration.

Evidence logs and exports are local under `test-output/ios-parity/`; they are not release inputs or committed app data.

## Remaining release gates

Native simulator compilation succeeded on Expo (build `5330b687-a085-416a-95ed-f48a3d8584b0`). A second build from commit `0190f5f` is tracked as `ad01acb5-8d39-4ffc-9347-ee396d922798`; subsequent changes add test coverage/documentation only. A successful native build is compilation evidence, not proof of execution on an iPhone.

Before a physical-device/TestFlight release:

1. Configure Apple Developer signing/provisioning and APNs credentials in the existing Expo project. Validate the bundle identifier belongs to the intended Apple team.
2. Build `ios-preview` for registered test devices or `ios-production` for TestFlight. The simulator artifact cannot be installed on an iPhone.
3. Run on a real iPhone: first login/return from Google, offline edits and reopen, account switching, every record action and long-press menu, keyboard/RTL/safe areas, media selection/playback/sharing, maps, calls/WhatsApp, background notification reception/tap/sound and logout revocation. Browser and synthetic tests do not substitute for these checks.
4. Deploy the reviewed iOS update-announcement migration and worker before using that capability. Keep Android publication on the existing gated `release:pilot` command. iOS OTA publication must target only the iOS channel/runtime from the designated, clean release source.
5. Complete Apple store metadata/privacy/login-policy review before public distribution. The existing app-download invitation still truthfully links to the available Android distribution; add the real iOS download destination only after one exists.

No Android update or backend migration was published by this compatibility work. No physical iPhone or macOS simulator execution is available on this Windows host; full device behavior and performance remain unverified.
