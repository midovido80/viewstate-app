import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const config = require("../app.json").expo;
const configure = require("../app.config.js");
const builds = require("../eas.json").build;

test("Android release configuration is identical to the pre-iOS baseline", () => {
  const { ios, ...androidAndShared } = config;
  assert.deepEqual(
    androidAndShared,
    require("./fixtures/android-release-config.json"),
  );
  assert.deepEqual(builds.internal, {
    environment: "preview",
    distribution: "internal",
    android: { buildType: "apk", image: "sdk-54" },
    pnpm: "10.26.1",
    node: "24.22.1",
    channel: "viewstate-next-pilot",
  });
});
test("iOS has its own OTA runtime, build identity and distribution profiles", () => {
  const output = configure({ config });
  assert.equal(output.ios.bundleIdentifier, "com.midovido80.viewstateapp");
  assert.equal(output.ios.runtimeVersion, "viewstate-next-ios-1");
  assert.notEqual(output.ios.runtimeVersion, output.runtimeVersion);
  assert.equal(builds["ios-preview"].channel, "viewstate-ios-pilot");
  assert.notEqual(builds["ios-preview"].channel, builds.internal.channel);
  assert.equal(builds["ios-production"].distribution, "store");
  assert.equal(builds["ios-simulator"].ios.simulator, true);
  assert.ok(
    output.ios.infoPlist.LSApplicationQueriesSchemes.includes("whatsapp"),
  );
  assert.ok(
    output.ios.infoPlist.LSApplicationQueriesSchemes.includes("comgooglemaps"),
  );
});
