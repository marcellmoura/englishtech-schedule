import { defaultDatabasePath, openDatabase } from "./database.ts";
import { seedDemoLessons } from "./demoLessons.ts";
import { seedDemoUsers } from "./demoUsers.ts";

const path = process.env.DB_PATH ?? defaultDatabasePath;
const database = openDatabase(path);

try {
  const inserted = await seedDemoUsers(database);
  const lessons = seedDemoLessons(database);
  console.log(`${lessons} aula(s) fictícia(s) criada(s); aulas existentes preservadas.`);
  console.log(
    `${inserted} usuário(s) fictício(s) criado(s). Usuários existentes foram preservados.`,
  );
} finally {
  database.close();
}
