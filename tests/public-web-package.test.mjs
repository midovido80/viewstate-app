import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  writeFile,
  readFile,
  rm,
  readdir,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  publicAccountConfig,
  preparePublicWeb,
} from "../scripts/public-web-package.mjs";

const config = publicAccountConfig({
  EXPO_PUBLIC_SUPABASE_URL: "https://fixture.supabase.co",
  EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_fixture",
});
const source = {
  commit: "a".repeat(40),
  branch: "codex/latest-pilot-2026-11-23",
  sourceHash: "b".repeat(64),
};

test("public packaging rejects missing/secret account credentials", () => {
  assert.throws(() => publicAccountConfig({}), /CONFIGURATION_REQUIRED/);
  assert.throws(
    () =>
      publicAccountConfig({
        EXPO_PUBLIC_SUPABASE_URL: config.url,
        EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: "sb_secret_not_for_browsers",
      }),
    /CONFIGURATION_INVALID/,
  );
});

test("public packaging serves normalized font bytes, rewrites URLs and binds the export to source/configuration", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "viewstate-public-web-"));
  const input = path.join(root, "input"),
    output = path.join(root, "output");
  const font =
    "assets/__node_modules/.pnpm/vector+icons/node_modules/icons/font.abc.ttf";
  try {
    await mkdir(path.dirname(path.join(input, font)), { recursive: true });
    await mkdir(path.join(input, "_expo/static/js/web"), { recursive: true });
    await writeFile(path.join(input, font), Buffer.from([0, 1, 0, 0, 9, 8, 7]));
    await writeFile(
      path.join(input, "index.html"),
      '<script src="/_expo/static/js/web/entry-abc.js"></script>',
    );
    await writeFile(
      path.join(input, "_expo/static/js/web/entry-abc.js"),
      JSON.stringify([config.url, config.key, "/" + font]),
    );
    const proof = {
      ...source,
      workingTree: false,
      builtAt: "2026-12-30T00:00:00Z",
      publicAccountConfigHash: config.fingerprint,
      root: "PRIVATE_LOCAL_PATH",
    };
    await writeFile(
      path.join(input, "preview-source.json"),
      JSON.stringify({ ...proof, commit: "c".repeat(40) }),
    );
    await assert.rejects(
      preparePublicWeb({ input, output, ...source, config }),
      /STALE_EXPORT/,
    );
    await writeFile(
      path.join(input, "preview-source.json"),
      JSON.stringify({ ...proof, publicAccountConfigHash: "wrong" }),
    );
    await assert.rejects(
      preparePublicWeb({ input, output, ...source, config }),
      /BUILD_MISMATCH/,
    );
    await writeFile(
      path.join(input, "preview-source.json"),
      JSON.stringify(proof),
    );
    await writeFile(
      path.join(input, "_expo/static/js/web/entry-abc.js"),
      "STALE_UNCONFIGURED_BUNDLE",
    );
    await assert.rejects(
      preparePublicWeb({ input, output, ...source, config }),
      /ACCOUNT_NOT_IN_BUNDLE/,
    );
    await writeFile(
      path.join(input, "_expo/static/js/web/entry-abc.js"),
      JSON.stringify([config.url, config.key, "/" + font]),
    );
    const result = await preparePublicWeb({ input, output, ...source, config });
    const normalized = (await readdir(path.join(output, "assets")))[0];
    assert.match(normalized, /^[a-f0-9]{64}\.ttf$/);
    assert.deepEqual(
      await readFile(path.join(output, "assets", normalized)),
      Buffer.from([0, 1, 0, 0, 9, 8, 7]),
    );
    const bundle = await readFile(
      path.join(output, "_expo/static/js/web/entry-abc.js"),
      "utf8",
    );
    assert.ok(bundle.includes("/assets/" + normalized));
    assert.ok(!bundle.includes(".pnpm"));
    assert.equal(result.static.not_found_handling, "single-page-application");
    const published = await readFile(
      path.join(output, "preview-source.json"),
      "utf8",
    );
    assert.ok(!published.includes("PRIVATE_LOCAL_PATH"));
    assert.ok(!published.includes(config.key));
    assert.equal(JSON.parse(published).commit, source.commit);
    await assert.rejects(
      preparePublicWeb({ input, output, ...source, config }),
      /OUTPUT_NOT_EMPTY/,
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
