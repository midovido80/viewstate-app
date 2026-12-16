# Broker intake, search and private cover release

Base: 6a219fb. Android 1.0.4 (versionCode 8), runtime viewstate-next-android-2; iOS build 2, runtime viewstate-next-ios-2. Native receipt changes and image manipulation require a new binary. Existing Android runtime 1 remains unchanged and does not receive incompatible OTA code.

Implemented conservative rent/charge extraction and common Arabic abbreviations; searchable property price; local/circle source selection with area, price and publisher filters; explicit stable-ID draft attachment preserving edited fields; per-file receipt failures and retry with bounded private copying and SHA-256 deduplication; first-use actions and explicit private-save/share-next-step; optional re-encoded JPEG cover requiring broker consent and server-authorized private reads. Raw imports, private owner data and exact-location fields remain excluded from circle facts.

Verification: 1307 mobile tests, 32 PostgreSQL/RLS tests, 30 domain tests, mobile/full-workspace TypeScript and 10 release-safety tests passed. Android/iOS Hermes exports and native config introspection passed. Android import Kotlin compilation passed. No real WhatsApp Business device or physical iPhone test was available. Browser control was unavailable in this chat; synthetic tests do not prove WhatsApp delivers captions and media together.

Backend migration must be applied separately because remote migration history includes historical dashboard migrations absent locally; do not repair or rewrite that history. Deploy only the reviewed private-cover migration and verify bucket privacy and RPC grants.

Publication/build results and artifact links are recorded in the final delivery report.
