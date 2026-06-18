const { config } = require("../config");
const { getAllMiners } = require("./axeos");
const { getPoolStats, getNetworkDifficulty } = require("./pool");
const { fmtHashrate, fmtDiff, tempEmoji, minutesSince } = require("./format");

// Estado entre revisiones, para no spamear alertas repetidas
const state = {
  minerDown: {}, // { [name]: bool }  -> minero local inalcanzable
  minerHot: {}, // { [name]: bool }   -> minero por encima de TEMP_WARN
  poolDown: false, // pool sin shares recientes
  bestEverSeen: 0, // mejor share histórica vista
  blockAnnounced: false,
};

// Calcula tiempo promedio esperado para un bloque y probabilidad diaria
function odds(hashHps, networkDifficulty) {
  if (!hashHps || !networkDifficulty) return null;
  const expectedSeconds = (networkDifficulty * Math.pow(2, 32)) / hashHps;
  const secondsPerDay = 86400;
  const perDay = 1 - Math.exp(-secondsPerDay / expectedSeconds);
  const years = expectedSeconds / (secondsPerDay * 365);
  const oneInDays = perDay > 0 ? Math.round(1 / perDay) : Infinity;
  return { expectedSeconds, years, perDay, oneInDays };
}

// Ejecuta una ronda de chequeo. Recibe un "notify(text)" para mandar alertas.
async function runCheck(notify) {
  const [miners, pool, netDiff] = await Promise.all([
    getAllMiners(config.miners),
    config.btcAddress
      ? getPoolStats(config.btcAddress)
      : Promise.resolve({ online: false }),
    getNetworkDifficulty(),
  ]);

  // 1) Caídas / recuperación de cada minero local
  for (const m of miners) {
    const was = state.minerDown[m.name] || false;
    if (!m.online && !was) {
      state.minerDown[m.name] = true;
      await notify(`🔴 *${m.name}* no responde (${m.error}). Revisa corriente/WiFi.`);
    } else if (m.online && was) {
      state.minerDown[m.name] = false;
      await notify(`🟢 *${m.name}* volvió a estar en línea.`);
    }

    // 2) Temperatura
    if (m.online) {
      const hot = state.minerHot[m.name] || false;
      if (m.temp >= config.tempCritical) {
        await notify(
          `🔥 *${m.name}* CRÍTICO: ${m.temp}°C (límite ${config.tempCritical}°C). ¡Mejora la ventilación ya!`
        );
        state.minerHot[m.name] = true;
      } else if (m.temp >= config.tempWarn && !hot) {
        state.minerHot[m.name] = true;
        await notify(`🟡 *${m.name}* caliente: ${m.temp}°C.`);
      } else if (m.temp < config.tempWarn - 2 && hot) {
        state.minerHot[m.name] = false;
        await notify(`🟢 *${m.name}* temperatura normal otra vez: ${m.temp}°C.`);
      }
    }
  }

  // 3) Pool: ¿llegan shares?
  if (pool.online) {
    const mins = minutesSince(pool.lastShare);
    if (mins > config.shareTimeoutMinutes && !state.poolDown) {
      state.poolDown = true;
      await notify(
        `⚠️ El pool no recibe una share desde hace ${Math.round(
          mins
        )} min. Posible caída de los mineros.`
      );
    } else if (mins <= config.shareTimeoutMinutes && state.poolDown) {
      state.poolDown = false;
      await notify("🟢 El pool vuelve a recibir shares. Todo en orden.");
    }

    // 4) Nueva mejor share histórica (te vas acercando)
    if (pool.bestEver > state.bestEverSeen && state.bestEverSeen > 0) {
      const pct = netDiff ? (pool.bestEver / netDiff) * 100 : null;
      await notify(
        `📈 ¡Nuevo récord de share! ${fmtDiff(pool.bestEver)}` +
          (pct ? ` (${pct.toExponential(2)}% de un bloque).` : ".")
      );
    }
    state.bestEverSeen = Math.max(state.bestEverSeen, pool.bestEver);

    // 5) ¡BLOQUE! La mejor share igualó o superó la dificultad de red
    if (netDiff && pool.bestEver >= netDiff && !state.blockAnnounced) {
      state.blockAnnounced = true;
      await notify(
        "🎉🎉🎉 *¡ENCONTRASTE UN BLOQUE!* 🎉🎉🎉\n\n" +
          `Tu mejor share (${fmtDiff(pool.bestEver)}) superó la dificultad de la red.\n` +
          "Revisa tu Blue Wallet: deberían llegar ~3.125 BTC.\n¡FELICIDADES! 🍀₿"
      );
    }
  }

  return { miners, pool, netDiff };
}

module.exports = { runCheck, odds, state };
