import { execFileSync } from "node:child_process";
import path from "node:path";
import { assertPilotSource, repositoryRoot } from "./pilot-source.mjs";
import { fingerprintPreviewInputs } from "./preview-inputs.mjs";
import {
  preparePublicWeb,
  publicAccountConfig,
} from "./public-web-package.mjs";

const source = assertPilotSource();
const output = path.resolve(
  process.argv[2] ??
    path.join(repositoryRoot, ".local/public-web", source.head),
);
const localRoot = path.join(repositoryRoot, ".local");
const relative = path.relative(localRoot, output);
if (!relative || relative.startsWith("..") || path.isAbsolute(relative))
  throw Error("PUBLIC_WEB_OUTPUT_MUST_BE_LOCAL_STAGING");
const names = execFileSync(
  "git",
  ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
  { cwd: repositoryRoot },
)
  .toString()
  .split("\0")
  .filter(
    (name) =>
      name &&
      (name.startsWith("artifacts/mobile/") ||
        name.startsWith("lib/") ||
        ["package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml"].includes(
          name,
        )),
  )
  .sort();
const result = await preparePublicWeb({
  input: path.join(repositoryRoot, ".preview/pilot-web"),
  output,
  commit: source.head,
  branch: source.branch,
  sourceHash: await fingerprintPreviewInputs(repositoryRoot, names),
  config: publicAccountConfig(process.env),
});
// Metadata is public and contains only hashes, not environment values or tokens.
console.log(JSON.stringify({ output, ...result }, null, 2));
