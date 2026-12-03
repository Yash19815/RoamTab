# Documentation

For setup and daily use, start with the [project README](../README.md).

## Guides

| Task | Read |
| --- | --- |
| Set up a tracker or enter expenses | [Quick start](../README.md#quick-start) |
| Filter spending, inspect a participant, or download a statement | [Expense Review](../README.md#expense-review-and-statement-downloads) |
| Enable guided mobile entry, budgets, and recovery | [Mobile workbook upgrade](../README.md#mobile-workbook-upgrade) |
| Understand calculations, triggers, archives, or recovery state | [Architecture reference](architecture.md) |
| Run local tests or check a live workbook | [Tests and release checks](../tests/README.md) |
| Configure the template/main upload hook | [Pre-push runbook](pre-push-setup.md) |
| Prepare a demo or announcement | [Marketing draft](marketing.md) |
| Contribute a change | [Repository guidelines](../AGENTS.md) |

## Verification status

On 2026-12-03, all 296 local tests passed. Commit `77ac9be` was pushed to GitHub, and clasp reported successful uploads to the template and main Apps Script projects.

Upload success does not verify workbook behavior. Google permissions, trigger delivery, native Android/iPhone rendering, and Google's PDF conversion remain unchecked. The [release checklist](../tests/README.md#mobile-workbook-tests-and-release-checks) lists the live checks.

## Design records

These files preserve design decisions and dated verification results. Use the guides above for current behavior.

| Record | Contents |
| --- | --- |
| [Mobile workbook design](plans/mobile-expense-workbook.md) | Approved scope, accepted limits, and review decisions from 2026-11-15 |
| [Mobile implementation record](plans/mobile-expense-implementation.md) | Implementation sequence, outcomes, and the historical 288-test run |
| [Settlement design](plans/optimal-settlements.md) | Exact minimum-transfer algorithm and payment explanations |

## File locations

Keep runtime files at the repository root for Apps Script uploads. `docs/` holds guides and drafts; `docs/plans/` holds design records. `tests/README.md` documents verification beside the tests.

Put generated preview HTML/PDF/PNG files in ignored `tests/previews/`. Keep selected documentation screenshots in `assets/`. Generate HTML with `node tests/preview-pdf.cjs`; PDF and PNG exports need a separate browser print or render step.
