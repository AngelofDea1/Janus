/**
 * Run the keeper locally or on any server.
 *   npm run keeper          loop every KEEPER_INTERVAL_MIN minutes (default 30)
 *   npm run keeper:once     one cycle, then exit
 *   npm run keeper -- --dry compute only, send nothing
 */
import "./env";
import { tick } from "../lib/server/keeper";

const once = process.argv.includes("--once");
const dryRun = process.argv.includes("--dry");
const every = Number(process.env.KEEPER_INTERVAL_MIN || 30) * 60_000;

async function run() {
  const started = new Date().toISOString();
  try {
    const r = await tick({ dryRun });
    console.log(JSON.stringify({ at: started, ...r }, null, 2));
  } catch (e) {
    console.error(started, "keeper cycle failed:", e instanceof Error ? e.message : e);
  }
}

await run();
if (!once) setInterval(run, every);
