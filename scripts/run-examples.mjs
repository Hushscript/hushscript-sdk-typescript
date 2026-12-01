// Runs every file in examples/ against the conformance mock this container shares a network with.
// Each example gets a fresh mock scenario, a sample recording and the arguments it documents.
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  createWriteStream,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";

const baseUrl = process.env["HUSHSCRIPT_BASE_URL"] ?? "http://127.0.0.1:4010";
// A made-up token: the mock accepts any bearer that starts with "hsr".
const token = `hsr1:eu:pat.${"0".repeat(32)}.${"0".repeat(64)}`;
const work = mkdtempSync(join(tmpdir(), "examples-"));

/** @param {string} path @param {unknown} [body] */
async function mock(path, body) {
  const response = await fetch(`${baseUrl}${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`${path} answered ${String(response.status)}`);
  return response;
}

let failed = false;
try {
  mkdirSync(join(work, "recordings"), { recursive: true });
  const sample = join(work, "sample.mp3");
  const download = await mock("/__files/fixtures/media/cbr-20s.mp3");
  if (download.body === null) throw new Error("the sample recording came back without a body");
  await pipeline(
    Readable.fromWeb(/** @type {import("node:stream/web").ReadableStream} */ (download.body)),
    createWriteStream(sample, { flags: "wx" }),
  );
  copyFileSync(sample, join(work, "recordings", "one.mp3"));
  copyFileSync(sample, join(work, "recordings", "two.mp3"));

  /**
   * What each example is run with: the arguments it documents.
   * @type {Record<string, string[]>}
   */
  const args = {
    "transcribe.ts": [sample],
    "export-srt.ts": [sample, join(work, "meeting.srt")],
    "batch-folder.ts": [join(work, "recordings"), join(work, "transcripts")],
    "buy.ts": ["300min", "--yes"],
    "agent-signup.ts": ["2026-10-01", join(work, "agent-token")],
  };

  for (const file of readdirSync("examples")
    .filter((name) => name.endsWith(".ts"))
    .sort()) {
    await mock("/__scenario", {
      mock: { account: { balance_seconds: 360_000 }, completeState: "done" },
    });
    console.log(`== ${file}`);
    const run = spawnSync(
      process.execPath,
      [
        "--disable-warning=ExperimentalWarning",
        "--import",
        "./scripts/examples-register.mjs",
        join("examples", file),
        ...(args[file] ?? []),
      ],
      {
        stdio: "inherit",
        timeout: 120_000,
        env: { ...process.env, HUSHSCRIPT_BASE_URL: baseUrl, HUSHSCRIPT_TOKEN: token },
      },
    );
    if (run.status !== 0) {
      console.log(`FAILED ${file} (exit ${String(run.status)})`);
      failed = true;
    }
  }
  /**
   * The error slug the mock answers the purchase with (its status comes from the catalog), and whether
   * buy.ts must say the card may have been charged. Only an answer decided from the request alone, or
   * after the completed-purchase replay (402), proves nothing was charged; a 401, a 429, a 409,
   * and any 403 except 4021/4023 do not.
   * @type {[string, boolean][]}
   */
  const purchaseFailures = [
    ["bad_request", false],
    ["insufficient_balance", false],
    ["account_suspended", true],
    ["pat_purchase_requires_app", false],
    ["pat_purchase_requires_authentication", false],
    ["not_found", false],
    ["unknown_pack", false],
    ["unauthorized", true],
    ["rate_limited", true],
    ["wrong_state", true],
  ];
  for (const [slug, mayHaveCharged] of purchaseFailures) {
    await mock("/__scenario", {
      mock: { account: { balance_seconds: 360_000 }, purchase: [{ error: slug }] },
    });
    console.log(`== buy.ts when the purchase fails with ${slug}`);
    const run = spawnSync(
      process.execPath,
      [
        "--disable-warning=ExperimentalWarning",
        "--import",
        "./scripts/examples-register.mjs",
        join("examples", "buy.ts"),
        ...(args["buy.ts"] ?? []),
      ],
      {
        encoding: "utf8",
        stdio: ["inherit", "pipe", "inherit"],
        timeout: 120_000,
        env: { ...process.env, HUSHSCRIPT_BASE_URL: baseUrl, HUSHSCRIPT_TOKEN: token },
      },
    );
    console.log(run.stdout);
    const said = run.stdout.includes("The card may have been charged. Retry with: --key ");
    if (run.status !== 1 || said !== mayHaveCharged) {
      console.log(
        `FAILED buy.ts after ${slug}: exit ${String(run.status)}, ${said ? "said" : "did not say"} the card may have been charged`,
      );
      failed = true;
    }
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
process.exitCode = failed ? 1 : 0;
