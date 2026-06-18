const axios = require("axios");

// Consulta la API local de AxeOS de un minero.
// Endpoint estándar: http://<ip>/api/system/info
// Devuelve un objeto normalizado, o { online: false } si no responde.
async function getMinerInfo(miner) {
  try {
    const { data } = await axios.get(`${miner.url}/api/system/info`, {
      timeout: 8000,
    });

    // AxeOS reporta hashRate en GH/s -> lo pasamos a H/s
    const hashHps = (Number(data.hashRate) || 0) * 1e9;

    return {
      online: true,
      name: miner.name,
      hostname: data.hostname || miner.name,
      model: data.ASICModel || "—",
      hashHps,
      temp: Number(data.temp) || 0,
      vrTemp: Number(data.vrTemp) || 0,
      power: Number(data.power) || 0,
      fanrpm: Number(data.fanrpm) || 0,
      fanspeed: Number(data.fanspeed) || 0,
      frequency: Number(data.frequency) || 0,
      sharesAccepted: Number(data.sharesAccepted) || 0,
      sharesRejected: Number(data.sharesRejected) || 0,
      bestDiff: data.bestDiff || "—",
      bestSessionDiff: data.bestSessionDiff || "—",
      uptimeSeconds: Number(data.uptimeSeconds) || 0,
      overheat: Boolean(data.overheat_mode),
      stratumURL: data.stratumURL || "—",
    };
  } catch (err) {
    return {
      online: false,
      name: miner.name,
      url: miner.url,
      error: err.code || err.message,
    };
  }
}

async function getAllMiners(miners) {
  return Promise.all(miners.map((m) => getMinerInfo(m)));
}

module.exports = { getMinerInfo, getAllMiners };
