const axios = require("axios");
const { parseHashrateString } = require("./format");

// Consulta las estadísticas de tu dirección en solo.ckpool.org.
// ESTA es la fuente clave: agrupa TODOS tus mineros (porque comparten
// la misma dirección BTC) y funciona desde cualquier red, sin VPN.
// Devuelve hashrate combinado, mejores shares y workers activos.
async function getPoolStats(address) {
  try {
    const { data } = await axios.get(
      `https://solo.ckpool.org/users/${address}`,
      { timeout: 10000, headers: { Accept: "application/json" } }
    );

    const workers = Array.isArray(data.worker)
      ? data.worker.map((w) => ({
          name: w.workername || "—",
          hashHps: parseHashrateString(w.hashrate5m || w.hashrate1m),
          lastShare: Number(w.lastshare) || 0,
          bestEver: Number(w.bestever) || 0,
        }))
      : [];

    return {
      online: true,
      hashHps5m: parseHashrateString(data.hashrate5m),
      hashHps1hr: parseHashrateString(data.hashrate1hr),
      hashHps1d: parseHashrateString(data.hashrate1d),
      workerCount: Number(data.workers) || workers.length,
      shares: Number(data.shares) || 0,
      bestShare: Number(data.bestshare) || 0, // mejor share reciente
      bestEver: Number(data.bestever) || 0, // mejor share histórico
      lastShare: Number(data.lastshare) || 0,
      workers,
    };
  } catch (err) {
    return { online: false, error: err.code || err.message };
  }
}

// Dificultad actual de la red Bitcoin. Si tu mejor share la iguala
// o supera, ¡encontraste un bloque! Usamos blockchain.info con
// fallback a mempool.space.
async function getNetworkDifficulty() {
  try {
    const { data } = await axios.get(
      "https://blockchain.info/q/getdifficulty",
      { timeout: 8000 }
    );
    const d = Number(data);
    if (d > 0) return d;
    throw new Error("respuesta vacía");
  } catch (e) {
    try {
      const { data } = await axios.get(
        "https://mempool.space/api/v1/mining/difficulty-adjustments/1m",
        { timeout: 8000 }
      );
      // El último registro trae la dificultad
      if (Array.isArray(data) && data.length && data[0][3]) {
        return Number(data[0][3]);
      }
    } catch (e2) {
      /* ignora */
    }
    return null;
  }
}

module.exports = { getPoolStats, getNetworkDifficulty };
