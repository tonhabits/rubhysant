# RUBHYSANT v0.4.31 — the rules card lists the whole rule set, including the community allowances

Patch release on top of v0.4.30. One client change; no schema break, so existing
data directories load unchanged.

## Changed

- **The in-app rules card lists the two community allowances**:
  `GET /api/rules` has published `max_boards_per_day` (`MAX_BOARDS_PER_DAY` = 4
  community boards published per UTC day, shared between events and
  expeditions) and `max_community_prizes_per_day`
  (`MAX_COMMUNITY_PRIZES_PER_DAY` = 6 full community board prizes per UTC day)
  next to the rest of the fairness constants, and the Observatory's
  *Aturan & Keadilan* / *Rules & Fair Play* card — the one card in the product
  that claims to be the whole rule set — rendered ten rules and mentioned
  neither of them. Both were named where they are *spent* (the Studio Forge and
  Event Architect forms, the Arena events head, the Commons expeditions card)
  but not where they are *read*. The card now carries two more lines
  (`obs.rules.community`, `obs.rules.boards`), fed from the same `/api/rules`
  payload the other ten read, so they cannot drift from the constants the
  server enforces; the `observatory-lang` smoke step requires the publishing
  line in English.

## Fixed

- the previous cycle's v0.4.30 work (the race prize allowance on the Arena rooms
  tab, and the value-based run-buffer rotation `api::trim_runs`) was left
  uncommitted in the working tree on a branch that had diverged from `main`;
  it was rebased onto `main` and committed as `b4ff206`.
