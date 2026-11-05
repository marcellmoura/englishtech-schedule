import { defaultDatabasePath, openDatabase } from "./database.ts";
import { seedDemoScenarios } from "./demoScenarios.ts";

const path = process.env.DB_PATH ?? defaultDatabasePath;
const database = openDatabase(path);

try {
  console.log(JSON.stringify(await seedDemoScenarios(database)));
  console.log(
    "Cenários fictícios preparados. Dados existentes preservados; datas não são redefinidas ao repetir.",
  );
} finally {
  database.close();
}
