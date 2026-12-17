# Graph Report - tujuman  (2026-12-17)

## Corpus Check
- 26 files · ~9,983 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 249 nodes · 470 edges · 9 communities (8 shown, 1 thin omitted)
- Extraction: 94% EXTRACTED · 6% INFERRED · 0% AMBIGUOUS · INFERRED: 29 edges (avg confidence: 0.8)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `455fcf78`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- tujuman.e2e.test.ts
- TujumanRepository
- tujuman.use-cases.ts
- tujuman.repository.impl.ts
- TujumanRepositoryImpl
- tujuman.routes.ts
- share-tujuman-win.use-case.ts
- tujuman-share.reader.impl.ts

## God Nodes (most connected - your core abstractions)
1. `TujumanRepository` - 30 edges
2. `TujumanRepositoryImpl` - 30 edges
3. `TujumanPuzzleSnapshot` - 21 edges
4. `resolveDailyTujumanPuzzle()` - 15 edges
5. `TujumanController` - 8 edges
6. `TujumanUseCases` - 7 edges
7. `normalizeTujumanLemma()` - 7 edges
8. `tujumanPuzzleSettingKey()` - 7 edges
9. `ShareTujumanWinUseCase` - 6 edges
10. `isTujumanSnapshotPlayable()` - 6 edges

## Surprising Connections (you probably didn't know these)
- `resolveDailyTujumanPuzzle()` --calls--> `isTujumanSnapshotPlayable()`  [EXTRACTED]
  api/src/modules/tujuman/application/resolve-daily-puzzle.ts → api/src/modules/tujuman/domain/is-tujuman-lemma-playable.ts
- `TujumanRepositoryImpl` --implements--> `TujumanRepository`  [EXTRACTED]
  api/src/modules/tujuman/infrastructure/tujuman.repository.impl.ts → api/src/modules/tujuman/domain/repositories/tujuman.repository.ts
- `isTujumanSnapshotPlayable()` --calls--> `normalizeTujumanLemma()`  [EXTRACTED]
  api/src/modules/tujuman/domain/is-tujuman-lemma-playable.ts → api/src/modules/tujuman/domain/normalize-guess.ts
- `TujumanShareReaderImpl` --implements--> `TujumanShareReader`  [EXTRACTED]
  api/src/modules/tujuman/infrastructure/tujuman-share.reader.impl.ts → api/src/modules/tujuman/domain/repositories/tujuman-share.reader.ts

## Import Cycles
- None detected.

## Communities (9 total, 1 thin omitted)

### Community 0 - "tujuman.e2e.test.ts"
Cohesion: 0.06
Nodes (27): GUESS_BAD, GUESS_IDEM, GUESS_WIN, IDN, LANG, MEANING_BUKU, MEANING_JATI, MEANING_KATA1 (+19 more)

### Community 1 - "TujumanRepository"
Cohesion: 0.09
Nodes (8): resolveDailyTujumanPuzzle(), tujumanViewerCanHoldDaily(), invalidResponse(), replayFromRow(), TujumanUseCases, TujumanRepository, TujumanPuzzleSnapshot, parseSnapshot()

### Community 2 - "tujuman.use-cases.ts"
Cohesion: 0.11
Nodes (14): encoder, pickPoolCandidate(), sha256Hex(), publicPuzzle(), serializePlay(), TujumanGuessResult, TujumanPlayWire, TujumanPracticeWire (+6 more)

### Community 3 - "tujuman.repository.impl.ts"
Cohesion: 0.07
Nodes (7): pickSanitizedClue(), sanitizeClueText(), TUJUMAN_HISTORY_ROUND_KEY, TUJUMAN_INITIAL_LIVES, TujumanClueKind, tujumanDailySettingKey(), tujumanPuzzleSettingKey()

### Community 4 - "TujumanRepositoryImpl"
Cohesion: 0.11
Nodes (7): clueGrams(), LemmaLookup, TujumanPlayRecord, TujumanPoolCandidate, clueHitsBanned(), toPlayRecord(), TujumanRepositoryImpl

### Community 5 - "tujuman.routes.ts"
Cohesion: 0.14
Nodes (6): GuessBody, createAuthTujumanRoutes(), createPublicTujumanRoutes(), json(), okUnknown, tujumanGuessBodySchema

### Community 7 - "share-tujuman-win.use-case.ts"
Cohesion: 0.10
Nodes (9): ShareTujumanWinResult, ShareTujumanWinUseCase, assertTujumanSharePng(), invalid(), PNG_SIGNATURE, TUJUMAN_SHARE_MAX_BYTES, TUJUMAN_SHARE_MAX_SIDE, TUJUMAN_SHARE_MIN_SIDE (+1 more)

### Community 8 - "tujuman-share.reader.impl.ts"
Cohesion: 0.12
Nodes (10): normalizeTujumanShareId(), TujumanShareDetail, TujumanShareReader, buildTujumanSharePayload(), parseTujumanSharePayload(), safeImageUrl(), TujumanShareMode, TujumanSharePayload (+2 more)

## Knowledge Gaps
- **41 isolated node(s):** `{ parsed }`, `PUZZLE_ID`, `WORD_ID`, `LANG_ID`, `{ parsed }` (+36 more)
  These have ≤1 connection - possible missing edges. (Counts symbols only; 99 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `TujumanRepository` connect `TujumanRepository` to `tujuman.use-cases.ts`, `tujuman.repository.impl.ts`, `TujumanRepositoryImpl`, `share-tujuman-win.use-case.ts`?**
  _High betweenness centrality (0.212) - this node is a cross-community bridge._
- **Why does `TujumanRepositoryImpl` connect `TujumanRepositoryImpl` to `tujuman.e2e.test.ts`, `TujumanRepository`, `tujuman.repository.impl.ts`?**
  _High betweenness centrality (0.156) - this node is a cross-community bridge._
- **Why does `TujumanPuzzleSnapshot` connect `TujumanRepository` to `tujuman.use-cases.ts`, `tujuman.repository.impl.ts`, `TujumanRepositoryImpl`?**
  _High betweenness centrality (0.059) - this node is a cross-community bridge._
- **Are the 10 inferred relationships involving `resolveDailyTujumanPuzzle()` (e.g. with `.backfillDailyAssignment()` and `.claimDailyAssignment()`) actually correct?**
  _`resolveDailyTujumanPuzzle()` has 10 INFERRED edges - model-reasoned connections that need verification._
- **What connects `{ parsed }`, `PUZZLE_ID`, `WORD_ID` to the rest of the system?**
  _41 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `tujuman.e2e.test.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.057057057057057055 - nodes in this community are weakly interconnected._
- **Should `TujumanRepository` be split into smaller, more focused modules?**
  _Cohesion score 0.09487179487179487 - nodes in this community are weakly interconnected._