const TelegramBot = require("node-telegram-bot-api");
const cron = require("node-cron");
const express = require("express");
const path = require("path");

const { config, validate } = require("./config");
const { getAllMiners } = require("./lib/axeos");
const { getPoolStats, getNetworkDifficulty } = require("./lib/pool");
const { runCheck, odds } = require("./lib/monitor");
const {
  fmtHashrate,
  fmtDiff,
  fmtUptime,
  tempEmoji,
  minutesSince,
} = require("./lib/format");

// --- Arranque y validación ---
const errors = validate();
if (errors.length) {
  console.error("No puedo arrancar. Corrige el .env:\n- " + errors.join("\n- "));
  process.exit(1);
}

// ============ TELEGRAM ============
const bot = new TelegramBot(config.telegramToken, { polling: true });
console.log("⛏️  minero-bot en marcha. Esperando mensajes...");

function authorized(msg) {
  return String(msg.chat.id) === config.allowedChatId;
}

async function notify(text) {
  try {
    await bot.sendMessage(config.allowedChatId, text, { parse_mode: "Markdown" });
  } catch (e) {
    console.error("Error enviando alerta:", e.message);
  }
}

// Datos en bruto — usados por la web y por los comandos de Telegram
async function fetchAllData() {
  const [miners, pool, netDiff] = await Promise.all([
    getAllMiners(config.miners),
    config.btcAddress ? getPoolStats(config.btcAddress) : { online: false },
    getNetworkDifficulty(),
  ]);
  const totalLocalHps = miners.reduce((a, m) => a + (m.online ? m.hashHps : 0), 0);
  const hashForOdds = pool.online
    ? pool.hashHps1d || pool.hashHps5m || totalLocalHps
    : totalLocalHps;
  return { miners, pool, netDiff, oddsResult: odds(hashForOdds, netDiff) };
}

async function buildStatus() {
  const { miners, pool, netDiff, oddsResult } = await fetchAllData();
  let txt = "⛏️ *ESTADO DE TUS MINEROS*\n\n";
  for (const m of miners) {
    if (m.online) {
      const e = tempEmoji(m.temp, config.tempWarn, config.tempCritical);
      txt += `${e} *${m.name}* (${m.model})\n`;
      txt += `   ${fmtHashrate(m.hashHps)} · ${m.temp}°C · ${m.power.toFixed(0)}W\n`;
      txt += `   Mejor share: ${m.bestDiff} · Up: ${fmtUptime(m.uptimeSeconds)}\n\n`;
    } else {
      txt += `🔴 *${m.name}* — sin conexión (${m.error})\n\n`;
    }
  }
  if (pool.online) {
    txt += "🌊 *Pool solo.ckpool.org*\n";
    txt += `   Hashrate (5m): ${fmtHashrate(pool.hashHps5m)}\n`;
    txt += `   Hashrate (1d): ${fmtHashrate(pool.hashHps1d)}\n`;
    txt += `   Workers activos: ${pool.workerCount}\n`;
    txt += `   Mejor share histórica: ${fmtDiff(pool.bestEver)}\n`;
    const mins = minutesSince(pool.lastShare);
    txt += `   Última share: hace ${isFinite(mins) ? Math.round(mins) + " min" : "—"}\n`;
    if (netDiff) {
      const pct = (pool.bestEver / netDiff) * 100;
      txt += `   Dificultad red: ${fmtDiff(netDiff)} (vas ${pct.toExponential(2)}%)\n`;
    }
    txt += "\n";
    if (oddsResult) {
      txt += "🎰 *Probabilidad de bloque*\n";
      txt += `   1 en ${oddsResult.oneInDays.toLocaleString("es-CO")} por día\n`;
      txt += `   Promedio estadístico: ~${Math.round(oddsResult.years).toLocaleString("es-CO")} años\n`;
    }
  } else if (config.btcAddress) {
    txt += "🌊 Pool: aún sin datos (puede tardar tras la 1ª share).\n";
  }
  return txt;
}

