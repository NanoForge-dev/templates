// Checks the template repository before `nf new -t` and the editor read it. `node scripts/check.ts [root]`
// - nanoforge.manifest.json: valid JSON, `"type": "template"`, a `default` template, unique names,
//   each path a normalized folder inside the repository (the rules of the CLI's `templateFolder`);
// - each template folder: holds a file, and no file a tool would read as code or config
//   (`main.ts`, `package.json`, `.gitignore`...): those end in `.template` or are `__dot__<name>`;
// - each `<% %>` block of a `.template` file: only the CLI's variables, Angular's string helpers
//   and the block's own locals (no `process`, `require`, `import`, `this`...);
// - every folder under `templates/` is listed in the manifest;
// - the repository: no symlink, and far under the CLI's archive limits.
// In a git checkout it reads the files `git ls-files` lists (what GitHub's archive holds), else the disk.
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, readFileSync, readdirSync } from "node:fs";
import { join, posix } from "node:path";

export const MANIFEST = "nanoforge.manifest.json";
/** The editor's `TemplateName`: one bad name makes it drop the whole list. */
export const NAME = /^(?!\.{1,2}$)[\w.-]{1,100}$/;
/** The CLI refuses an archive over 64 MiB or 20,000 files (the whole repository counts). */
export const LIMITS = { files: 2_000, bytes: 16 * 1024 * 1024 };

const SKIP = new Set([".git", "node_modules"]);
/** Extensions of files that TypeScript, ESLint, pnpm or another tool would pick up. */
const TOOL_FILE = /\.(?:[cm]?[jt]sx?|jsonc?|json5|ya?ml|toml)$/;

/** Files under `dir`, relative to it with `/` separators; symlinks are listed, not followed. */
export const walk = (dir: string, prefix = ""): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (SKIP.has(entry.name)) return [];
    const path = `${prefix}${entry.name}`;
    return entry.isDirectory() ? walk(join(dir, entry.name), `${path}/`) : [path];
  });

/**
 * The files of the repository at `root`, relative with `/` separators: in a git checkout the
 * tracked and the new files that `.gitignore` keeps (what GitHub's archive holds), else every file.
 */
export const listFiles = (root: string): string[] => {
  if (!existsSync(join(root, ".git"))) return walk(root);
  const args = ["ls-files", "-z", "--cached", "--others", "--exclude-standard"];
  let listed: string;
  try {
    listed = execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: "pipe" });
  } catch {
    return walk(root); // not a working git checkout: every file on disk, a stricter check
  }
  // Tracked files deleted from the disk are not archived.
  return listed
    .split("\0")
    .filter((file) => file && lstatSync(join(root, file), { throwIfNoEntry: false }));
};

// Names a `<% %>` block may use: the options of the CLI's template schematic, `dot`, Angular's
// `strings` helpers, and the syntax the templates need. Anything else (`process`, `require`,
// `import`, `this`, `globalThis`, `eval`...) could reach the machine of whoever runs `nf new`.
const ALLOWED = new Set([
  ...["name", "language", "strict", "packageManager", "server", "docker", "editor", "agents"],
  ...["dot", "decamelize", "dasherize", "camelize", "classify", "underscore", "capitalize"],
  ...["levenshtein", "var", "let", "const", "if", "else", "true", "false", "Boolean"],
]);
// Properties that lead to `Function` and so to any code.
const FORBIDDEN_PROPERTIES = new Set(["constructor", "prototype", "__proto__"]);
const STRING = /"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g;
const IDENTIFIER = /(\.\s*)?(?<![\w$])([A-Za-z_$][\w$]*)/g;

/** Why the `<% %>` blocks of a `.template` file's text are refused; empty when they are safe. */
export const blockErrors = (text: string): string[] => {
  const blocks = [...text.matchAll(/<%([\s\S]*?)%>/g)].map(([, code = ""]) =>
    code.replace(STRING, '""'),
  );
  const locals = new Set(
    blocks.flatMap((code) =>
      [...code.matchAll(/\b(?:var|let|const)\s+([A-Za-z_$][\w$]*)/g)].map(([, local]) => local),
    ),
  );
  const errors = new Set<string>();
  for (const code of blocks) {
    if (code.includes("[")) errors.add('"[" is not allowed');
    for (const [, property, word = ""] of code.matchAll(IDENTIFIER)) {
      if (property ? FORBIDDEN_PROPERTIES.has(word) : !ALLOWED.has(word) && !locals.has(word))
        errors.add(`"${property ? "." : ""}${word}" is not allowed`);
    }
  }
  return [...errors];
};

