<div align="center">
    <br />
    <p>
        <a href="https://github.com/NanoForge-dev"><img src="https://github.com/NanoForge-dev/templates/blob/main/.github/logo.png" width="546" alt="NanoForge" /></a>
    </p>
    <br />
    <p>
        <a href="https://github.com/NanoForge-dev/templates/actions/workflows/tests.yml"><img src="https://github.com/NanoForge-dev/templates/actions/workflows/tests.yml/badge.svg" alt="Tests status" /></a>
        <a href="https://github.com/NanoForge-dev/templates/commits/main"><img src="https://img.shields.io/github/last-commit/NanoForge-dev/templates.svg?logo=github&logoColor=ffffff" alt="Last commit" /></a>
        <a href="https://github.com/NanoForge-dev/templates/graphs/contributors"><img src="https://img.shields.io/github/contributors/NanoForge-dev/templates.svg?maxAge=3600&logo=github&logoColor=fff&color=00c7be" alt="Contributors" /></a>
    </p>
</div>

## About

This repository holds the official NanoForge project templates. `nf new --template` and the
NanoForge Editor create a new game from them. Nothing here is published: both read the `main`
branch of this repository on GitHub, so **every merge to `main` is live at once**.

| Template   | Folder                                     | What it creates                                                                                                                  |
| ---------- | ------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------- |
| `default`  | [`templates/default`](templates/default)   | A single-player game: a client app that draws a red circle, in TypeScript or JavaScript                                          |
| `2d-basic` | [`templates/2d-basic`](templates/2d-basic) | A single-player top-down 2D game built from the `@nanoforge/*` registry packages: a player walks among walls with the arrow keys |

## Using a template

### With the CLI

`nf new -t <org>/<repo>[/<template>]` downloads the repository and renders the template:

```sh
nf new -t NanoForge-dev/templates              # the "default" template
nf new -t NanoForge-dev/templates/default      # the same, by name
```

`--template` needs a CLI released after 3.0.4: `@nanoforge-dev/cli` 3.0.4 and older have no `-t`.

