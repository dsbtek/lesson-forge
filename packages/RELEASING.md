# Releasing Inkroom Packages

Inkroom consists of two independently versioned packages that share Wire Protocol v2 (`PROTOCOL_VERSION = 2`):

- `packages/inkroom-web` (`inkroom` on npm)
- `packages/inkroom-server` (`inkroom` on PyPI)

## Versioning Rules (SemVer)

- Breaking changes to Wire Protocol v2 require a **major** bump (or **minor** while on `0.x`).
- Both packages declare `PROTOCOL_VERSION = 2` and document compatible versions in their READMEs.

## Release Checklist

1. Update version in `packages/inkroom-web/package.json` and/or `packages/inkroom-server/src/inkroom/__init__.py`.
2. Update `CHANGELOG.md` in the respective package directory.
3. Run dry-run checks locally:
   - Web: `cd packages/inkroom-web && npm ci && npm run typecheck && npm run lint && npm test && npm run build && npm publish --dry-run`
   - Server: `cd packages/inkroom-server && uv sync && uv run ruff check . && uv run mypy src && uv run pytest -q && uv build && uvx twine check dist/*`
4. Commit and push to `main`.
5. Create and push the release tag:
   - Web: `git tag inkroom-web-v0.1.0 && git push origin inkroom-web-v0.1.0`
   - Server: `git tag inkroom-server-v0.1.0 && git push origin inkroom-server-v0.1.0`
