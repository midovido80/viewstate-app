import { createHash } from "node:crypto";
import {
  readdir,
  readFile,
  mkdir,
  writeFile,
  copyFile,
} from "node:fs/promises";
import path from "node:path";

// Supabase publishable keys identify the public client; never accept server keys.
export function publicAccountConfig(env) {
  const url = env.EXPO_PUBLIC_SUPABASE_URL;
  const key = env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw Error("PUBLIC_WEB_ACCOUNT_CONFIGURATION_REQUIRED");
  const parsed = new URL(url);
  if (
    parsed.protocol !== "https:" ||
    parsed.username ||
    parsed.password ||
    parsed.pathname !== "/" ||
    parsed.search ||
    parsed.hash ||
    !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)
  )
    throw Error("PUBLIC_WEB_ACCOUNT_CONFIGURATION_INVALID");
  return {
    url,
    key,
    fingerprint: createHash("sha256")
      .update(url + "\0" + key)
      .digest("hex"),
  };
}

async function filesIn(root, prefix = "") {
  const files = [];
  for (const entry of await readdir(path.join(root, prefix), {
    withFileTypes: true,
  })) {
    const name = path.posix.join(prefix, entry.name);
    if (entry.isDirectory()) files.push(...(await filesIn(root, name)));
    else if (entry.isFile()) files.push(name);
    else throw Error("PUBLIC_WEB_SPECIAL_FILE");
  }
  return files.sort();
}

export async function preparePublicWeb({
  input,
  output,
  commit,
  branch,
  sourceHash,
  config,
}) {
  const proof = JSON.parse(
    await readFile(path.join(input, "preview-source.json"), "utf8"),
  );
  if (
    proof.commit !== commit ||
    proof.branch !== branch ||
    proof.sourceHash !== sourceHash ||
    proof.workingTree
  )
    throw Error("PUBLIC_WEB_STALE_EXPORT");
  if (proof.publicAccountConfigHash !== config.fingerprint)
    throw Error("PUBLIC_WEB_ACCOUNT_BUILD_MISMATCH");
  const names = await filesIn(input);
  const entry = names.find((name) =>
    /^_expo\/static\/js\/web\/entry-.*\.js$/.test(name),
  );
  const bundle = entry ? await readFile(path.join(input, entry), "utf8") : "";
  if (!bundle.includes(config.url) || !bundle.includes(config.key))
    throw Error("PUBLIC_WEB_ACCOUNT_NOT_IN_BUNDLE");
  await mkdir(output, { recursive: true });
  if ((await readdir(output)).length)
    throw Error("PUBLIC_WEB_OUTPUT_NOT_EMPTY");

  // Cloudflare static assets do not serve dot-directory paths such as .pnpm.
  // Normalize only generated asset URLs; source code and business data stay intact.
  const mapping = new Map();
  for (const name of names.filter((name) => name.startsWith("assets/"))) {
    const hash = createHash("sha256")
      .update(await readFile(path.join(input, name)))
      .digest("hex");
    mapping.set(name, `assets/${hash}${path.extname(name).toLowerCase()}`);
  }
  for (const name of names) {
    if (name === "preview-source.json") continue;
    const target = mapping.get(name) ?? name;
    await mkdir(path.dirname(path.join(output, target)), { recursive: true });
    if (/\.(?:js|css|html|json|map)$/.test(name)) {
      let text = await readFile(path.join(input, name), "utf8");
      for (const [original, replacement] of mapping) {
        text = text.replaceAll(original, replacement);
        const encoded = original.split("/").map(encodeURIComponent).join("/");
        if (encoded !== original) text = text.replaceAll(encoded, replacement);
      }
      await writeFile(path.join(output, target), text);
    } else await copyFile(path.join(input, name), path.join(output, target));
  }
  const hashes = {};
  for (const name of await filesIn(output))
    hashes[name] = createHash("sha256")
      .update(await readFile(path.join(output, name)))
      .digest("hex");
  const assetManifestHash = createHash("sha256")
    .update(JSON.stringify(hashes))
    .digest("hex");
  const publishedProof = {
    repository: "midovido80/viewstate-app",
    branch,
    commit,
    sourceHash,
    builtAt: proof.builtAt,
    workingTree: false,
    immutableSnapshot: true,
    publicAccountConfigHash: config.fingerprint,
    accountConfigured: true,
    packaging: "flat-assets-v1",
    assetManifestHash,
  };
  await writeFile(
    path.join(output, "asset-manifest.json"),
    JSON.stringify(hashes, null, 2),
  );
  await writeFile(
    path.join(output, "preview-source.json"),
    JSON.stringify(publishedProof, null, 2),
  );
  await mkdir(path.join(output, "__source"));
  const json = JSON.stringify(publishedProof, null, 2)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;");
  await writeFile(
    path.join(output, "__source/index.html"),
    `<!doctype html><meta charset="utf-8"><title>ViewState source proof</title><pre>${json}</pre>`,
  );
  return {
    proof: publishedProof,
    assets: mapping.size,
    static: {
      directory: "dist",
      not_found_handling: "single-page-application",
    },
  };
}