/** Why a manifest `path` is refused, or `undefined`. */
export const pathError = (path: string): string | undefined => {
  if (
    path.startsWith("/") ||
    path === ".." ||
    path.startsWith("../") ||
    /^[A-Za-z]:/.test(path) ||
    path.includes("\\")
  )
    return "leaves the repository";
  if (path !== posix.normalize(path) || path.endsWith("/")) return "is not normalized";
  if (path === ".") return "is the whole repository";
  if (path.split("/").includes(".git")) return "is in .git";
  return undefined;
};

/** Why a file of a template folder (path relative to it) is refused, or `undefined`. */
export const fileError = (path: string): string | undefined => {
  if (path.split("/").some((part) => part.startsWith(".")))
    return "a dot file or folder: name it __dot__<name>";
  if (!path.endsWith(".template") && TOOL_FILE.test(path))
    return "a tool reads it as code or config: add .template";
  return undefined;
};

/** Every problem of the repository at `root`; empty when it is valid. */
export const check = (root: string, limits = LIMITS): string[] => {
  const errors: string[] = [];

  const files = listFiles(root);
  let bytes = 0;
  for (const file of files) {
    const stat = lstatSync(join(root, file));
    if (stat.isSymbolicLink()) errors.push(`${file}: a symlink`);
    bytes += stat.size;
  }
  if (files.length > limits.files)
    errors.push(`the repository holds ${files.length} files, over ${limits.files}`);
  if (bytes > limits.bytes)
    errors.push(`the repository weighs ${bytes} bytes, over ${limits.bytes}`);

  if (!existsSync(join(root, MANIFEST))) return [...errors, `${MANIFEST}: missing`];
  let manifest: { type?: unknown; templates?: unknown } | null;
  try {
    manifest = JSON.parse(readFileSync(join(root, MANIFEST), "utf8"));
  } catch (error) {
    return [...errors, `${MANIFEST}: not valid JSON (${(error as Error).message})`];
  }
  if (manifest?.type !== "template") errors.push(`${MANIFEST}: "type" must be "template"`);
  if (!Array.isArray(manifest?.templates))
    return [...errors, `${MANIFEST}: "templates" must be a list`];

  const names = new Set<string>();
  const folders: string[] = [];
  for (const [index, entry] of manifest.templates.entries()) {
    const { name, path } = (entry ?? {}) as { name?: unknown; path?: unknown };
    const where = `${MANIFEST}: templates[${index}]`;
    if (typeof name !== "string" || !NAME.test(name))
      errors.push(`${where}: "name" must match ${NAME}`);
    else if (names.has(name)) errors.push(`${where}: "${name}" is listed twice`);
    else names.add(name);

    if (typeof path !== "string") {
      errors.push(`${where}: "path" must be a string`);
      continue;
    }
    const problem = pathError(path);
    if (problem) {
      errors.push(`${where}: "${path}" ${problem}`);
      continue;
    }
    const folder = join(root, path);
    if (!existsSync(folder) || !lstatSync(folder).isDirectory()) {
      errors.push(`${where}: "${path}" is not a folder`);
      continue;
    }
    folders.push(path);
    const templateFiles = files.filter((file) => file.startsWith(`${path}/`));
    if (!templateFiles.length) errors.push(`${path}: holds no file`);
    for (const file of templateFiles) {
      const fileProblem = fileError(file.slice(path.length + 1));
      if (fileProblem) errors.push(`${file}: ${fileProblem}`);
      else if (file.endsWith(".template"))
        for (const blockProblem of blockErrors(readFileSync(join(root, file), "utf8")))
          errors.push(`${file}: ${blockProblem}`);
    }
  }
  // `templates/<folder>` (or a loose file) holding a file that no listed template folder holds.
  const unlisted = new Set(
    files
      .filter(
        (file) =>
          file.startsWith("templates/") && !folders.some((path) => file.startsWith(`${path}/`)),
      )
      .map((file) => file.split("/").slice(0, 2).join("/")),
  );
  for (const path of unlisted) errors.push(`${path}: not listed in ${MANIFEST}`);
  if (!names.has("default"))
    errors.push(`${MANIFEST}: no template named "default" (the one nf new -t org/repo uses)`);

  return errors;
};

if (import.meta.main) {
  const errors = check(process.argv[2] ?? join(import.meta.dirname, ".."));
  for (const error of errors) console.error(error);
  if (errors.length) process.exit(1);
  console.log("Templates checked.");
}
