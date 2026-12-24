import os from "node:os";
import path from "node:path";
import { defineConfig } from "drizzle-kit";

function getDefaultDbPath(): string {
  const home = os.homedir();
  switch (process.platform) {
    case "darwin":
      return path.join(home, "Library", "Application Support", "indoor-trainer", "radball-trainer.db");
    case "win32":
      return path.join(
        process.env.APPDATA ?? path.join(home, "AppData", "Roaming"),
        "indoor-trainer",
        "radball-trainer.db",
      );
    default:
      return path.join(
        process.env.XDG_CONFIG_HOME ?? path.join(home, ".config"),
        "indoor-trainer",
        "radball-trainer.db",
      );
  }
}

export default defineConfig({
  dialect: "sqlite",
  schema: "./src/main/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    url: process.env.DRIZZLE_DB_URL || getDefaultDbPath(),
  },
});