The template gets the answers of `nf new` (`--name`, `--language`, `--strict`,
`--package-manager`, `--editor`): see the CLI's
[template docs](https://github.com/NanoForge-dev/CLI/blob/main/docs/docs/schematics/template.mdx).

### With the editor

The NanoForge Editor reads
[`nanoforge.manifest.json`](https://raw.githubusercontent.com/NanoForge-dev/templates/HEAD/nanoforge.manifest.json)
and lists its template names. A hosted editor creates the project with
`nf new --template=NanoForge-dev/templates/<name> --language ts --strict --package-manager npm --no-server --no-docker --skip-install --no-git`.

### The `default` template

It writes what `nf new` writes for a single-player game (the CLI's `project` schematic, a client
without server): `package.json`, `tsconfig.json` or `jsconfig.json`, `nanoforge.config.ts` or
`.js`, `src/main`, a position and a circle component, a draw system, `assets/`, `.gitignore`,
`README.md`, `AGENTS.md` and `CLAUDE.md`.

- `--language ts|js` picks the file extensions and their content, `--strict` the type checking
  flags, `--package-manager` the `bun` build permission (`allowScripts` for npm,
  `trustedDependencies` for bun, `pnpm-workspace.yaml` for pnpm) and the commands of `AGENTS.md`.
  `--editor` adds the `nf editor` lines of the README.
- The `@nanoforge-dev/*` versions are fixed ranges (`^3.0.0`, the CLI `^3.0.4`): the CLI resolves
  no version for a template.
- It is single-player only: `--server` and `--docker` change nothing, and it writes no Docker
  files. A multiplayer template can come later.
- A template can't skip a file: `pnpm-workspace.yaml` is empty unless the package manager is pnpm,
  and `AGENTS.md` and `CLAUDE.md` are written even with `--no-agents`.

### The `2d-basic` template

A top-down game made of NanoForge registry packages instead of local components: a title, a blue
square that walks in four directions with the arrow keys (no gravity) and stays on the 1920×1080
screen, and four grey walls it can't cross.

```sh
nf new -t NanoForge-dev/templates/2d-basic
```

- It ships `nanoforge.packages.json` and `nanoforge.packages.lock.json` for `@nanoforge/basics-2d`,
  `graphics-2d`, `physics-2d` and `controls-2d` 2.1.0 (plus `combat-2d`, which `controls-2d`
  needs), with their sha256. `nf new -t` doesn't download them yet: run `nf install` (no names)
  once in the new project, or File > Packages > Restore in the editor. `nf install` writes the
  packages to `nf_modules/` and their import paths (`@nanoforge/<package>/*`) to `tsconfig.json`.
- `src/main` spawns each entity with `registry.spawnEntity()` and one `addComponent` per
  component, as the editor writes them, and adds the systems in the order of the packages:
  `readKeyboard2D`, `walkAndJump2D`, `move2D`, `keepInBounds2D`, `detectCollisions2D`,
  `blockOnStaticBodies2D`, `draw2D`.
- `--language ts|js` picks the file extensions as in `default`. The packages are TypeScript
  sources, which `nf build` (Bun) bundles in both languages. In a JavaScript project,
  `nf install` writes a `tsconfig.json` holding only the paths, next to `jsconfig.json`: Bun reads
  the paths from it, but `jsconfig.json` has none, so an editor or `tsc --checkJs` doesn't resolve
  the `@nanoforge/*` imports of `src/main.js`.
- Its other files, the `@nanoforge-dev/*` ranges, and the variables it ignores are those of
  `default`. `KeyboardControls2D` holds one key per direction, so the player walks with the arrows
  only; its README shows the WASD line.
- To move to newer packages, run `nf install <the four names>` in a scratch project with the CLI
  and copy its two files over `nanoforge.packages.json.template` and
  `nanoforge.packages.lock.json.template` (`.template`, because `pnpm check` refuses a plain
  `.json` in a template folder; they hold no `<% %>`).

## Adding a template

1. Make a folder under `templates/` and list it in `nanoforge.manifest.json`, with a `name`
   (letters, digits, `_`, `.` and `-`, at most 100 characters, not `.` or `..`) and its `path`. The template named `default` is the one
   `nf new -t NanoForge-dev/templates` uses.
2. Write its files. A file whose name ends in `.template` is rendered and loses the suffix; the
   others are copied as they are. In names, `__language__` becomes `ts` or `js` and `__dot__` a dot
   (`__dot__gitignore` is `.gitignore`).
3. Keep the files out of the tools of this repository: every code or config file ends in
   `.template` (`package.json.template`, `src/main.__language__.template`) and every dot file is
   `__dot__<name>`. `pnpm check` refuses the others, and symlinks.
4. Run `pnpm lint && pnpm test`, then render the template with a CLI built from
   [NanoForge-dev/CLI](https://github.com/NanoForge-dev/CLI) (see `AGENTS.md`), install it and run
   `nf build`. CI can't render a template until a CLI with `-t` is released.

> [!WARNING]
> A `.template` file is rendered with Angular's template engine: a `<% ... %>` block is JavaScript
> that runs on the machine of whoever runs `nf new`, and on the server of a hosted editor. A block
> should only print the `nf new` variables. `pnpm check` is a lint that refuses the obvious cases.
> It is not a sandbox: a block can still run any code, so review every block as code. `main`
> needs a code-owner review before merge.

## Contributing

Before creating an issue, please ensure that it hasn't already been reported/suggested.
See [the contribution guide][contributing] if you'd like to submit a PR.

## Help

If you don't understand something, you are experiencing problems, or you just need a gentle nudge in the right direction, please don't hesitate to ask questions in [discussions][discussions].

[discussions]: https://github.com/NanoForge-dev/templates/discussions
[contributing]: https://github.com/NanoForge-dev/templates/blob/main/.github/CONTRIBUTING.md
