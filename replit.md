# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Traffic Bot web app for generating organic-looking traffic to a target website.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)
- **Frontend**: React + Vite (traffic-bot artifact)

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/api-server run dev` — run API server locally

## Artifacts

### traffic-bot (React + Vite)
- Preview path: `/`
- Traffic bot dashboard — configure target URL, visits, delays, start/stop
- Anti-detection: rotating user agents, search engine referrers, realistic headers, random delays

### api-server (Express 5)
- Bot routes: POST /api/bot/start, POST /api/bot/stop, GET /api/bot/status, GET /api/bot/history, GET /api/bot/stats
- Bot engine: `artifacts/api-server/src/lib/botEngine.ts`

## Anti-Detection Features

- 10 rotating real browser user agents (Chrome, Firefox, Safari, Edge, Mobile)
- Referrers from Google, Bing, DuckDuckGo, social platforms, and direct
- Realistic browser headers (Accept, Accept-Language, Sec-Fetch-*)
- Random delays between configurable min/max range
- Multi-device simulation (desktop, mobile, tablet)

See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details.
