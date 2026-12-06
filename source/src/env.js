// Loads .env (built into Node 22, no dotenv package needed).
try {
  process.loadEnvFile('.env');
} catch {
  // No .env file: rely on real environment variables.
}
