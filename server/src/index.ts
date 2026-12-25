import { app, webDist } from "./app.js";
import { config } from "./config.js";
import { isLoopbackHost } from "./guard.js";
import { log } from "./logger.js";

app.listen(config.port, config.host, () => {
  const mode = config.mock ? "MOCK (canned plans)" : config.hasCredentials ? `live (${config.model}, effort ${config.effort})` : "demo (no Claude credentials: samples only)";
  const shownHost = config.host.includes(":") ? `[${config.host}]` : config.host;
  log.info(`BuildGuide server on http://${shownHost}:${config.port} — mode: ${mode}`);
  if (!isLoopbackHost(shownHost) && !config.allowedHosts.length) {
    log.warn("HOST is reachable from other machines, but the API still answers this machine only. Set BUILDGUIDE_ALLOWED_HOSTS to open it.");
  }
  log.info(`data dir: ${config.dataDir}${webDist ? `, serving client from ${webDist}` : ", client not built (use npm run dev)"}`);
});
