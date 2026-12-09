# Contributing

If you wish to contribute to the NanoForge project, fork the repository and submit a pull request. Please mind following the pre-commit hooks to keep the codebase as clean as possible.

## Repository structure

This repository holds project templates, not code: `nf new --template` and the NanoForge Editor read them straight from the `main` branch on GitHub. Every merge to `main` is live at once: there is no release.

| Path                      | What                                                                       |
| ------------------------- | -------------------------------------------------------------------------- |
| `nanoforge.manifest.json` | The list of templates: a `name` and the `path` of its folder               |
| `templates/<name>/`       | The files of a template, rendered by the CLI's `template` schematic        |
| `scripts/check.ts`        | Checks the manifest and the template folders (`pnpm check`, run by `lint`) |
| `scripts/check.test.ts`   | Tests of the check (`pnpm test`)                                           |

## Setup

To get ready to work on the codebase, please do the following:

1. Fork & clone the repository, and make sure you're on the **main** branch
2. Use the Node.js version defined in [`.nvmrc`](../.nvmrc)
3. Run `pnpm install --frozen-lockfile` ([install](https://pnpm.io/installation))
4. Make your changes (see [Adding a template](../README.md#adding-a-template))
5. Run `pnpm lint && pnpm test`, then render the template you changed with `nf new` (see the README)
6. [Submit a pull request](https://github.com/NanoForge-dev/templates/compare) (Make sure you follow the [conventional commit format](https://github.com/NanoForge-dev/templates/blob/main/.github/COMMIT_CONVENTION.md))

## Commits

Commits and pull request titles must follow the [conventional commit format](https://github.com/NanoForge-dev/templates/blob/main/.github/COMMIT_CONVENTION.md). Use the template name as scope when your change targets a single one (e.g. `fix(default): keep the tsconfig strict flags`).

Git hooks are installed automatically by `pnpm install`:

- `commit-msg` checks the commit message with commitlint
- `pre-commit` formats staged files with lint-staged
- `pre-push` runs `lint` and `test`
