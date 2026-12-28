import fs from 'node:fs';
import path from 'node:path';
import { createApp } from './app.js';
import { getSessionSecret } from './auth.js';
import { isSupabaseConfigured } from './supabase.js';

function loadEnvFile(filename: string): void {
  const filePath = path.join(process.cwd(), filename);
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIdx = line.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

loadEnvFile('.env.local');
loadEnvFile('.env');

if (!isSupabaseConfigured()) {
  getSessionSecret(); // Fail fast in production local SQLite mode if SESSION_SECRET is missing
}

const { app } = createApp();
const port = Number(process.env.PORT) || 3001;

app.listen(port, () => {
  console.log(
    `Pace API running on http://localhost:${port} (${isSupabaseConfigured() ? 'Supabase' : 'SQLite'} mode)`
  );
});
