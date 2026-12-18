# Contributing

Thanks for your interest in improving `svelte-wallpaper-stage`.

## Workflow

1. **Issue** — Open or pick an issue and describe the goal and acceptance criteria.
2. **Branch** — Create a topic branch from `main` using one of these prefixes:
   - `feat/...` for new features
   - `fix/...` for bug fixes
   - `docs/...` for documentation changes
   - `chore/...` for maintenance and tooling
3. **PR** — Use [Conventional Commits](https://www.conventionalcommits.org/) for commit messages (for example `feat: add preload option` or `fix: keep wallpaper on load failure`), fill in the pull request template, and link the issue with `Closes #<number>`.
4. **CI** — Push your branch and wait for the CI workflow (`ci.yml`) to pass: type check, tests, and production build.
5. **Merge** — Once CI is green, squash merge the pull request and delete the branch.

## Local verification

Run these commands before opening a pull request:

```bash
npm run check
npm test
npm run build
```

Or with pnpm:

```bash
pnpm check
pnpm test
pnpm build
```

Node.js `^22.12.0 || >=24.0.0` is required.
