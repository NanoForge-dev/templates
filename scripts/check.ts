// Checks the template repository before `nf new -t` and the editor read it. `node scripts/check.ts [root]`
// - nanoforge.manifest.json: valid JSON, `"type": "template"`, a `default` template, unique names,
//   each path a normalized folder inside the repository (the rules of the CLI's `templateFolder`);
// - each template folder: holds a file, and no file a tool would read as code or config
//   (`main.ts`, `package.json`, `.gitignore`...): those end in `.template` or are `__dot__<name>`;
// - the repository: no symlink, and far under the CLI's archive limits.
import { existsSync, lstatSync, readFileSync, readdirSync } from "node:fs";
import { join, posix } from "node:path";

export const MANIFEST = "nanoforge.manifest.json";
export const NAME = /^[\w.-]+$/;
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

  const files = walk(root);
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
    const templateFiles = walk(folder);
    if (!templateFiles.length) errors.push(`${path}: holds no file`);
    for (const file of templateFiles) {
      const fileProblem = fileError(file);
      if (fileProblem) errors.push(`${path}/${file}: ${fileProblem}`);
    }
  }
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
