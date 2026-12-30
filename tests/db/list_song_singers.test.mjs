import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const root = resolve(".");
const sqlFiles = [
  "tests/db/list_song_singers_fixture.sql",
  "supabase/migrations/20261230072513_add_list_song_singers.sql",
  "supabase/migrations/20261230072611_harden_band_list_item_singer_privileges.sql",
  "supabase/migrations/20261230190000_add_manual_band_people_roster.sql",
  "tests/db/list_song_singers_behavior.sql"
];

if (!process.env.PGHOST || !process.env.PGDATABASE || !process.env.PGPASSWORD) {
  throw new Error("Set PGHOST, PGDATABASE and PGPASSWORD to a disposable PostgreSQL test database.");
}

for (const relativePath of sqlFiles) {
  console.log("\n=== " + relativePath + " ===");
  execFileSync("psql", [
    "--no-psqlrc", "--set", "ON_ERROR_STOP=1", "--file", resolve(root, relativePath)
  ], { env: process.env, stdio: "inherit" });
}

console.log("\nOK: per-list song singer database regressions passed.");
