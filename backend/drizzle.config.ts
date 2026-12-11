import { defineConfig } from "drizzle-kit";

// Migrations use the direct (unpooled) connection.
try {
  process.loadEnvFile(".env");
} catch {
  // on Vercel the variables are already in the environment
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: { url: process.env.DATABASE_URL_UNPOOLED ?? "" },
});
