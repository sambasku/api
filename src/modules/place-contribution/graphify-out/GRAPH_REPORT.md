# Graph Report - place-contribution  (2026-12-14)

## Corpus Check
- 7 files · ~3,985 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 130 nodes · 231 edges · 7 communities (3 shown, 4 thin omitted)
- Extraction: 91% EXTRACTED · 9% INFERRED · 0% AMBIGUOUS · INFERRED: 21 edges (avg confidence: 0.81)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `124f7fe7`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- place-contribution.controller.ts
- place-contribution-content-links.test.ts
- place-contribution.routes.ts
- PlaceContributionUseCases
- PlaceContributionRepositoryImpl
- place-contribution.repository.impl.ts

## God Nodes (most connected - your core abstractions)
1. `PlaceContributionUseCases` - 21 edges
2. `PlaceContributionRepositoryImpl` - 13 edges
3. `PlaceContribution` - 9 edges
4. `PlaceContributionController` - 9 edges
5. `ContributionPayload` - 6 edges
6. `composePlaceRejectDisplay()` - 5 edges
7. `mapRow()` - 5 edges
8. `serialize()` - 5 edges
9. `submitContributionBodySchema` - 5 edges
10. `makeUseCases()` - 3 edges

## Surprising Connections (you probably didn't know these)
- `makeUseCases()` --calls--> `PlaceContributionUseCases`  [EXTRACTED]
  api/src/modules/place-contribution/__tests__/unit/place-contribution-content-links.test.ts → api/src/modules/place-contribution/application/place-contribution.use-cases.ts
- `decisionCopy()` --calls--> `composePlaceRejectDisplay()`  [EXTRACTED]
  api/src/modules/place-contribution/application/place-contribution.use-cases.ts → api/src/modules/place-contribution/domain/place-reject-reason.ts
- `serialize()` --calls--> `composePlaceRejectDisplay()`  [EXTRACTED]
  api/src/modules/place-contribution/presentation/v1/place-contribution.controller.ts → api/src/modules/place-contribution/domain/place-reject-reason.ts

## Import Cycles
- None detected.

## Communities (7 total, 4 thin omitted)

### Community 1 - "place-contribution.controller.ts"
Cohesion: 0.12
Nodes (7): decisionCopy(), composePlaceRejectDisplay(), PlaceContributionController, serialize(), toPayload(), contributionStatusQuerySchema, submitContributionBodySchema

### Community 3 - "place-contribution.routes.ts"
Cohesion: 0.11
Nodes (9): PLACE_REJECT_REASON_CODES, PLACE_REJECT_REASON_LABELS, PlaceRejectReasonCode, createAdminPlaceContributionRoutes(), createPlaceContributionRoutes(), idParam, json(), okItem (+1 more)

### Community 4 - "PlaceContributionUseCases"
Cohesion: 0.26
Nodes (3): PlaceContributionUseCases, ContributionPayload, PlaceContribution

## Knowledge Gaps
- **7 isolated node(s):** `PlaceRejectReasonCode`, `PLACE_REJECT_REASON_LABELS`, `ContributionStatus`, `idParam`, `okItem` (+2 more)
  These have ≤1 connection - possible missing edges. (Counts symbols only; 53 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **4 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `PlaceContributionUseCases` connect `PlaceContributionUseCases` to `place-contribution.use-cases.ts`, `place-contribution.controller.ts`, `place-contribution-content-links.test.ts`, `PlaceContributionRepositoryImpl`?**
  _High betweenness centrality (0.185) - this node is a cross-community bridge._
- **Why does `PlaceContributionRepositoryImpl` connect `PlaceContributionRepositoryImpl` to `place-contribution.use-cases.ts`, `place-contribution-content-links.test.ts`, `PlaceContributionUseCases`, `place-contribution.repository.impl.ts`?**
  _High betweenness centrality (0.102) - this node is a cross-community bridge._
- **Why does `PlaceContributionController` connect `place-contribution.controller.ts` to `place-contribution.routes.ts`, `PlaceContributionRepositoryImpl`?**
  _High betweenness centrality (0.049) - this node is a cross-community bridge._
- **What connects `PlaceRejectReasonCode`, `PLACE_REJECT_REASON_LABELS`, `ContributionStatus` to the rest of the system?**
  _7 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `place-contribution.use-cases.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.09090909090909091 - nodes in this community are weakly interconnected._
- **Should `place-contribution.controller.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.12121212121212122 - nodes in this community are weakly interconnected._
- **Should `place-contribution-content-links.test.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.09523809523809523 - nodes in this community are weakly interconnected._