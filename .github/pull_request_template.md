<!--
  The checklist is agents.md §9, "Done means". Tick what applies to this
  change and delete the sections that do not; a line left unticked needs a
  reason beside it. CI runs every command below, so a box is about the
  things it cannot see.
-->

## What and why

## How it was verified

<!-- Commands run, the test that failed before a fix, previews opened. -->

## Checklist

**Every change**

- [ ] `bun run check && bun run lint && bun run check:tests && bun run test:coverage && bun run test:visual && bun run test:e2e`, then `bun run build && bun run check:bundle`
- [ ] a bug fix starts with a test that failed on the old code (§9)
- [ ] a changed invariant updates agents.md §3 or §7, and a lint rule if grep can see it (§7)
- [ ] a feature a runner can see is in the `README.md` feature list
- [ ] anything the maintainer must do by hand is listed under "Maintainer actions" below

**A new JSON endpoint**

- [ ] not GET if it changes anything; `requireUser(locals)`; body through `readBody` with every string and array `.max()`ed
- [ ] upstream through `passthrough`, storage through `fromStorage`; reads cached, writes `invalidate`, Supabase writes rate-limited
- [ ] `server.test.ts` beside it: rejected body, happy path, upstream refusal with its status

**A new upstream call or field**

- [ ] `docs/backend-api.md` capture, `types.ts`, the wrapper, a `payloads.test.ts` fixture, and `response-schemas.ts` for a field read off the week, goal or stats
- [ ] a route in `e2e/fake-trenara.ts` if the dashboard reads it

**A new table or column**

- [ ] appended to `migration.sql`, idempotent, and the same in `schema.ts`
- [ ] `user_id INTEGER NOT NULL`, an index led by it, RLS on, `anon`/`authenticated` revoked, a row cap if nothing bounds it
- [ ] the exact SQL is under "Maintainer actions"

**A new component or screen**

- [ ] requests and derived state in a `#lib/stores` view-model with its own test; the view draws (§4)
- [ ] pending, empty and failed each drawn and tested
- [ ] reachable by keyboard and touch, every colour also said in words, axe clean (§4, Accessibility)
- [ ] a state told apart by colour or layout is in a `*.visual.test.ts`, and the new references were looked at
- [ ] a library used on one branch is `import()`ed there

## Maintainer actions

<!-- Migrations (exact SQL), environment variables, dashboard settings. "None" if none. -->
