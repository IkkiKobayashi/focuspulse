import { createApp } from './app.js';
import { getSessionSecret } from './auth.js';

getSessionSecret(); // Fail fast in production if SESSION_SECRET is missing

const { app } = createApp();
const port = Number(process.env.PORT) || 3001;

app.listen(port, () => {
  console.log(`Pace API running on http://localhost:${port}`);
});
