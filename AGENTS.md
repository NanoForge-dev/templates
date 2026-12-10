# templates

## Role

The official NanoForge project templates. `nf new -t NanoForge-dev/templates[/<name>]` and the
NanoForge Editor read them from the `main` branch on GitHub: there is no release, and every merge
to `main` is live at once. The CLI's `template` schematic renders them
(NanoForge-dev/CLI `libs/schematics/src/libs/template`, format in `docs/docs/schematics/template.mdx`).

## Layout

```
nanoforge.manifest.json   # { "type": "template", "templates": [{ "name", "path" }] }
templates/<name>/         # the files of one template (data, not code)
scripts/check.ts          # checks the manifest and the template folders
scripts/check.test.ts     # its tests (node --test)
```

## Commands

```sh
pnpm run lint     # prettier --check . && eslint --format=pretty scripts && tsc && pnpm run check
pnpm run format   # prettier --write . && eslint --fix --format=pretty scripts
pnpm run check    # node scripts/check.ts
pnpm run test     # pnpm run test:unit = node --test scripts/check.test.ts
```

Node 26 runs the `.ts` scripts as they are (type stripping): `.ts` import extensions and erasable
syntax only, checked by `tsc` (`tsconfig.json` includes `scripts/` only). CI
(`.github/workflows/tests.yml`, `nanoforge-dev/actions` v3) runs `lint` and `test:unit`.

## Template files are data

- A file whose name ends in `.template` is rendered (`<%= %>`, `<% %>`) and loses the suffix; other
  files are copied as they are. `__language__` and the other option names in a path become the
  option's value, `__dot__` a dot.
- Every code or config file ends in `.template`, and every dot file is `__dot__<name>`, so that
  TypeScript, ESLint and pnpm never read a template as part of this repository. Prettier,
  lint-staged and `.gitignore` leave `templates/` alone, so the files reach users as written.
  `scripts/check.ts` refuses a plain `.ts`, `.js`, `.json`, `.yaml`, `.toml` or dot file under a
  template folder, a folder of `templates/` that the manifest doesn't list, and any symlink. In a
  git checkout it reads what `git ls-files` lists: what GitHub's archive holds.
- The variables are the `nf new` answers: `name` (already kebab-cased by the CLI, but not cleanly:
  `My Game` arrives as `-my--game`, so the default template prints
  `dasherize(name).split("-").filter(Boolean).join("-")`), `language`, `strict`, `packageManager`,
  `server`, `docker`, `editor`, `agents`, plus `dot` and Angular's string helpers.
- A template can't skip a file or declare its own options. Leave a file empty with a `<% %>` block
  (the default's `pnpm-workspace.yaml` for other package managers), or make another template.
- A `<% %>` block is JavaScript that runs on the machine of whoever creates a project: on the
  user's machine for `nf new -t`, and on the shared server for hosted editors, which render `HEAD`
  of `main` for every user. A block only prints the variables above: it may not read the
  environment, files, the network or `process`.
- `pnpm check` is a lint that refuses the obvious cases. It is not a sandbox: a block can still run
  any code, so review every block as code. `main` needs a code-owner review before merge. What the
  lint does, exactly:
  - it reads the `<%-`, `<%=` and `<%` blocks with Angular's own delimiters and skips `<%# … %>`
    comments, which Angular drops unread;
  - it refuses a backslash before a line break (LF, CR, U+2028, U+2029) anywhere in a block;
  - it replaces each one-line `"…"` and `'…'` string with an empty one, then checks the blocks
    joined with line breaks, as Angular runs them;
  - a bare name must be a variable, `dot`, a `strings` helper, `var`, `if`, `else`, `true`,
    `false`, `Boolean`, or a `var` local whose name is letters and digits (starting with a
    letter) and is none of these names; a name after `.` is free, with the exceptions below;
  - it refuses `constructor`, `prototype`, `process`, `globalThis`, `this`, `require`, `import`,
    `eval`, `Function` and every name starting with `__` (`__p`, `__proto__`), bare, after `.` or
    as a local;
  - outside strings, it refuses `[`, `` ` ``, `/`, `=` after `)` or `}`, `=>`, a leftover `"` or
    `'`, and any non-ASCII or control character
    (other than tab and line breaks).

