const test = require("node:test");
const assert = require("node:assert/strict");
const config = require("../app.json").expo;
const configure = require("../app.config.js");

test("normal builds keep microphone blocked and preserve their package and update channel", () => {
  const previous = process.env.EXPO_PUBLIC_VOICE_EXPERIMENT;
  delete process.env.EXPO_PUBLIC_VOICE_EXPERIMENT;
  try {
    const output = configure({ config });
    assert.equal(output.android.package, config.android.package);
    assert.equal(output.runtimeVersion, config.runtimeVersion);
    assert.ok(
      output.android.blockedPermissions.includes(
        "android.permission.RECORD_AUDIO",
      ),
    );
    assert.equal(
      output.plugins.some(
        (plugin) =>
          Array.isArray(plugin) && plugin[0] === "expo-speech-recognition",
      ),
      false,
    );
  } finally {
    if (previous !== undefined)
      process.env.EXPO_PUBLIC_VOICE_EXPERIMENT = previous;
  }
});

test("voice experiments have a distinct package, no OTA updates and foreground microphone access only", () => {
  const previous = process.env.EXPO_PUBLIC_VOICE_EXPERIMENT;
  process.env.EXPO_PUBLIC_VOICE_EXPERIMENT = "1";
  try {
    const output = configure({ config });
    assert.notEqual(output.android.package, config.android.package);
    assert.notEqual(output.runtimeVersion, config.runtimeVersion);
    assert.equal(output.updates.enabled, false);
    const picker = output.plugins.find(
      (plugin) => Array.isArray(plugin) && plugin[0] === "expo-image-picker",
    );
    assert.equal(typeof picker[1].microphonePermission, "string");
    assert.equal(picker[1].cameraPermission, false);
    assert.ok(
      !output.android.blockedPermissions.includes(
        "android.permission.RECORD_AUDIO",
      ),
    );
    assert.ok(
      output.android.blockedPermissions.includes(
        "android.permission.FOREGROUND_SERVICE_MICROPHONE",
      ),
    );
  } finally {
    if (previous === undefined) delete process.env.EXPO_PUBLIC_VOICE_EXPERIMENT;
    else process.env.EXPO_PUBLIC_VOICE_EXPERIMENT = previous;
  }
});