// ============ COMANDOS TELEGRAM ============

bot.onText(/\/start|\/help/, (msg) => {
  if (!authorized(msg)) return;
  bot.sendMessage(
    msg.chat.id,
    "👋 *Minero-bot* listo.\n\n" +
      "Comandos:\n" +
      "/status — reporte completo\n" +
      "/hashrate — hashrate combinado y por equipo\n" +
      "/temp — temperaturas\n" +
      "/pool — estado en solo.ckpool.org\n" +
      "/odds — probabilidad de ganar un bloque\n\n" +
      "Además te aviso solo si un equipo se cae, se calienta, " +
      "o si encuentras un bloque 🎉",
    { parse_mode: "Markdown" }
  );
});

bot.onText(/\/status/, async (msg) => {
  if (!authorized(msg)) return;
  bot.sendChatAction(msg.chat.id, "typing");
  try {
    bot.sendMessage(msg.chat.id, await buildStatus(), { parse_mode: "Markdown" });
  } catch (e) {
    bot.sendMessage(msg.chat.id, "❌ Error: " + e.message);
  }
});

bot.onText(/\/hashrate/, async (msg) => {
  if (!authorized(msg)) return;
  bot.sendChatAction(msg.chat.id, "typing");
  const [miners, pool] = await Promise.all([
    getAllMiners(config.miners),
    config.btcAddress ? getPoolStats(config.btcAddress) : { online: false },
  ]);
  let txt = "⚡ *HASHRATE*\n\n";
  let total = 0;
  for (const m of miners) {
    if (m.online) { total += m.hashHps; txt += `• ${m.name}: ${fmtHashrate(m.hashHps)}\n`; }
    else txt += `• ${m.name}: 🔴 sin conexión\n`;
  }
  txt += `\n*Local sumado:* ${fmtHashrate(total)}`;
  if (pool.online) txt += `\n*Pool (1d):* ${fmtHashrate(pool.hashHps1d)}`;
  bot.sendMessage(msg.chat.id, txt, { parse_mode: "Markdown" });
});

bot.onText(/\/temp/, async (msg) => {
  if (!authorized(msg)) return;
  bot.sendChatAction(msg.chat.id, "typing");
  const miners = await getAllMiners(config.miners);
  let txt = "🌡️ *TEMPERATURAS*\n\n";
  for (const m of miners) {
    if (m.online) {
      const e = tempEmoji(m.temp, config.tempWarn, config.tempCritical);
      txt += `${e} ${m.name}: ${m.temp}°C (VR ${m.vrTemp}°C) · fan ${m.fanrpm} rpm\n`;
    } else {
      txt += `🔴 ${m.name}: sin conexión\n`;
    }
  }
  bot.sendMessage(msg.chat.id, txt, { parse_mode: "Markdown" });
});

bot.onText(/\/pool/, async (msg) => {
  if (!authorized(msg)) return;
  if (!config.btcAddress) return bot.sendMessage(msg.chat.id, "No configuraste BTC_ADDRESS.");
  bot.sendChatAction(msg.chat.id, "typing");
  const [pool, netDiff] = await Promise.all([getPoolStats(config.btcAddress), getNetworkDifficulty()]);
  if (!pool.online) return bot.sendMessage(msg.chat.id, "Pool sin datos todavía.");
  let txt = "🌊 *SOLO.CKPOOL.ORG*\n\n";
  txt += `Hashrate 5m: ${fmtHashrate(pool.hashHps5m)}\n`;
  txt += `Hashrate 1d: ${fmtHashrate(pool.hashHps1d)}\n`;
  txt += `Workers: ${pool.workerCount}\n`;
  txt += `Shares: ${pool.shares.toLocaleString("es-CO")}\n`;
  txt += `Mejor share histórica: ${fmtDiff(pool.bestEver)}\n`;
  if (netDiff) {
    txt += `Dificultad de red: ${fmtDiff(netDiff)}\n`;
    txt += `Progreso a un bloque: ${((pool.bestEver / netDiff) * 100).toExponential(2)}%\n`;
  }
  if (pool.workers.length) {
    txt += "\n*Por worker:*\n";
    for (const w of pool.workers) txt += `• ${w.name}: ${fmtHashrate(w.hashHps)}\n`;
  }
  bot.sendMessage(msg.chat.id, txt, { parse_mode: "Markdown" });
});

