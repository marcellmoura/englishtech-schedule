import { createApp } from "./app.ts";
import { defaultDatabasePath, openDatabase } from "./database.ts";

const port = Number(process.env.PORT ?? "3000");

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT deve ser um número inteiro entre 1 e 65535.");
}

const host = process.env.HOST ?? "127.0.0.1";
const databasePath = process.env.DB_PATH ?? defaultDatabasePath;
const database = openDatabase(databasePath);

const server = createApp(database).listen(port, host, () => {
  console.log(`API EnglishTech: http://${host}:${port}`);
});

server.on("error", (error) => {
  console.error("Não foi possível iniciar a API:", error.message);
  database.close();
  process.exitCode = 1;
});

function shutdown() {
  server.close(() => database.close());
}

process.once("SIGINT", shutdown);

process.once("SIGTERM", shutdown);
