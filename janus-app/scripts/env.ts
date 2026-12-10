import { existsSync, readFileSync } from "node:fs";
/** Load .env.local then .env for scripts run outside Next. Existing variables win. */
for (const f of [".env.local", ".env"]) {
  if (!existsSync(f)) continue;
  for (const line of readFileSync(f, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m || process.env[m[1]] !== undefined) continue;
    process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
}
// Allow a keypair file instead of pasting the secret into .env
if (!process.env.KEEPER_SECRET_KEY && process.env.KEEPER_KEYPAIR_PATH && existsSync(process.env.KEEPER_KEYPAIR_PATH)) {
  process.env.KEEPER_SECRET_KEY = readFileSync(process.env.KEEPER_KEYPAIR_PATH, "utf8").trim();
}
