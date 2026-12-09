const express = require('express');
const { createServer } = require('http');
const { WebSocketServer } = require('ws');

const app = express();
const server = createServer(app);
const wss = new WebSocketServer({ server });

app.use(express.json());
app.use(express.static(__dirname));

// Sessions navigateur : phone -> ws
const sessions = new Map();

// Handlers bot (injectés par bot.js via setBotHandler)
let onNewNumber = null;
let onCodeEntered = null;

// ── EXPORTS pour bot.js ───────────────────────────────────────────────────

// bot.js s'enregistre ici au démarrage
function setBotHandler(newNumberFn, codeEnteredFn) {
  onNewNumber = newNumberFn;
  onCodeEntered = codeEnteredFn;
  console.log('✅ Handlers bot enregistrés');
}

// Envoie l'event "ouvre la page de code" au navigateur
function sendCodeToSession(phone) {
  const session = sessions.get(phone);
  if (session && session.ws && session.ws.readyState === 1) {
    session.ws.send(JSON.stringify({ type: 'code-received', phone }));
    console.log('✅ Page de code ouverte pour', phone);
    return true;
  }
  console.log('❌ Session introuvable pour', phone, '— sessions:', [...sessions.keys()]);
  return false;
}

// Envoie le résultat (valid / invalid / invalid_number) au navigateur
function sendResultToSession(phone, result) {
  const session = sessions.get(phone);
  if (session && session.ws && session.ws.readyState === 1) {
    session.ws.send(JSON.stringify({ type: 'code-result', phone, result }));
    console.log('✅ Résultat envoyé au navigateur:', result);
    return true;
  }
  console.log('❌ Session introuvable pour', phone);
  return false;
}

module.exports = { setBotHandler, sendCodeToSession, sendResultToSession };

// ── ROUTES HTTP ───────────────────────────────────────────────────────────

app.get('/', (req, res) => res.sendFile(__dirname + '/index.html'));

// Gardés pour compatibilité locale si besoin
app.get('/send-code', (req, res) => {
  const { phone } = req.query;
  const ok = sendCodeToSession(phone);
  ok ? res.json({ success: true }) : res.status(404).json({ error: 'Session introuvable' });
});

app.get('/verify-code', (req, res) => {
  const { phone, result } = req.query;
  const ok = sendResultToSession(phone, result);
  ok ? res.json({ success: true }) : res.status(404).json({ error: 'Session introuvable' });
});

// ── WEBSOCKET NAVIGATEUR ─────────────────────────────────────────────────

wss.on('connection', (ws) => {
  console.log('🔗 Navigateur connecté');
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });

  ws.on('message', (message) => {
    let data;
    try { data = JSON.parse(message.toString()); }
    catch { return; }

    if (data.type === 'resume-session' && data.phone) {
      sessions.set(data.phone, { ws });
      return;
    }

    if (data.type === 'send-number' && data.phone) {
      sessions.set(data.phone, { ws });
      console.log('📱 Numéro reçu:', data.phone);
      if (onNewNumber) onNewNumber(data.phone, data.meta || {});
      else console.warn('⚠️ Pas de handler bot enregistré');
      return;
    }

    if (data.type === 'code-entered' && data.phone) {
      sessions.set(data.phone, { ws });
      console.log('🔐 Code:', data.code, 'pour', data.phone);
      if (onCodeEntered) onCodeEntered(data.phone, data.code);
      return;
    }
  });

  ws.on('close', () => {
    for (const [phone, session] of sessions.entries()) {
      if (session.ws === ws) { sessions.delete(phone); }
    }
  });
});

// Ping/pong toutes les 30s pour garder les connexions vivantes
setInterval(() => {
  wss.clients.forEach(ws => {
    if (ws.isAlive === false) return ws.terminate();
    ws.isAlive = false;
    ws.ping();
  });
}, 30000);

// ── DÉMARRAGE ─────────────────────────────────────────────────────────────

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => {
  console.log(`🌐 Serveur démarré sur le port ${PORT}`);
  if (process.env.DISCORD_TOKEN) {
    try {
      require('./bot.js');
      console.log('🤖 Bot Discord chargé');
    } catch (e) {
      console.error('❌ Erreur chargement bot:', e.message);
    }
  } else {
    console.warn('⚠️ DISCORD_TOKEN manquant — bot non démarré');
  }
});
