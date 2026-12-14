# Privacy Policy & Terms of Use — FocusPulse

**Last updated:** December 7, 2026

## 1. Local-First Data Storage
FocusPulse stores your task lists, generated timebox plans, and focus-streak check-ins in a local SQLite database (`./data/focuspulse.db`) on the machine running the app. When no external AI API key is configured, no task data leaves your machine.

## 2. Optional Third-Party AI Providers
If you voluntarily set `GEMINI_API_KEY` or `OPENAI_API_KEY` in your `.env` file, the task text you submit to **Break down & timebox** is sent to the corresponding API provider solely to generate your timeboxed schedule. Avoid submitting sensitive secrets, passwords, or private personal identifiers when using external AI providers.

## 3. Terms of Use
FocusPulse is provided as open-source software under the [MIT License](./LICENSE) "as is", without warranty of any kind. It is a personal planning and productivity aid and does not provide medical, psychological, or professional advice.