## The default template

It must stay what the CLI's `project` schematic writes for `nf new` without `--server`
(`libs/schematics/src/libs/project/files/{ts,js}`, `part: "client"`, `workspace: false`), except
for the files it can't skip: an empty `pnpm-workspace.yaml` for npm, yarn and bun, and `AGENTS.md`
and `CLAUDE.md` even with `--no-agents`. `--server` and `--docker` change nothing. Its
`@nanoforge-dev/*` ranges are fixed (`^3.0.0`, cli `^3.0.4`).

### Bumping dependency versions

`package.json.template` holds fixed ranges, while a plain `nf new` resolves them at render time
(the newest release older than 48 hours). After each engine or CLI release, set the ranges to
what `npm view @nanoforge-dev/<package> version` gives, then re-run the parity diff: `nf new`
against `nf new -t` with the same options and `diff -r` (see below). Only the empty
`pnpm-workspace.yaml` and `--no-agents` may differ.

## The 2d-basic template

A top-down game made of registry packages (`@nanoforge/basics-2d`, `graphics-2d`, `physics-2d`,
`controls-2d`) instead of local components. Its other files are copies of the default's: keep
them in step.

- `nanoforge.packages.json.template` and `nanoforge.packages.lock.json.template` are the files a
  real `nf install @nanoforge/basics-2d @nanoforge/graphics-2d @nanoforge/physics-2d @nanoforge/controls-2d`
  wrote, copied byte for byte: never write a sha256 by hand. To move to newer packages, run that
  install in a scratch project and copy the two files again (`.json.template`, since
  `pnpm check` refuses a plain `.json`; they hold no `<% %>`).
- The project needs `nf install` (no names) before `nf build`: `nf new -t` doesn't restore the
  packages yet. To render it, add `npm install && npx nf install` before `nf build`; that
  `nf install` reads the real registry.
- `src/main` imports `@nanoforge/<package>/components/<file>` and `systems/<file>`, resolved by
  the `tsconfig.json` paths that `nf install` writes, in a JavaScript project too. It spawns each
  entity with one `addComponent` per component, with literal arguments and no loop, as the editor
  writes them, and adds the systems in the order of components-systems'
  `docs/default-packages.md`.

## Rendering a template locally

No released CLI has `-t` yet (3.0.4 doesn't), so CI only checks the files. Before a pull request,
render the template you changed with a CLI built from NanoForge-dev/CLI `main` (`pnpm repo:build`)
and its e2e fetch mock, which serves a zip for every GitHub download:

```sh
# a zip shaped like GitHub's archive: every file under templates-<ref>/
git archive --format=zip --prefix=templates-HEAD/ -o /tmp/templates.zip HEAD
NODE_OPTIONS="--import file://<cli>/e2e/helpers/fetch-mock.mjs" MOCK_TEMPLATE_ZIP=/tmp/templates.zip \
  node <cli>/dist/nf.js new -t NanoForge-dev/templates --name demo --language ts --strict \
  --package-manager npm --no-server --no-docker --skip-install --no-git -d /tmp/render
cd /tmp/render/demo && npm install && npx nf build
```

Render outside this repository, then install and build for each language you touched. The `-d`
folder must exist. For the parity diff, run the same `nf new` without `-t` and `NODE_OPTIONS`
(the real schematic, which looks up versions on npm) into another folder, then
`diff -r /tmp/schematic/demo /tmp/render/demo`.

## Conventions

- Commits: conventional commits (`@commitlint/config-conventional`), lowercase subject, the
  template name as scope when the change is in one (`fix(default): …`). Never `--no-verify`.
- Scripts: TypeScript run by Node, arrow functions, no dependency.
