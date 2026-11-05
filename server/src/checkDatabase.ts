import { defaultDatabasePath } from "./database.ts";
import { inspectDatabase } from "./databaseCheck.ts";

const path = process.env.DB_PATH ?? defaultDatabasePath;

try {
  const report = inspectDatabase(path);
  console.log(JSON.stringify({ database: path, ...report }, null, 2));
  if (!report.ok) {
    process.exitCode = 1;
  }
} catch (error) {
  console.error(
    "Não foi possível verificar o banco existente:",
    error instanceof Error ? error.message : "falha desconhecida",
  );
  process.exitCode = 1;
}
