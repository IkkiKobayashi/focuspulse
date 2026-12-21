import { createApp } from './app.js';
import { getSessionSecret } from './auth.js';

getSessionSecret(); // fail fast if production has no SESSION_SECRET

const port = Number(process.env.PORT) || 3001;
const { app } = createApp();

app.listen(port, () => {
  console.log(`FocusPulse API running on http://localhost:${port}`);
});
