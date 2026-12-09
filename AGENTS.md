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
pnpm run lint     # prettier --check . && eslint scripts && tsc && node scripts/check.ts
pnpm run format   # prettier --write . && eslint --fix scripts
pnpm run check    # node scripts/check.ts
pnpm run test     # = test:unit: node --test scripts/check.test.ts
```

Node 26 runs the `.ts` scripts as they are (type stripping): `.ts` import extensions and erasable
syntax only, checked by `tsc` (`tsconfig.json` includes `scripts/` only). CI
(`.github/workflows/tests.yml`, `nanoforge-dev/actions` v3) runs `lint` and `test:unit`.

## Template files are data

- A file whose name ends in `.template` is rendered (`<%= %>`, `<% %>`) and loses the suffix; other
  files are copied as they are. `__language__` and the other option names in a path become the
  option's value, `__dot__` a dot.
- Every code or config file ends in `.template`, and every dot file is `__dot__<name>`, so that
  TypeScript, ESLint, Prettier and pnpm never read a template as part of this repository.
  `scripts/check.ts` refuses a plain `.ts`, `.js`, `.json`, `.yaml`, `.toml` or dot file under a
  template folder, and any symlink.
- The variables are the `nf new` answers: `name` (already kebab-cased by the CLI, but not cleanly:
  `My Game` arrives as `-my--game`, so the default template prints
  `dasherize(name).split("-").filter(Boolean).join("-")`), `language`, `strict`, `packageManager`,
  `server`, `docker`, `editor`, `agents`, plus `dot` and Angular's string helpers.
- A template can't skip a file or declare its own options. Leave a file empty with a `<% %>` block
  (the default's `pnpm-workspace.yaml` for other package managers), or make another template.
- Review every `<% %>` block as code: it runs on the machine of whoever creates a project.

## The default template

It must stay what the CLI's `project` schematic writes for `nf new` without `--server`
(`libs/schematics/src/libs/project/files/{ts,js}`, `part: "client"`, `workspace: false`), except
for the files it can't skip: an empty `pnpm-workspace.yaml` for npm, yarn and bun, and `AGENTS.md`
and `CLAUDE.md` even with `--no-agents`. `--server` and `--docker` change nothing. Its
`@nanoforge-dev/*` ranges are fixed (`^3.0.0`, cli `^3.0.4`): bump them by hand after an engine
major.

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

Render outside this repository, then install and build for each language you touched.

## Conventions

- Commits: conventional commits (`@commitlint/config-conventional`), lowercase subject, the
  template name as scope when the change is in one (`fix(default): …`). Never `--no-verify`.
- Scripts: TypeScript run by Node, arrow functions, no dependency.
