import * as fs from "fs";
import * as path from "path";
import { TechStack } from "shared/types";

export class TechStackDetector {
  constructor(private rootPath: string) {}

  async detect(): Promise<TechStack> {
    const stack: TechStack = {
      language: [],
      frameworks: [],
      databases: [],
      testingLibraries: [],
      buildTools: [],
      packageManager: "",
    };

    // ─── Package manager ───────────────────────────────────────────
    if (this.exists("yarn.lock")) stack.packageManager = "yarn";
    else if (this.exists("pnpm-lock.yaml")) stack.packageManager = "pnpm";
    else if (this.exists("package-lock.json")) stack.packageManager = "npm";
    else if (this.exists("bun.lockb")) stack.packageManager = "bun";
    else if (this.exists("Pipfile.lock")) stack.packageManager = "pipenv";
    else if (this.exists("poetry.lock")) stack.packageManager = "poetry";
    else if (this.exists("go.mod")) stack.packageManager = "go modules";
    else if (this.exists("Cargo.toml")) stack.packageManager = "cargo";

    // ─── Language detection ────────────────────────────────────────
    if (this.exists("tsconfig.json") || this.exists("package.json")) {
      const pkgJson = this.readJson("package.json");
      if (pkgJson) {
        const deps = {
          ...pkgJson.dependencies,
          ...pkgJson.devDependencies,
        };

        if (deps["typescript"]) stack.language.push("TypeScript");
        else stack.language.push("JavaScript");

        // Frameworks
        if (deps["next"]) stack.frameworks.push("Next.js");
        if (deps["react"]) stack.frameworks.push("React");
        if (deps["vue"]) stack.frameworks.push("Vue.js");
        if (deps["@angular/core"]) stack.frameworks.push("Angular");
        if (deps["svelte"]) stack.frameworks.push("Svelte");
        if (deps["express"]) stack.frameworks.push("Express");
        if (deps["fastify"]) stack.frameworks.push("Fastify");
        if (deps["@nestjs/core"]) stack.frameworks.push("NestJS");
        if (deps["hono"]) stack.frameworks.push("Hono");
        if (deps["koa"]) stack.frameworks.push("Koa");
        if (deps["remix"]) stack.frameworks.push("Remix");
        if (deps["nuxt"]) stack.frameworks.push("Nuxt.js");
        if (deps["astro"]) stack.frameworks.push("Astro");
        if (deps["@tanstack/react-query"]) stack.frameworks.push("TanStack Query");
        if (deps["trpc"]) stack.frameworks.push("tRPC");
        if (deps["graphql"]) stack.frameworks.push("GraphQL");

        // Databases
        if (deps["prisma"] || deps["@prisma/client"]) stack.databases.push("Prisma");
        if (deps["drizzle-orm"]) stack.databases.push("Drizzle");
        if (deps["typeorm"]) stack.databases.push("TypeORM");
        if (deps["mongoose"]) stack.databases.push("MongoDB/Mongoose");
        if (deps["pg"] || deps["postgres"]) stack.databases.push("PostgreSQL");
        if (deps["mysql2"]) stack.databases.push("MySQL");
        if (deps["better-sqlite3"] || deps["sqlite3"]) stack.databases.push("SQLite");
        if (deps["redis"] || deps["ioredis"]) stack.databases.push("Redis");
        if (deps["@supabase/supabase-js"]) stack.databases.push("Supabase");
        if (deps["firebase"]) stack.databases.push("Firebase");

        // Testing
        if (deps["jest"] || deps["@jest/core"]) stack.testingLibraries.push("Jest");
        if (deps["vitest"]) stack.testingLibraries.push("Vitest");
        if (deps["mocha"]) stack.testingLibraries.push("Mocha");
        if (deps["@playwright/test"]) stack.testingLibraries.push("Playwright");
        if (deps["cypress"]) stack.testingLibraries.push("Cypress");
        if (deps["@testing-library/react"]) stack.testingLibraries.push("Testing Library");

        // Build tools
        if (deps["vite"]) stack.buildTools.push("Vite");
        if (deps["webpack"]) stack.buildTools.push("webpack");
        if (deps["turbo"]) stack.buildTools.push("Turborepo");
        if (deps["esbuild"]) stack.buildTools.push("esbuild");
        if (deps["rollup"]) stack.buildTools.push("Rollup");
        if (deps["tsup"]) stack.buildTools.push("tsup");
        if (deps["nx"]) stack.buildTools.push("Nx");
      }
    }

    // ─── Python ───────────────────────────────────────────────────
    if (this.exists("requirements.txt") || this.exists("pyproject.toml") || this.exists("setup.py")) {
      stack.language.push("Python");

      const reqs = this.readText("requirements.txt") || "";
      const pyproject = this.readText("pyproject.toml") || "";
      const combined = reqs + pyproject;

      if (/fastapi/i.test(combined)) stack.frameworks.push("FastAPI");
      if (/flask/i.test(combined)) stack.frameworks.push("Flask");
      if (/django/i.test(combined)) stack.frameworks.push("Django");
      if (/sqlalchemy/i.test(combined)) stack.databases.push("SQLAlchemy");
      if (/pymongo/i.test(combined)) stack.databases.push("MongoDB");
      if (/pytest/i.test(combined)) stack.testingLibraries.push("pytest");
      if (/celery/i.test(combined)) stack.frameworks.push("Celery");
      if (/pydantic/i.test(combined)) stack.frameworks.push("Pydantic");
      if (/langchain/i.test(combined)) stack.frameworks.push("LangChain");
    }

    // ─── Go ───────────────────────────────────────────────────────
    if (this.exists("go.mod")) {
      stack.language.push("Go");
      const goMod = this.readText("go.mod") || "";
      if (/gin-gonic/i.test(goMod)) stack.frameworks.push("Gin");
      if (/echo/i.test(goMod)) stack.frameworks.push("Echo");
      if (/fiber/i.test(goMod)) stack.frameworks.push("Fiber");
    }

    // ─── Rust ─────────────────────────────────────────────────────
    if (this.exists("Cargo.toml")) {
      stack.language.push("Rust");
      const cargo = this.readText("Cargo.toml") || "";
      if (/axum/i.test(cargo)) stack.frameworks.push("Axum");
      if (/actix/i.test(cargo)) stack.frameworks.push("Actix-web");
    }

    // ─── Docker / Infra ───────────────────────────────────────────
    if (this.exists("Dockerfile")) stack.buildTools.push("Docker");
    if (this.exists("docker-compose.yml") || this.exists("docker-compose.yaml"))
      stack.buildTools.push("Docker Compose");

    return stack;
  }

  private exists(filename: string): boolean {
    return fs.existsSync(path.join(this.rootPath, filename));
  }

  private readJson(filename: string): any | null {
    try {
      const text = fs.readFileSync(path.join(this.rootPath, filename), "utf-8");
      return JSON.parse(text);
    } catch {
      return null;
    }
  }

  private readText(filename: string): string | null {
    try {
      return fs.readFileSync(path.join(this.rootPath, filename), "utf-8");
    } catch {
      return null;
    }
  }
}
