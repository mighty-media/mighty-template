import { expect, test } from "bun:test";
import { pendingMigrations, pooledUrl } from "../lib/database.ts";

test("runs only new migrations, in order", () => {
  const files = ["0002_b.sql", "README.md", "0001_a.sql", "0003_c.sql"];
  expect(pendingMigrations(files, new Set(["0001_a.sql"]))).toEqual(["0002_b.sql", "0003_c.sql"]);
});

test("uses the pooler only for Appwrite hosts", () => {
  expect(pooledUrl("postgresql://a:b@db-x.fra.appwrite.center:5432/db-x?sslmode=require")).toBe(
    "postgresql://a:b@db-x.fra.appwrite.center:6432/db-x?sslmode=require",
  );
  expect(pooledUrl("postgres://a:b@postgres:5432/app")).toBe("postgres://a:b@postgres:5432/app");
});
