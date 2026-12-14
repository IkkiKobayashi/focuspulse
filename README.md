# FocusPulse — Energy-Matched AI Timeboxer

FocusPulse turns a messy task list into realistic 10–25 minute micro-blocks matched to your current energy level and available time window, paired with a live focus countdown timer and SQLite persistence.

## Why It's Built This Way
- **Energy-first pacing:** Low energy front-loads quick wins; medium energy balances warm-ups and breaks; high energy prioritizes deep build sprints.
- **Zero-key local mode + real AI support:** Runs out of the box with a deterministic local planner, and automatically upgrades to **Gemini** (`GEMINI_API_KEY`) or **OpenAI** (`OPENAI_API_KEY`) when configured.
- **Full-stack TypeScript & SQLite:** React 19 + Vite + Tailwind CSS v4 frontend paired with an Express 5 REST API and Node's built-in `node:sqlite` (`DatabaseSync`).

## Tech Stack
- **Frontend:** React, TypeScript, Tailwind CSS v4, Lucide Icons
- **Backend:** Node.js, Express, `node:sqlite`
- **Testing & CI:** Vitest, Supertest, GitHub Actions, Docker

## Quick Start

```bash
npm install
npm run dev
```

- Frontend runs on `http://localhost:5173`
- API server runs on `http://localhost:3001`

### Optional AI API Configuration
Copy `.env.example` to `.env` and add either key:

```env
GEMINI_API_KEY=your_key_here
# or
OPENAI_API_KEY=your_key_here
```

## Scripts
- `npm run dev` — Start Vite frontend + Express API concurrently
- `npm test` — Run unit & API integration tests (Vitest + Supertest)
- `npm run lint` — TypeScript strict typecheck
- `npm run build` — Build frontend bundle and compile server TypeScript
- `npm start` — Serve production API + built frontend on port `3001`

## API Endpoints
- `GET /api/health` — Health & active AI provider mode
- `GET /api/plans/today` — Latest active schedule and 7-day streak summary
- `GET /api/plans` — Recent saved schedules
- `POST /api/plans/generate` — Break down a brain dump into energy-matched blocks
- `PATCH /api/blocks/:id` — Toggle completion or update block minutes
- `POST /api/plans/:id/blocks` — Add a manual micro-step
- `DELETE /api/blocks/:id` — Remove a block

## License & Privacy
- Licensed under the [MIT License](./LICENSE).
- See [Privacy Policy & Terms of Use](./PRIVACY_AND_TERMS.md) for local SQLite storage and optional AI API provider details.

