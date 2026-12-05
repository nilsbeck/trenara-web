@agents.md

## Before committing

Run `bun run check && bun run lint && bun run check:tests && bun run test:coverage && bun run test:visual && bun run test:e2e`
and fix anything they report — CI runs the same checks plus
`bun run build && bun run check:bundle`. `test:e2e` rebuilds in `--mode e2e`,
so run `build` and `check:bundle` after it, not before. Use `bun run format`
rather than formatting by hand.

## Before opening a pull request

Fill in `.github/pull_request_template.md`: it is the "Done means" list from
agents.md §9, by kind of change. Walk every section that applies rather than
relying on CI — CI proves the commands pass, not that a new endpoint has its
limiter, a new view its view-model, or a new colour its words. Anything the
maintainer has to do by hand goes under "Maintainer actions" there and in the
reply (agents.md §1).
