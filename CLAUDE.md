@agents.md

## Before committing

Run `bun run check && bun run lint && bun run check:tests && bun run test:coverage && bun run test:visual && bun run test:e2e`
and fix anything they report — CI runs the same checks plus
`bun run build && bun run check:bundle`. `test:e2e` rebuilds in `--mode e2e`,
so run `build` and `check:bundle` after it, not before. Use `bun run format`
rather than formatting by hand.
