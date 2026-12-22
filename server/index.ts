import { createApp } from './app.js';

const { app } = createApp();
const port = Number(process.env.PORT) || 3001;

app.listen(port, () => {
  console.log(`Pace API running on http://localhost:${port}`);
});
