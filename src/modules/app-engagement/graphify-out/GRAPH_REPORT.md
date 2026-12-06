# Graph Report - app-engagement  (2026-12-06)

## Corpus Check
- 12 files · ~2,933 words
- Verdict: corpus is large enough that graph structure adds value.

## Summary
- 107 nodes · 214 edges · 7 communities (5 shown, 2 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 3 edges (avg confidence: 0.8)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `b719484d`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- AppEngagementRepository
- app-engagement.repository.impl.ts
- app-engagement.routes.ts
- wib.ts
- app-engagement.e2e.test.ts
- app-engagement.validator.ts
- app-engagement.controller.ts

## God Nodes (most connected - your core abstractions)
1. `AppEngagementRepository` - 13 edges
2. `TopUserSort` - 10 edges
3. `AppEngagementRepositoryImpl` - 8 edges
4. `EngagementStats` - 7 edges
5. `TopUserRow` - 7 edges
6. `windowStartFromDays()` - 7 edges
7. `RecordAppSessionUseCase` - 6 edges
8. `AppSessionInput` - 6 edges
9. `wibDateString()` - 6 edges
10. `AppEngagementController` - 6 edges

## Surprising Connections (you probably didn't know these)
- `GetTopUsersInput` --references--> `TopUserSort`  [EXTRACTED]
  api/src/modules/app-engagement/application/use-cases/get-app-engagement-top-users.use-case.ts → api/src/modules/app-engagement/domain/entities/app-engagement.entity.ts
- `AppEngagementRepositoryImpl` --implements--> `AppEngagementRepository`  [EXTRACTED]
  api/src/modules/app-engagement/infrastructure/app-engagement.repository.impl.ts → api/src/modules/app-engagement/domain/repositories/app-engagement.repository.ts

## Import Cycles
- None detected.

## Communities (7 total, 2 thin omitted)

### Community 0 - "AppEngagementRepository"
Cohesion: 0.13
Nodes (6): ALLOWED_DAYS, GetAppEngagementStatsUseCase, GetAppEngagementTopUsersUseCase, RecordAppSessionCommand, RecordAppSessionUseCase, AppEngagementRepository

### Community 1 - "app-engagement.repository.impl.ts"
Cohesion: 0.22
Nodes (8): ALLOWED_DAYS, GetTopUsersInput, AppSessionInput, DailyEngagementPoint, EngagementStats, PeakHourRow, TopUserRow, TopUserSort

### Community 2 - "app-engagement.routes.ts"
Cohesion: 0.17
Nodes (6): createAdminAppEngagementRoutes(), createAppEngagementPublicRoutes(), json(), sessionDeviceLimit, sessionIpLimit, sessionUserLimit

### Community 3 - "wib.ts"
Cohesion: 0.24
Nodes (8): lastNDaysWib(), shiftCalendarDate(), startOfWibDayUtc(), wibDateString(), wibHour(), windowStartFromDays(), AppEngagementRepositoryImpl, shiftNext()

### Community 5 - "app-engagement.validator.ts"
Cohesion: 0.17
Nodes (10): appEngagementDaysQuerySchema, dailyPointSchema, engagementStatsResponseSchema, isoDate, peakSchema, recordAppSessionBodySchema, recordAppSessionResponseSchema, topUserSchema (+2 more)

## Knowledge Gaps
- **8 isolated node(s):** `{ parsed }`, `ALLOWED_DAYS`, `ALLOWED_DAYS`, `RecordAppSessionCommand`, `isoDate` (+3 more)
  These have ≤1 connection - possible missing edges. (Counts symbols only; 32 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **2 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `TopUserSort` connect `app-engagement.repository.impl.ts` to `app-engagement.controller.ts`?**
  _High betweenness centrality (0.107) - this node is a cross-community bridge._
- **Why does `AppEngagementRepository` connect `AppEngagementRepository` to `app-engagement.repository.impl.ts`, `wib.ts`?**
  _High betweenness centrality (0.094) - this node is a cross-community bridge._
- **Why does `AppEngagementRepositoryImpl` connect `wib.ts` to `AppEngagementRepository`, `app-engagement.repository.impl.ts`?**
  _High betweenness centrality (0.043) - this node is a cross-community bridge._
- **What connects `{ parsed }`, `ALLOWED_DAYS`, `ALLOWED_DAYS` to the rest of the system?**
  _8 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `AppEngagementRepository` be split into smaller, more focused modules?**
  _Cohesion score 0.13438735177865613 - nodes in this community are weakly interconnected._