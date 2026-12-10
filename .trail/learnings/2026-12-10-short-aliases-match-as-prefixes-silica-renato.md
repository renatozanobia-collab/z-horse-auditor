---
title: "Short aliases match as prefixes: 'silica' caught 'silicato' until silicates got their own entry"
author: Renato
date: 2026-12-10
branch: main
cost: { minutes: 146, tokens: 2323123 }
id: l-73b7b53c
scope: repo
status: active
src: agent
touches:
  - data/evidence.json
  - data/market.json
  - public/evidencias.html
  - public/index.html
  - public/mercado.html
  - public/revisao.html
  - scripts/market-status.ts
  - server.ts
  - src/analyze.ts
  - test/engine.test.ts
---

## Decided
- Silicon dioxide ("sílica", E 551) and silicates/talc have separate additive entries (`dioxido-silicio`, `silicatos`). Plain "sílica" on a label means the carrier. The active `silicio` (orthosilicic acid) deliberately has no "sílica" alias.

## Watch out
- matchActive in src/analyze.ts matches aliases longer than 4 characters as word prefixes. "silica" therefore also matched "Silicato de cálcio" and "Silicato de magnésio / talco" and pointed them at the silicon dioxide entry.
- When you add a short common stem as an alias, run `bun scripts/market-status.ts` and look for market names that now land on the wrong entry. If some do, give those names an entry of their own with longer aliases, so the longer alias wins.
