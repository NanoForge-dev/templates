// Tests of the repository check: `node --test scripts/check.test.ts`.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, test } from "node:test";

import { MANIFEST, check, fileError, pathError } from "./check.ts";

const ROOT = join(import.meta.dirname, "..");
const roots: string[] = [];

/** A repository in a temporary folder: `files` maps each path to its content. */
const repo = (files: Record<string, string>): string => {
  const root = mkdtempSync(join(tmpdir(), "templates-check-"));
  roots.push(root);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
};

const manifest = (templates: unknown, type: unknown = "template") =>
  JSON.stringify({ type, templates });

const valid = {
  [MANIFEST]: manifest([{ name: "default", path: "templates/default" }]),
  "templates/default/package.json.template": '{ "name": "<%= dasherize(name) %>" }\n',
};

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

test("the repository passes", () => {
  assert.deepEqual(check(ROOT), []);
});

test("a minimal template repository passes", () => {
  assert.deepEqual(check(repo(valid)), []);
});

test("the manifest must exist and be valid JSON", () => {
  assert.deepEqual(check(repo({})), [`${MANIFEST}: missing`]);
  assert.match(check(repo({ [MANIFEST]: "{" }))[0] ?? "", /not valid JSON/);
});

test("the manifest must be a template manifest with a list", () => {
  assert.deepEqual(check(repo({ ...valid, [MANIFEST]: manifest([], "package") })), [
    `${MANIFEST}: "type" must be "template"`,
    `${MANIFEST}: no template named "default" (the one nf new -t org/repo uses)`,
  ]);
  assert.deepEqual(check(repo({ [MANIFEST]: manifest("templates/default") })), [
    `${MANIFEST}: "templates" must be a list`,
  ]);
  assert.deepEqual(check(repo({ [MANIFEST]: "null" })), [
    `${MANIFEST}: "type" must be "template"`,
    `${MANIFEST}: "templates" must be a list`,
  ]);
});

test("a default template is required", () => {
  const files = { ...valid, [MANIFEST]: manifest([{ name: "other", path: "templates/default" }]) };
  assert.deepEqual(check(repo(files)), [
    `${MANIFEST}: no template named "default" (the one nf new -t org/repo uses)`,
  ]);
});

test("names are unique and plain", () => {
  const files = {
    ...valid,
    [MANIFEST]: manifest([
      { name: "default", path: "templates/default" },
      { name: "default", path: "templates/default" },
      { name: "a/b", path: "templates/default" },
      { name: 3, path: "templates/default" },
      { path: "templates/default" },
    ]),
  };
  assert.deepEqual(check(repo(files)), [
    `${MANIFEST}: templates[1]: "default" is listed twice`,
    `${MANIFEST}: templates[2]: "name" must match /^[\\w.-]+$/`,
    `${MANIFEST}: templates[3]: "name" must match /^[\\w.-]+$/`,
    `${MANIFEST}: templates[4]: "name" must match /^[\\w.-]+$/`,
  ]);
});

test("pathError refuses paths that leave, wander or point at the root", () => {
  for (const path of ["/abs", "..", "../x", "C:/x", "c:x", "a\\b"])
    assert.equal(pathError(path), "leaves the repository", path);
  for (const path of ["", "./templates/default", "templates//default", "a/../b", "templates/"])
    assert.equal(pathError(path), "is not normalized", path);
  assert.equal(pathError("."), "is the whole repository");
  assert.equal(pathError(".git/hooks"), "is in .git");
  assert.equal(pathError("templates/.git"), "is in .git");
  assert.equal(pathError("templates/default"), undefined);
  assert.equal(pathError("default"), undefined);
});

test("a path must be a string and a folder with a file", () => {
  const files = {
    ...valid,
    [MANIFEST]: manifest([
      { name: "default", path: "templates/default" },
      { name: "number", path: 1 },
      { name: "out", path: "../elsewhere" },
      { name: "missing", path: "templates/missing" },
      { name: "file", path: "templates/default/package.json.template" },
      { name: "empty", path: "templates/empty" },
    ]),
  };
  const root = repo(files);
  mkdirSync(join(root, "templates/empty/sub"), { recursive: true });
  assert.deepEqual(check(root), [
    `${MANIFEST}: templates[1]: "path" must be a string`,
    `${MANIFEST}: templates[2]: "../elsewhere" leaves the repository`,
    `${MANIFEST}: templates[3]: "templates/missing" is not a folder`,
    `${MANIFEST}: templates[4]: "templates/default/package.json.template" is not a folder`,
    "templates/empty: holds no file",
  ]);
});

test("fileError refuses dot files and files a tool would read", () => {
  for (const path of [".gitignore", ".vscode/settings.json", "src/.env", ".npmrc.template"])
    assert.match(fileError(path) ?? "", /dot file/, path);
  for (const path of [
    "package.json",
    "tsconfig.json",
    "src/main.ts",
    "src/types.d.ts",
    "src/main.js",
    "vite.config.mts",
    "eslint.config.cjs",
    "src/app.tsx",
    "pnpm-workspace.yaml",
    "docker-compose.yml",
    "bunfig.toml",
  ])
    assert.match(fileError(path) ?? "", /add \.template/, path);
  for (const path of [
    "package.json.template",
    "src/main.__language__.template",
    "__dot__gitignore",
    "assets/__dot__gitkeep",
    "README.md",
    "CLAUDE.md",
    "assets/logo.png",
    "Dockerfile",
  ])
    assert.equal(fileError(path), undefined, path);
});

test("stray files of a template are reported with their path", () => {
  const root = repo({
    ...valid,
    "templates/default/src/main.ts": "",
    "templates/default/.gitignore": "",
  });
  assert.deepEqual(check(root).toSorted(), [
    "templates/default/.gitignore: a dot file or folder: name it __dot__<name>",
    "templates/default/src/main.ts: a tool reads it as code or config: add .template",
  ]);
});

test("symlinks are refused anywhere in the repository", () => {
  const root = repo(valid);
  symlinkSync("package.json.template", join(root, "templates/default/link.template"));
  assert.deepEqual(check(root), ["templates/default/link.template: a symlink"]);
});

test("the repository stays under the file and size limits", () => {
  const root = repo({ ...valid, "README.md": "x".repeat(100) });
  assert.deepEqual(check(root, { files: 1, bytes: 1_000 }), [
    "the repository holds 3 files, over 1",
  ]);
  assert.match(check(root, { files: 10, bytes: 100 })[0] ?? "", /^the repository weighs \d+ bytes/);
});

test("node_modules and .git are not counted", () => {
  const root = repo({ ...valid, "node_modules/a/index.js": "", ".git/HEAD": "" });
  assert.deepEqual(check(root, { files: 2, bytes: 1_000 }), []);
});
