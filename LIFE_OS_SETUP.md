# Life OS Plane UI Setup

This repository is a Life OS fork of upstream Plane. It keeps Plane as the
work-surface UI and adds Life OS routes, project/wiki chat surfaces, bridge
proxying, Codex actions, and attachment/status controls.

## Clone

```bash
git clone https://github.com/IzyGolstein/life-os-plane.git
cd life-os-plane
```

## Local Web UI

Plane expects Node.js 22.18+ and pnpm 11.3.0.

```bash
corepack enable pnpm
pnpm install --frozen-lockfile
```

Run the web app:

```bash
VITE_LIFE_OS_PLANE_MODE=1 \
VITE_LIFE_OS_BRIDGE_TARGET=http://127.0.0.1:8765 \
VITE_API_PROXY_TARGET=http://127.0.0.1:8765 \
pnpm --filter=web dev
```

The web UI listens on `http://127.0.0.1:3000`.

## Life OS Bridge Contract

In Life OS mode, the Vite dev server proxies:

- `/api` and `/auth` to `VITE_API_PROXY_TARGET`
- `/life-api` to `${VITE_LIFE_OS_BRIDGE_TARGET}/api`
- `/life-files` to `VITE_LIFE_OS_BRIDGE_TARGET`

For a full second-brain stack, run the Life OS starter next to this repo:

```bash
git clone https://github.com/IzyGolstein/life-os-second-brain-starter.git
cd life-os-second-brain-starter
python3 scripts/setup_full_stack.py --workspace ~/second-brain-stack --user-id <USER_ID> --with-plane
```

Until the starter points at this fork by default, clone this repository manually
or set the setup script to use `https://github.com/IzyGolstein/life-os-plane.git`
for the Plane checkout.

## Important Boundaries

- Do not commit real `.env` files, tokens, API keys, database dumps, or user
  private Life OS memory.
- The personal Life OS repository remains the canonical second-brain store.
- Plane is a UI/work surface, not the canonical memory store.
- Upstream Plane remains `https://github.com/makeplane/plane`.

## Current Status

This fork was published from Alex's local Plane preview checkout. It includes
local Life OS UI changes and is behind upstream Plane preview; update/rebase
should be handled as a separate reviewable migration.
