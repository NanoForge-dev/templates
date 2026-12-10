// Tests of the repository check: `node --test scripts/check.test.ts`.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, test } from "node:test";

import { MANIFEST, NAME, blockErrors, check, fileError, gitEnv, pathError } from "./check.ts";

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
    `templates/default: not listed in ${MANIFEST}`,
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
    `${MANIFEST}: templates[2]: "name" must match ${NAME}`,
    `${MANIFEST}: templates[3]: "name" must match ${NAME}`,
    `${MANIFEST}: templates[4]: "name" must match ${NAME}`,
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

test("names the editor refuses are refused: . and .. and over 100 characters", () => {
  const files = {
    ...valid,
    [MANIFEST]: manifest([
      { name: "default", path: "templates/default" },
      { name: ".", path: "templates/default" },
      { name: "..", path: "templates/default" },
      { name: "a".repeat(101), path: "templates/default" },
      { name: "b".repeat(100), path: "templates/default" },
      { name: "...", path: "templates/default" },
    ]),
  };
  assert.deepEqual(check(repo(files)), [
    `${MANIFEST}: templates[1]: "name" must match ${NAME}`,
    `${MANIFEST}: templates[2]: "name" must match ${NAME}`,
    `${MANIFEST}: templates[3]: "name" must match ${NAME}`,
  ]);
});

test("a folder under templates/ that the manifest doesn't list is refused", () => {
  const root = repo({
    ...valid,
    "templates/extra/README.md": "",
    "templates/extra/sub/a.md": "",
    "templates/loose.md": "",
  });
  assert.deepEqual(check(root), [
    `templates/extra: not listed in ${MANIFEST}`,
    `templates/loose.md: not listed in ${MANIFEST}`,
  ]);
});

test("in a git checkout, only the files git would archive are checked", () => {
  const files = {
    ...valid,
    ".gitignore": "out\n",
    "templates/default/out/main.ts": "",
    "templates/other/out/x.md": "",
  };
  const plain = repo(files);
  assert.deepEqual(check(plain), [
    "templates/default/out/main.ts: a tool reads it as code or config: add .template",
    `templates/other: not listed in ${MANIFEST}`,
  ]);
  const git = repo(files);
  execFileSync("git", ["init", "-q"], { cwd: git, env: gitEnv() });
  assert.deepEqual(check(git), []);
});

test("blockErrors allows the CLI variables, helpers and the block's own locals", () => {
  for (const text of [
    "<%= dasherize(name) %>",
    '<% if (language === "ts") { %>a<% } else { %>b<% } %>',
    '<% var id = dasherize(name).split("-").filter(Boolean).join("-"); %><%= id %>',
    '<%= packageManager === "npm" ? "npm exec --no -- nf" : "pnpm exec nf" %>',
    "<% if (strict && !server && !docker && editor && agents) { %><%= dot %><% } %>",
    '<%= "process.env require(fs)" %>',
    "<%# a comment: process, require, /* */ and ` are not code %>",
    "<%- dasherize(name) %>",
  ])
    assert.deepEqual(blockErrors(text), [], text);
});

test("blockErrors refuses code that reaches the environment, files or modules", () => {
  assert.deepEqual(blockErrors("<%= process.env.HOME %>"), ['"process" is not allowed']);
  assert.deepEqual(blockErrors('<% require("fs") %>'), ['"require" is not allowed']);
  assert.deepEqual(blockErrors('<% import("node:fs") %>'), ['"import" is not allowed']);
  assert.deepEqual(blockErrors("<%= globalThis.fetch %>"), ['"globalThis" is not allowed']);
  assert.deepEqual(blockErrors("<%= this %>"), ['"this" is not allowed']);
  assert.deepEqual(blockErrors('<%= name.constructor.constructor("x")() %>'), [
    '".constructor" is not allowed',
  ]);
  assert.deepEqual(blockErrors('<%= name["constructor"] %>'), ['"[" is not allowed']);
  assert.deepEqual(blockErrors("<%= `${process}` %>"), [
    '"`" is not allowed',
    '"$" is not allowed',
    '"process" is not allowed',
  ]);
});

