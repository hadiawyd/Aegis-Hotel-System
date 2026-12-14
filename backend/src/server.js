import 'dotenv/config';

for (const name of ['JWT_SECRET', 'CNIC_ENCRYPTION_KEY']) {
  if (!process.env[name]) {
    console.error(`Missing required environment variable: ${name}`);
    process.exit(1);
  }
}

// imported after the env check, so a missing variable fails fast with a clear message
const { default: app } = await import('./app.js');

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => {
  console.log(`Aegis API listening on http://localhost:${port}`);
});
