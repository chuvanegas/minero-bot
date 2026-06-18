require("dotenv").config();

function parseMiners() {
  const miners = [];
  // Busca MINER_1_URL, MINER_2_URL, ... hasta que no encuentre más
  for (let i = 1; i <= 50; i++) {
    const url = process.env[`MINER_${i}_URL`];
    if (!url) continue;
    const name = process.env[`MINER_${i}_NAME`] || `Minero ${i}`;
    // Limpia una posible barra final
    miners.push({ id: i, name, url: url.replace(/\/+$/, "") });
  }
  return miners;
}

const config = {
  telegramToken: process.env.TELEGRAM_TOKEN,
  allowedChatId: process.env.ALLOWED_CHAT_ID
    ? String(process.env.ALLOWED_CHAT_ID)
    : null,
  btcAddress: process.env.BTC_ADDRESS || null,
  miners: parseMiners(),
  pollIntervalMinutes: Number(process.env.POLL_INTERVAL_MINUTES || 3),
  tempWarn: Number(process.env.TEMP_WARN || 68),
  tempCritical: Number(process.env.TEMP_CRITICAL || 75),
  shareTimeoutMinutes: Number(process.env.SHARE_TIMEOUT_MINUTES || 15),
};

function validate() {
  const errors = [];
  if (!config.telegramToken || config.telegramToken.includes("AAAAA")) {
    errors.push("Falta TELEGRAM_TOKEN (créalo con @BotFather).");
  }
  if (!config.allowedChatId) {
    errors.push("Falta ALLOWED_CHAT_ID (escríbele a @userinfobot).");
  }
  if (!config.btcAddress || !config.btcAddress.startsWith("bc1")) {
    errors.push("Falta BTC_ADDRESS válida (tu dirección bc1... de Blue Wallet).");
  }
  if (config.miners.length === 0) {
    console.warn(
      "[aviso] No definiste mineros (MINER_1_URL...). El bot funcionará solo con datos del pool."
    );
  }
  return errors;
}

module.exports = { config, validate };
