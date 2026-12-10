/**
 * Alias of /api/keeper/tick for external schedulers (cron-job.org) set up with the older path.
 * Same CRON_SECRET Bearer check, same small JSON response.
 */
export { GET, POST } from "../tick/route";

export const dynamic = "force-dynamic";
export const maxDuration = 60;
