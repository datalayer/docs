<!--
  ~ Copyright (c) 2021-Present Datalayer, Inc.
  ~
  ~ MIT License
-->

# Making a release

One tag releases every package, with no stored token: PyPI and npm trust
`.github/workflows/release.yaml` through OIDC (trusted publishing).

| Package           | Registry | GitHub environment |
| ----------------- | -------- | ------------------ |
| `datalayer-docs`  | PyPI     | `pypi`             |
| `@datalayer/docs` | npm      | `npm`              |

Both carry **one version**. It lives in `datalayer_docs/__version__.py` —
hatch reads it, and so do the manifests the Python package declares — and
`package.json`, the plugin definition (`src/plugin/index.tsx`) and the agent
tools bundle (`src/plugin/agentTools.json` and its Python copy) carry copies.
`dev/bump_version.py` moves them all together, or refuses:

```bash
make bump-patch    # 0.0.1 -> 0.0.2
make bump-minor    # 0.0.1 -> 0.1.0
make bump-major    # 0.0.1 -> 1.0.0
```

## Steps

1. `make bump-patch` (or minor, major) on a branch, and open a pull request.
   CI (`ci.yaml`) builds and tests both halves.

1. Merge, then tag the merge commit and push the tag:

   ```bash
   git checkout main && git pull
   git tag vX.Y.Z
   git push origin vX.Y.Z
   ```

1. The `Release` workflow checks that the tag names the version every copy
   carries, installs from npm, builds and tests the package, checks its
   tarball, builds the interface and the container into `share/`, builds the
   wheel and sdist with them inside, publishes what is not on the registries
   yet, and creates a GitHub release with generated notes.

## Trusted publishing

- PyPI project `datalayer-docs`: owner `datalayer`, repository `docs`,
  workflow `release.yaml`, environment `pypi`. The project does not exist on
  PyPI until the first release, so it is registered as a _pending_ publisher.
- npm package `@datalayer/docs`:
  GitHub Actions, organization `datalayer`, repository `docs`, workflow
  filename `release.yaml`, environment `npm`. npm provenance also checks each
  `package.json`'s `repository.url`, which names this repository.

The registry matches the repository, the workflow filename and the
environment exactly; renaming any of them means re-registering.
