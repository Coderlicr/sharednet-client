import assert from "node:assert/strict";
import test from "node:test";
import { answerOf, quoted } from "./challenges-hand-in.mjs";

const link = (filename) => `https://api.github.com/repos/someone/sharednet-client/contents/${filename}?ref=0123abcd`;
const added = (filename) => ({ filename, status: "added", contents_url: link(filename) });

test("a hand-in adds one file where an answer goes", () => {
  assert.deepEqual(answerOf([added("challenges/P-035/0123456789ab/points.txt")]), { path: "challenges/P-035/0123456789ab/points.txt", link: link("challenges/P-035/0123456789ab/points.txt"), problem: "P-035", prefix: "0123456789ab", name: "points.txt" });
});

test("anything else is not a hand-in", () => {
  for (const files of [
    [],
    [added("challenges/P-035/0123456789ab/points.txt"), added("challenges/P-035/0123456789ab/notes.md")],
    [added("challenges/P-035/0123456789ab/points.txt"), { filename: ".github/workflows/challenges-hand-in.yml", status: "modified" }],
    [{ filename: "challenges/P-035/0123456789ab/points.txt", status: "modified" }],
    [added("challenges/P-035/0123456789AB/points.txt")],
    [added("challenges/P-035/0123456789a/points.txt")],
    [added("challenges/P-35/0123456789ab/points.txt")],
    [added("challenges/P-035/0123456789ab/../points.txt")],
    [added("challenges/P-035/0123456789ab/.hidden")],
    [added("challenges/README.md")],
    // The bytes are read only from GitHub's API.
    [{ ...added("challenges/P-035/0123456789ab/points.txt"), contents_url: "https://evil.example/points.txt" }],
    [{ ...added("challenges/P-035/0123456789ab/points.txt"), contents_url: undefined }],
  ]) {
    assert.equal(answerOf(files), null, JSON.stringify(files));
  }
});

test("what the judge printed is quoted so nothing in it leaves the block", () => {
  const block = quoted("a\n```\n@someone hi\nscore: 0/1\n", 3);
  assert.equal(block, "```text\n'''\n@someone hi\nscore: 0/1\n```");
});
