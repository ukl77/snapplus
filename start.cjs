
const { spawn } = require("child_process");

const server = spawn("node", ["server.js"], {
  stdio: "inherit"
});

const bot = spawn("node", ["bot.js"], {
  stdio: "inherit"
});

console.log("Serveur et bot en cours de démarrage !");

for (const process of [server, bot]) {
  process.on("exit", (code) => {
    console.log("Un processus s'est arrêté :", code);

    server.kill();
    bot.kill();
  });
}
