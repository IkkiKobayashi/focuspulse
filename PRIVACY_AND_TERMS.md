# Privacy & Terms — Pace

## Privacy Notice

- **Local-first storage:** Accounts, plans, timebox blocks, preferences, parked thoughts, and streaks are stored locally in the app's SQLite database on the host running Pace.
- **Passwords:** Passwords are salted and hashed using `scrypt` before storage; plaintext passwords are never saved or logged.
- **Optional AI providers:** By default, Pace runs its local rule-based planner and sends no task data to external services. If a host configures `GEMINI_API_KEY` or `OPENAI_API_KEY`, task text submitted to the plan generator is sent to that configured provider strictly to break tasks into timeboxed blocks.
- **Preferences:** Theme and accessibility preferences are stored both locally in browser storage (`pace_prefs`) and on your account record.

## Terms of Use

- Pace is provided as-is for personal study and productivity planning.
- Always back up important task lists or schedules independently if you rely on them for deadlines.
