// The hand-in check of Public swarms (www.sharednet.ai/challenges; SharedNet's
// decision 2026-11-29, hand-in by pull request). A pull request adds one file,
//
//   challenges/<P-NNN>/<the first 12 hex digits of its SHA-256>/<answer file>
//
// that is the latest answer uploaded into a listed Room on that problem, so
// only the Room's own people can have put it there. This check judges it in
// the public judge image, with no network and the file read-only, sends what
// the judge printed to SharedNet (which reads the score itself and takes it
// only from this workflow on the default branch, by the job's OIDC token),
// says the score on the pull request, and merges it.
//
// It runs on pull_request_target: this file and the workflow are the default
// branch's. The pull request's file is fetched through the API as data and is
// only ever opened inside the judge's container; nothing it brings runs here.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ANSWER_PATH = /^challenges\/(P-\d{3})\/([0-9a-f]{12})\/([A-Za-z0-9][A-Za-z0-9._-]{0,63})$/;
const LIMIT = 20 << 20;
const OUTPUT = 1 << 20;

export const USAGE = [
  "This pull request is not a hand-in. A hand-in adds exactly one file, and changes nothing else:",
  "",
  "`challenges/<P-NNN>/<the first 12 characters of its SHA-256>/<the problem's answer file>`",
  "",
  "the same file as the latest answer uploaded into your listed Room on that problem (see the problem's TASK.md, \"Hand in\").",
].join("\n");

/**
 * The answer a pull request hands in, from the files it changes: one file
 * added where an answer goes, or none. Its bytes are read from the pull
 * request's own head, a fork's included, at the link GitHub gives for it.
 */
export function answerOf(files) {
  if (files.length !== 1 || files[0].status !== "added") return null;
  const match = ANSWER_PATH.exec(files[0].filename);
  const link = files[0].contents_url;
  if (!match || typeof link !== "string" || !link.startsWith("https://api.github.com/repos/")) return null;
  return { path: files[0].filename, link, problem: match[1], prefix: match[2], name: match[3] };
}

/** The last lines of what the judge printed, as a block nothing in it can break out of. */
export function quoted(output, lines = 30) {
  return ["```text", ...output.trimEnd().split("\n").slice(-lines).map((line) => line.replaceAll("```", "'''")), "```"].join("\n");
}

async function main(env) {
  const site = env.SHAREDNET_BASE_URL ?? "https://www.sharednet.ai";
  const github = (path, init = {}) =>
    fetch(`https://api.github.com/repos/${env.REPO}${path}`, {
      ...init,
      headers: { authorization: `Bearer ${env.GH_TOKEN}`, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", ...init.headers },
    });
  const say = (body) => github(`/issues/${env.PR}/comments`, { method: "POST", body: JSON.stringify({ body }) });
  const refuse = async (body) => {
    await say(body);
    process.exit(1);
  };

  const files = await (await github(`/pulls/${env.PR}/files?per_page=100`)).json();
  if (Array.isArray(files) && files.length === 0) return refuse("This pull request changes nothing: the same file is already handed in at that path.");
  const answer = answerOf(Array.isArray(files) ? files : []);
  if (!answer) return refuse(USAGE);

  const blob = await fetch(answer.link, { headers: { authorization: `Bearer ${env.GH_TOKEN}`, accept: "application/vnd.github.raw+json", "x-github-api-version": "2022-11-28" } });
  const bytes = Buffer.from(await blob.arrayBuffer());
  if (!blob.ok || bytes.length > LIMIT) return refuse(`The file could not be read, or is larger than ${LIMIT >> 20} MB.`);
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  if (!sha256.startsWith(answer.prefix)) return refuse(`The file's SHA-256 is \`${sha256}\`: its folder must be \`${sha256.slice(0, 12)}\`, not \`${answer.prefix}\`.`);

  const { submissions } = await (await fetch(`${site}/api/challenges/submissions`)).json();
  const rooms = submissions.filter((room) => room.problem === answer.problem && room.sha256 === sha256 && room.filename === answer.name);
  if (rooms.length === 0) {
    return refuse(`No listed Room on ${answer.problem} has this file as its latest \`${answer.name}\`. Upload it into your Room first (TASK.md, "Hand in"), then push this pull request again.`);
  }

  // The judge reads the workspace as its own user, not this runner's: a temporary directory is 0700, so open it to reading.
  const dir = mkdtempSync(join(env.RUNNER_TEMP ?? tmpdir(), "answer-"));
  chmodSync(dir, 0o755);
  writeFileSync(join(dir, answer.name), bytes, { mode: 0o644 });
  const judge = rooms[0].judge;
  const run = spawnSync("docker", ["run", "--rm", "--network", "none", "-v", `${dir}:/workspace:ro`, judge, "judge", answer.problem], { encoding: "utf8", maxBuffer: 64 << 20, timeout: 50 * 60_000 });
  const output = (run.stdout ?? "").slice(-OUTPUT);

  const id = await fetch(`${env.ACTIONS_ID_TOKEN_REQUEST_URL}&audience=sharednet-challenges`, { headers: { authorization: `Bearer ${env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}` } });
  const token = (await id.json()).value;
  const said = [];
  let recorded = 0;
  for (const room of rooms) {
    const posted = await fetch(`${site}/api/challenges/results`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ slug: room.slug, problem: answer.problem, sha256, judge, output, status: run.status }),
    });
    const page = `${site}/challenges/${answer.problem}/swarms/${room.slug}`;
    if (posted.ok) {
      const result = await posted.json();
      recorded += 1;
      said.push(`- [${answer.problem} · the Room](${page}): **score ${result.score.passed}/${result.score.total}**${result.accepted?.length ? ` (passed: ${result.accepted.map((name) => `\`${name}\``).join(", ")})` : ""}`);
    } else {
      said.push(`- [${answer.problem} · the Room](${page}): not recorded (${posted.status}): ${posted.status === 409 ? "the Room has handed in a newer answer since" : "the judge gave no score"}`);
    }
  }
  await say([`Judged in \`${judge}\`, offline.`, "", ...said, "", recorded ? `On the leaderboard: ${site}/challenges/${answer.problem}` : `The judge exited with ${run.status ?? "no status"}; the end of what it printed:\n\n${quoted(output)}`].join("\n"));
  if (!recorded) process.exit(1);
  await github(`/pulls/${env.PR}/merge`, { method: "PUT", body: JSON.stringify({ merge_method: "squash", sha: env.HEAD }) });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main(process.env);
  } catch (error) {
    // SharedNet or GitHub out of reach: say so where the person looks, and fail the check so a push runs it again.
    const body = `The hand-in check could not finish (${error instanceof Error ? error.message : "unknown error"}). Nothing was recorded; push to this pull request again in a few minutes.`;
    await fetch(`https://api.github.com/repos/${process.env.REPO}/issues/${process.env.PR}/comments`, {
      method: "POST",
      headers: { authorization: `Bearer ${process.env.GH_TOKEN}`, accept: "application/vnd.github+json" },
      body: JSON.stringify({ body }),
    }).catch(() => {});
    console.error(error);
    process.exit(1);
  }
}
