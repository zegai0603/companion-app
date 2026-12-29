# Documentation Hub

Last reviewed: 2026-10-18

This folder is the maintained reference set for the product, repository, and visual direction.

## Structure
- `PRODUCT.md` in the repo root: canonical persistent product and design context used by frontend design workflows
- `DESIGN.md` in the repo root: implementation contract for tokens, primitives and interaction patterns
- `business/business-structure.md`: product intent, user jobs, business entities, flows, and financial rules
- `engineering/project-structure.md`: repository map, runtime ownership, code boundaries, config, and deployment notes
- `design/budget-tracker-style-inspiration.md`: research-backed design direction for future UI work
- `design/design-qa.md`: the latest frontend verification record, with reference captures in `design/references/`

## Update Rules
Update the relevant document whenever code changes affect:

- product behavior or business rules
- Firestore collections, document fields, or scheduled automation
- component ownership or folder structure
- build, deploy, or Firebase configuration
- navigation, theming, layout patterns, or design language

## Preferred Workflow
1. Read this file and the relevant area doc before making a substantial change.
2. Read `PRODUCT.md` before substantial design work.
3. Implement the code change.
4. Update the matching docs in the same turn so they stay truthful.
5. Prefer editing the existing document over creating overlapping notes.

## Notes
- Treat these docs as more current than the root `README.md` when there is a mismatch.
- Keep documentation inside `docs/` unless the user explicitly requests a separate artifact elsewhere.
- When long-lived design context changes, update `PRODUCT.md` in the same turn.
