# Pace

**Match your tasks to the energy you have right now.**

Pace is a full-stack energy-matched timeboxing workspace designed to help students and developers turn messy task lists into calm, realistic sprints—with a reactive companion, switchable pastel themes, and a zero-clutter daily ritual.

## Features

- **Pace Coach AI agent (`POST /api/agent/chat`):** Built with **Vercel AI SDK v7** (`ToolLoopAgent`, `tool`, `isStepCount`) and **Vercel AI Gateway** (`anthropic/claude-sonnet-5.6` default). Uses typed tools to inspect today's schedule, add/edit/remove blocks, shift timestamps to now, re-pace remaining work, build new plans, and park thoughts—falling back seamlessly to local smart actions when no Gateway credentials are configured.
- **Username & password authentication** with salted `scrypt` password hashing, `HttpOnly` signed session cookies, recovery-code password reset, and clear live password rules (8+ characters, letters, uppercase letter, and number).
- **Reactive companion (`PaceBuddy`)** that adapts its expression and pose to your energy level (cozy/rested for Low, cheerful for Medium, locked-in for High) and timer state (focused while ticking, celebrating on completion).
- **3 switchable pastel frosted-glass themes** (**Mint**, **Sunset Peach**, **Soft Sky**) plus **Timer chime** and **Reduce effects** toggles persisted per account.
- **Above-the-fold Today workspace:** Active Block hero card, live local-time schedule, and accurate weekday streak tracker front and center—with the task builder tucked cleanly inside a `+ New plan` modal.
- **Flexible schedule controls:** Inline block editing, drag-and-drop and Up/Down reordering with automatic timestamp cascading, **Shift to now**, context-aware action buttons (`Start break`, `Warm up`, `Focus`), and mid-day **Re-pace** to gently slice unfinished blocks without wiping completed work.
- **Upgraded Focus Timer:** Primary `Start / Pause` button with secondary `Finish block`, `Up next` queue, **Zen mode**, **Park a thought** quick-capture inbox, persistent floating mini-timer pill, live browser tab title countdown, optional gentle Web Audio chime, end-of-block celebration with `Start next block` / `+5m more`, single-row preset duration picker (`15m`, `25m`, `45m`, `1h`, `2h`, `Custom` up to 8h), and keyboard shortcuts (`Space`, `R`).
- **Actionable Saved Plans:** 3 built-in starter templates (*Gentle Reset · 45m*, *Steady Study · 1h 30m*, *Deep Build · 3h*), energy filter, expandable block previews, **Use today**, **Duplicate**, **Pin**, and inline **Delete** confirmation.

## Tech Stack

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Vite, Nunito, Lucide Icons
- **Backend:** Express 5, TypeScript, Node built-in `node:sqlite`
- **Testing:** Vitest & Supertest

## Local Setup

```bash
npm install
npm run dev
```

- **Web app:** http://localhost:5173
- **API:** http://localhost:3001

Optional environment variables (`.env.example`):

- `GEMINI_API_KEY` or `OPENAI_API_KEY` — enables AI-assisted task breakdown (runs fully locally with smart rule-based pacing when unset).
- `SESSION_SECRET` — secret used to sign session cookies.
- `DB_PATH` — path to SQLite database file (defaults to `data/focuspulse.db` for seamless backward compatibility).

## Verification

```bash
npm run lint
npm test
npm run build
```

## License

MIT — see [LICENSE](LICENSE) and [PRIVACY_AND_TERMS.md](PRIVACY_AND_TERMS.md).