bot.onText(/\/odds/, async (msg) => {
  if (!authorized(msg)) return;
  bot.sendChatAction(msg.chat.id, "typing");
  const { pool, netDiff, miners, oddsResult } = await fetchAllData();
  let hps = 0;
  if (pool.online) hps = pool.hashHps1d || pool.hashHps5m;
  if (!hps) hps = miners.reduce((a, m) => a + (m.online ? m.hashHps : 0), 0);
  const o = oddsResult;
  if (!o) return bot.sendMessage(msg.chat.id, "Aún no tengo hashrate ni dificultad para calcular.");
  bot.sendMessage(
    msg.chat.id,
    "🎰 *PROBABILIDAD DE BLOQUE*\n\n" +
      `Hashrate usado: ${fmtHashrate(hps)}\n` +
      `Dificultad de red: ${fmtDiff(netDiff)}\n\n` +
      `Por día: *1 en ${o.oneInDays.toLocaleString("es-CO")}*\n` +
      `Promedio estadístico: *~${Math.round(o.years).toLocaleString("es-CO")} años*\n\n` +
      "_Recuerda: es lotería. Podrías pegar mañana o nunca. El premio son ~3.125 BTC._ 🍀",
    { parse_mode: "Markdown" }
  );
});

// ============ WEB SERVER ============
const app = express();
const PORT = process.env.PORT || 3000;
const WEB_PASSWORD = process.env.WEB_PASSWORD || null;

function checkAuth(req, res, next) {
  if (!WEB_PASSWORD) return next();
  const token = req.query.token || req.headers["x-token"];
  if (token === WEB_PASSWORD) return next();
  res.status(401).json({ error: "No autorizado. Agrega ?token=TU_PASSWORD a la URL." });
}

app.use(express.static(path.join(__dirname, "public")));

app.get("/api/status", checkAuth, async (req, res) => {
  try {
    const { miners, pool, netDiff, oddsResult } = await fetchAllData();
    res.json({
      ts: Date.now(),
      miners: miners.map((m) => ({
        ...m,
        tempLevel:
          m.online
            ? m.temp >= config.tempCritical
              ? "critical"
              : m.temp >= config.tempWarn
              ? "warn"
              : "ok"
            : "offline",
        uptimeFmt: m.online ? fmtUptime(m.uptimeSeconds) : null,
      })),
      pool: pool.online
        ? {
            ...pool,
            hashHps5mFmt: fmtHashrate(pool.hashHps5m),
            hashHps1dFmt: fmtHashrate(pool.hashHps1d),
            bestEverFmt: fmtDiff(pool.bestEver),
            minutesSinceShare: minutesSince(pool.lastShare),
            blockProgress: netDiff ? (pool.bestEver / netDiff) * 100 : null,
          }
        : { online: false },
      netDiff,
      netDiffFmt: netDiff ? fmtDiff(netDiff) : null,
      odds: oddsResult,
      cfg: { tempWarn: config.tempWarn, tempCritical: config.tempCritical },
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.listen(PORT, () => console.log(`🌐 Dashboard en http://localhost:${PORT}`));

// ============ MONITOREO AUTOMÁTICO ============
const schedule = `*/${config.pollIntervalMinutes} * * * *`;
cron.schedule(schedule, async () => {
  try {
    await runCheck(notify);
  } catch (e) {
    console.error("Error en chequeo automático:", e.message);
  }
});
console.log(`🔁 Revisión automática cada ${config.pollIntervalMinutes} min activada.`);

process.on("SIGINT", () => {
  console.log("\nApagando minero-bot...");
  bot.stopPolling();
  process.exit(0);
});