test("a template file with a refused block is reported with its path", () => {
  const root = repo({ ...valid, "templates/default/a.md.template": "<%= process.env.X %>\n" });
  assert.deepEqual(check(root), ['templates/default/a.md.template: "process" is not allowed']);
});

test("blockErrors refuses the known ways around its rules", () => {
  for (const text of [
    '<%= /"/.source + process.version + /"/.source %>',
    '<%= `"${process.version}"` %>',
    '<% /* " */ __p += process.version; /* " */ %>',
    '<% var F; ({ "constructor": F } = dasherize); %><%= F("return process.version")() %>',
    '<% var constructor; var x; ({constructor} = name.at); ({constructor: x} = constructor); %><%= x("return process")().version %>',
    "<% if (false) { let process = 1 } %><%= process.version %>",
    "<% if (false) { let globalThis = 1 } %><%= globalThis.process.version %>",
    "<% /* %><%%>*/ __p += process.version; %>",
    "<% var s = ` %>${process.version}<% `; %><%= s %>",
    "<% var name = 1; %>",
    "<% var { a } = obj; %>",
    "<% var $x = 1; %><%= $x %>",
    "<%= name.split.call %><% __t = 1 %>",
    "<%= (() => process)() %>",
  ])
    assert.notDeepEqual(blockErrors(text), [], text);
});

test("forbidden words are refused bare, after a dot and as a local", () => {
  for (const word of ["constructor", "prototype", "process", "globalThis", "require", "eval"])
    for (const text of [`<%= ${word} %>`, `<%= name.${word} %>`, `<% var ${word} = 1; %>`])
      assert.notDeepEqual(blockErrors(text), [], text);
  assert.notDeepEqual(blockErrors("<% let a = 1; %><%= a %>"), []);
  assert.notDeepEqual(blockErrors("<% const a = 1; %><%= a %>"), []);
});

test("git calls ignore the GIT_* variables of a hook", () => {
  // A hook in a linked worktree exports GIT_DIR: here it points at a decoy repository.
  const decoy = repo({});
  execFileSync("git", ["init", "-q"], { cwd: decoy, env: gitEnv() });
  const root = repo({ ...valid, "templates/default/main.ts": "" });
  const saved = process.env.GIT_DIR;
  process.env.GIT_DIR = join(decoy, ".git");
  try {
    execFileSync("git", ["init", "-q"], { cwd: root, env: gitEnv() });
    assert.ok(existsSync(join(root, ".git")), "git init made the temporary repository");
    writeFileSync(join(root, ".git/info/exclude"), "main.ts\n");
    assert.deepEqual(check(root), [], "listFiles read the temporary repository's excludes");
  } finally {
    if (saved === undefined) delete process.env.GIT_DIR;
    else process.env.GIT_DIR = saved;
  }
});

test("the repository's .gitignore never ignores a template file", () => {
  for (const path of ["templates/x/out/a", "templates/x/src/logs/a", "templates/x/dist/a.log"]) {
    const { status } = spawnSync("git", ["check-ignore", "-q", "--no-index", path], {
      cwd: ROOT,
      env: gitEnv(),
    });
    assert.equal(status, 1, path);
  }
});

test("blockErrors refuses line continuations, stray quotes and blocks joined by Angular", () => {
  for (const text of [
    '<%= "\\\n" + process.version + "" %>',
    '<%= "\\\r\n" + process.version + "" %>',
    '<%= "\\ " + process.version + "" %>',
    '<%= "\\ " + process.version + "" %>',
    "<%= 'it\\'s' + \" %>",
    '<% var F; ({ "constructor": F } %><% = dasherize); %><%= F("return process.version")() %>',
  ])
    assert.notDeepEqual(blockErrors(text), [], JSON.stringify(text));
});

test("blockErrors refuses arrows, __ properties and non-ASCII names", () => {
  for (const text of [
    '<%= name.split("-").filter(name => name) %>',
    '<%= name.__lookupGetter__("__proto__") %>',
    "<% ñ = name; %>",
    "<%= name.ñ %>",
  ])
    assert.notDeepEqual(blockErrors(text), [], text);
  assert.deepEqual(blockErrors('<%= "ñ" + name %>'), []);
});
