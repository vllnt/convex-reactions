# Changelog

All notable changes to this project are documented here. The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project
adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed

- Internal: code meets @vllnt/eslint-config 2.4.0 and @vllnt/typescript with no
  loosening; no API change.

## [0.2.1] - 2026-12-02

### Changed

- Internal: the privacy check gives the same result on macOS as on Linux
  (unsupported pattern forms are refused instead of silently missing); scripts
  run on macOS bash 3.2; CI fails red on an invalid private-pattern secret line.

### Fixed

- `myReactions` now returns kinds in the same order as `counts` (sorted with
  `localeCompare`); it used raw index order, so mixed-case kinds came back in a
  different order.
- `unreact` no longer checks `allowedKinds`, so users can remove a reaction
  whose kind the host has since dropped from the list. `react` still checks it.

## [0.2.0] - 2026-11-28

**Breaking:** `react` and `unreact` now throw `ConvexError` `INVALID_REF` for an
empty `authorRef` or `resourceRef` and `INVALID_KIND` for an empty `kind`.

**Breaking:** when `react` adds an edge, it throws `INVALID_REF` for an
`authorRef` or `resourceRef` over 512 UTF-16 code units and `INVALID_KIND` for a
`kind` over 128 UTF-16 code units (JavaScript string length; most emoji count as
2). Removing an edge is never size-checked. See Upgrading for rows stored before
0.2.0.

**Breaking:** `engines.node` is now `>=20.0.0` (was `>=18`).

### Upgrading

- Downgrading to 0.1.0 is not supported once 0.2.0 has written `reactionCounts`
  tally rows: 0.1.0 writes edges without updating tallies, so upgrading again
  would leave stale counts.
- Edges with an empty `authorRef`, `resourceRef`, or `kind` stored under 0.1.0
  can no longer be removed through `react` or `unreact` (they now throw
  `INVALID_REF` or `INVALID_KIND` first), and the host cannot write component
  tables from code. To remove them, select the component in the Convex
  dashboard's component dropdown, open its `reactions` table in the data view,
  and delete the rows. A resource that holds one keeps counting from edges until
  all its edges are removed.
- Edges stored before 0.2.0 with a ref over 512 or a kind over 128 UTF-16 code
  units are kept: `counts`, `hasReacted`, `myReactions`, and `reactors` still
  return them, and `react` or `unreact` removes them (an `unreact` on an absent
  over-limit edge returns `false`). Once removed, they cannot be added again
  (`react` throws `INVALID_REF` or `INVALID_KIND`). No migration runs.

### Added

- The npm package ships `docs/API.md`, `CHANGELOG.md`, and `llms.txt` next to
  `README.md`, so the docs under `node_modules/@vllnt/convex-reactions/` match
  the installed version. `llms.txt` links shipped files relatively and
  repository-only files by URL.

### Changed

- `react` and `unreact` throw `ConvexError` `INVALID_REF` for an empty
  `authorRef` or `resourceRef` and `INVALID_KIND` for an empty `kind`; 0.1.0
  stored an edge no real subject, resource, or kind could address. What to do:
  pass non-empty refs and kind, and delete existing empty-key rows as described
  in Upgrading.
- `react` rejects a new edge whose `authorRef` or `resourceRef` is over 512 or
  whose `kind` is over 128 UTF-16 code units (`INVALID_REF` or `INVALID_KIND`),
  so one write cannot store an unbounded key in the component's indexes. What to
  do: pass a shorter ref (a row id, or a hash of a long key) and a shorter kind;
  existing over-limit edges stay readable and removable.
- `engines.node` raised from `>=18` to `>=20.0.0`, the floor the lowest
  supported `convex` (1.45) declares. What to do: run on Node.js 20 or later
  (convex 1.49 and newer need Node.js 22). The `convex` peer range stays
  `^1.45.0`.
- `counts` reads one `reactionCounts` tally row per kind instead of every edge
  on the resource: O(kinds) reads instead of O(edges). A resource starts a tally
  on its next reaction once it holds no edges (new resources, or older ones
  after all their edges are removed); until then `counts` scans its edges (no
  migration, and writes never scan legacy edges). A tally row is deleted when
  its count reaches zero.
- `myReactions` returns kinds sorted by `kind` instead of in the order they were
  added: it reads the `by_author_resource_kind` prefix, and the redundant
  `by_author_resource` index is removed (one less index write per
  `react`/`unreact`). What to do: sort on the host if you relied on the old
  order.
- README rewritten for coding agents (when to use, a complete quick start, an
  API table of every export, common tasks, errors and fixes, limits and gotchas,
  compatibility, a self-contained `register` testing example); `docs/API.md` has
  one heading per export and lists every entry point, table, and error code;
  `llms.txt` gains the same summary. The `reactors` docs state the limit as
  `numItems` 1 to 1000: with an `endCursor`, Convex returns the whole range
  between the cursors and ignores `maximumRowsRead`. The npm `homepage` points
  to <https://oss.vllnt.com/packages/convex-reactions>. Behavior is unchanged.
- Internal: pnpm through Corepack, newer dev dependencies, more lint checks, a
  packed-tarball test on `convex` 1.45.0, stable releases from a `vX.Y.Z` tag,
  and a `canary` build on every push to `main`.

### Fixed

- `@vllnt/convex-reactions/test` now type-checks for consumers using
  `moduleResolution` `nodenext` as well as `bundler` (explicit `.js` relative
  imports, Vite client types reference).
- `register(t)` from `@vllnt/convex-reactions/test` accepts a `convexTest`
  instance built from the host app's own schema; it was typed for the
  component's schema only, so a host schema with its own tables failed to
  type-check (TS2345). No runtime change.

## [0.1.0] - 2026-09-01

### Added

- First release of `@vllnt/convex-reactions` — reactions, votes, and likes on
  any resource, modeled as the opaque edge `(authorRef, resourceRef, kind)`.
- `react(authorRef, resourceRef, kind)` toggles the edge in one transaction (add
  if absent, remove if present), returning `{ reacted, action }`. One edge per
  subject per kind per resource is enforced inside the mutation transaction.
- `unreact(authorRef, resourceRef, kind)` removes the edge; removing one that
  does not exist is an idempotent no-op returning `false`.
- `counts(resourceRef)` tallies edges per kind (sorted by kind);
  `reactors( resourceRef, kind, paginationOpts)` pages the subjects who reacted
  oldest-first via the standard Convex pagination envelope.
- `hasReacted(authorRef, resourceRef, kind)` and
  `myReactions(authorRef, resourceRef)` expose a subject's own reaction state.
- Configurable reaction vocabulary: `new Reactions(component, { allowedKinds })`
  rejects an unknown `kind` at the client boundary before the component is
  called.
- Server-sourced time: `createdAt` is stamped from `Date.now()` inside the
  mutation — no caller-supplied clock.
- Opaque refs: `authorRef`, `resourceRef`, and `kind` are plain strings the
  component never de-references; it never reads host or sibling tables.
- Mount-safe: correct under multiple `app.use(component, { name })` mounts —
  each instance is sandboxed.
- `reactors` bounds pagination: `numItems` must be an integer from 1 through
  1000 (otherwise it throws `ConvexError` `INVALID_PAGE_SIZE`), and
  `maximumRowsRead` is validated and capped at 1000 for reactive cursor ranges.
- Requires `convex@^1.45.0`.
