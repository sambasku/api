# Graph Report - tujuman  (2026-12-15)

## Corpus Check
- 16 files · ~7,431 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 195 nodes · 356 edges · 7 communities (6 shown, 1 thin omitted)
- Extraction: 93% EXTRACTED · 7% INFERRED · 0% AMBIGUOUS · INFERRED: 26 edges (avg confidence: 0.8)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `84b14457`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- tujuman.e2e.test.ts
- TujumanRepository
- tujuman.use-cases.ts
- tujuman.repository.impl.ts
- TujumanRepositoryImpl
- tujuman.routes.ts

## God Nodes (most connected - your core abstractions)
1. `TujumanRepositoryImpl` - 29 edges
2. `TujumanRepository` - 27 edges
3. `TujumanPuzzleSnapshot` - 21 edges
4. `resolveDailyTujumanPuzzle()` - 13 edges
5. `TujumanUseCases` - 7 edges
6. `tujumanPuzzleSettingKey()` - 7 edges
7. `TujumanPoolCandidate` - 6 edges
8. `tujumanDailySettingKey()` - 6 edges
9. `TujumanController` - 6 edges
10. `normalizeTujumanLemma()` - 5 edges

## Surprising Connections (you probably didn't know these)
- `TujumanRepositoryImpl` --implements--> `TujumanRepository`  [EXTRACTED]
  api/src/modules/tujuman/infrastructure/tujuman.repository.impl.ts → api/src/modules/tujuman/domain/repositories/tujuman.repository.ts

## Import Cycles
- None detected.

## Communities (7 total, 1 thin omitted)

### Community 0 - "tujuman.e2e.test.ts"
Cohesion: 0.06
Nodes (25): tujumanDailySettingKey(), tujumanPuzzleSettingKey(), GUESS_BAD, GUESS_IDEM, GUESS_WIN, IDN, LANG, MEANING_BUKU (+17 more)

### Community 1 - "TujumanRepository"
Cohesion: 0.11
Nodes (6): resolveDailyTujumanPuzzle(), tujumanViewerCanHoldDaily(), TujumanUseCases, TujumanRepository, TujumanPuzzleSnapshot, TujumanController

### Community 2 - "tujuman.use-cases.ts"
Cohesion: 0.09
Nodes (14): encoder, pickPoolCandidate(), sha256Hex(), invalidResponse(), publicPuzzle(), replayFromRow(), serializePlay(), TujumanGuessResult (+6 more)

### Community 3 - "tujuman.repository.impl.ts"
Cohesion: 0.07
Nodes (6): pickSanitizedClue(), sanitizeClueText(), LemmaLookup, TUJUMAN_HISTORY_ROUND_KEY, TUJUMAN_INITIAL_LIVES, TujumanClueKind

### Community 4 - "TujumanRepositoryImpl"
Cohesion: 0.10
Nodes (7): clueGrams(), TujumanPlayRecord, TujumanPoolCandidate, clueHitsBanned(), parseSnapshot(), toPlayRecord(), TujumanRepositoryImpl

### Community 5 - "tujuman.routes.ts"
Cohesion: 0.15
Nodes (5): GuessBody, createPublicTujumanRoutes(), json(), okUnknown, tujumanGuessBodySchema

## Knowledge Gaps
- **31 isolated node(s):** `{ parsed }`, `PUZZLE_ID`, `WORD_ID`, `LANG_ID`, `{ parsed }` (+26 more)
  These have ≤1 connection - possible missing edges. (Counts symbols only; 82 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **1 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `TujumanRepository` connect `TujumanRepository` to `tujuman.use-cases.ts`, `tujuman.repository.impl.ts`, `TujumanRepositoryImpl`?**
  _High betweenness centrality (0.208) - this node is a cross-community bridge._
- **Why does `TujumanRepositoryImpl` connect `TujumanRepositoryImpl` to `tujuman.e2e.test.ts`, `TujumanRepository`, `tujuman.repository.impl.ts`?**
  _High betweenness centrality (0.186) - this node is a cross-community bridge._
- **Why does `TujumanPuzzleSnapshot` connect `TujumanRepository` to `tujuman.e2e.test.ts`, `tujuman.use-cases.ts`, `tujuman.repository.impl.ts`, `TujumanRepositoryImpl`?**
  _High betweenness centrality (0.080) - this node is a cross-community bridge._
- **Are the 9 inferred relationships involving `resolveDailyTujumanPuzzle()` (e.g. with `.backfillDailyAssignment()` and `.claimDailyAssignment()`) actually correct?**
  _`resolveDailyTujumanPuzzle()` has 9 INFERRED edges - model-reasoned connections that need verification._
- **What connects `{ parsed }`, `PUZZLE_ID`, `WORD_ID` to the rest of the system?**
  _31 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `tujuman.e2e.test.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.057692307692307696 - nodes in this community are weakly interconnected._
- **Should `TujumanRepository` be split into smaller, more focused modules?**
  _Cohesion score 0.10952380952380952 - nodes in this community are weakly interconnected._