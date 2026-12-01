/**
 * Planificateur des tâches récurrentes (service « scheduler » de docker compose).
 * Appelle les routes /api/cron du portail avec `Authorization: Bearer $CRON_SECRET` :
 *   - synchronisation Netwo toutes les SYNC_INTERVAL_MINUTES minutes (15 par défaut) ;
 *   - clôture mensuelle le 1er du mois à CLOSE_MONTH_AT (« 00:05 » par défaut, heure de TZ).
 * Les tâches sont exécutées l'une après l'autre, jamais en parallèle.
 */

const APP_URL = (process.env.APP_URL || "http://app:3000").replace(/\/$/, "");
const SECRET = process.env.CRON_SECRET;
const SYNC_EVERY = Number(process.env.SYNC_INTERVAL_MINUTES || 15);
const [CLOSE_H, CLOSE_M] = (process.env.CLOSE_MONTH_AT || "00:05").split(":").map(Number);

if (!SECRET || SECRET === "change-me") {
  console.error("[scheduler] CRON_SECRET absent ou laissé à « change-me » : arrêt.");
  process.exit(1);
}
if (!Number.isInteger(SYNC_EVERY) || SYNC_EVERY < 1 || SYNC_EVERY > 60) {
  console.error(`[scheduler] SYNC_INTERVAL_MINUTES invalide : ${process.env.SYNC_INTERVAL_MINUTES}`);
  process.exit(1);
}

let queue = Promise.resolve();

function run(task) {
  queue = queue.then(async () => {
    const started = Date.now();
    try {
      const res = await fetch(`${APP_URL}/api/cron/${task}`, {
        method: "POST",
        headers: { authorization: `Bearer ${SECRET}` },
        signal: AbortSignal.timeout(15 * 60_000),
      });
      const body = (await res.text()).slice(0, 2000);
      const log = res.ok ? console.log : console.error;
      log(`[scheduler] ${task} → HTTP ${res.status} en ${Date.now() - started} ms ${body}`);
    } catch (e) {
      console.error(`[scheduler] ${task} en échec :`, e instanceof Error ? e.message : e);
    }
  });
}

let lastMinute = "";

function tick() {
  const now = new Date();
  const minuteKey = `${now.getFullYear()}-${now.getMonth()}-${now.getDate()}T${now.getHours()}:${now.getMinutes()}`;
  if (minuteKey === lastMinute) return;
  lastMinute = minuteKey;

  if (now.getDate() === 1 && now.getHours() === CLOSE_H && now.getMinutes() === CLOSE_M) run("close-month");
  if (now.getMinutes() % SYNC_EVERY === 0) run("sync-netwo");
}

console.log(
  `[scheduler] démarré : ${APP_URL}, synchro toutes les ${SYNC_EVERY} min, ` +
    `clôture le 1er à ${String(CLOSE_H).padStart(2, "0")}:${String(CLOSE_M).padStart(2, "0")} (TZ=${process.env.TZ ?? "UTC"})`,
);
run("sync-netwo");
setInterval(tick, 15_000);

for (const signal of ["SIGTERM", "SIGINT"]) {
  process.on(signal, () => {
    console.log(`[scheduler] ${signal} reçu, arrêt.`);
    process.exit(0);
  });
}
