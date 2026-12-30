# RUBHYSANT release audit — 2026-12-30/31

Audit of the published GitHub releases against `web/releases.json` and the
release notes, run against the live GitHub release assets (per-archive `.sha256`
and `SHA256SUMS-packages` downloaded for every tag).

## Result

- **All 10 releases v0.1.0 through v0.4.9**: the Linux `.tar.gz` and Windows
  `.zip` hashes in `web/releases.json` match the published
  `SHA256SUMS-packages` assets.
- **v0.4.3 through v0.4.9** (the releases cut after the owner's release-smoke
  and per-archive-checksum directives): every release has Linux + Windows
  archives, per-archive `.sha256` assets, `SHA256SUMS-packages`, release notes
  with hash + archive-smoke proof, a green release workflow, and a green CI run
  on the release commit.
- **v0.1.0 through v0.4.0**: published `SHA256SUMS-packages` matches the
  manifest, but these predate the per-archive `.sha256` assets and the archive
  desktop smoke; `docs/RELEASE-v0.3.0.md` and `docs/RELEASE-v0.2.1.md` also
  predate the published-asset proof section. They remain valid historical
  releases; users should install v0.4.9 or newer.

## Per-release check

| Tag | Manifest hashes match `SHA256SUMS-packages` | Per-archive `.sha256` | Notes have hash + smoke proof |
|---|---|---|---|
| v0.4.9 | yes | yes | yes |
| v0.4.8 | yes | yes | yes |
| v0.4.7 | yes | yes | yes |
| v0.4.6 | yes | yes | yes |
| v0.4.5 | yes | yes | yes |
| v0.4.4 | yes | yes | yes |
| v0.4.3 | yes | yes | yes |
| v0.4.0 | yes | no (predates) | yes |
| v0.3.0 | yes | no (predates) | no (predates) |
| v0.2.1 | yes | no (predates) | no (predates) |
| v0.2.0 | yes | no (predates) | yes |
| v0.1.0 | yes | no (predates) | yes |

(Note: v0.2.0, v0.3.0, v0.4.0, v0.2.1, v0.1.0 entries are listed in
`web/releases.json`; the table above covers every tag present there.)
