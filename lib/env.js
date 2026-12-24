// Loads ai.env / .env when you run `npm start` directly (Docker Compose passes them in itself).
// Values already set in the real environment win.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
for (const name of ["ai.env", ".env"]) {
  const file = path.join(root, name);
  if (fs.existsSync(file) && process.loadEnvFile) process.loadEnvFile(file);
}
