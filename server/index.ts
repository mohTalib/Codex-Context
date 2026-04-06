/**
 * ProjectBrain AI – Optional Local HTTP Server
 * Exposes core engine over REST so external tools can query it.
 *
 * Usage:
 *   node out/server/index.js --port=7734 --storage=/path/to/db --apiKey=sk-ant-...
 */

import * as http from "http";
import * as url  from "url";
import * as path from "path";
import * as fs   from "fs";

import { getDb }          from "../storage/db";
import { GraphRepo }      from "../storage/repositories/graphRepo";
import { EmbeddingRepo }  from "../storage/repositories/embeddingRepo";
import { MemoryRepo }     from "../storage/repositories/memoryRepo";
import { ReadmeRepo }     from "../storage/repositories/readmeRepo";
import { ClaudeClient }   from "../core/ai/claudeClient";
import { MemoryManager }  from "../core/memory/memoryManager";

const DEFAULT_PORT = 7734;

async function main() {
  const args       = process.argv.slice(2);
  const port       = parseInt(arg(args, "--port") || String(DEFAULT_PORT), 10);
  const storagePath = arg(args, "--storage") || path.join(process.cwd(), ".projectbrain");
  const apiKey     = arg(args, "--apiKey") || process.env.ANTHROPIC_API_KEY || "";

  if (!apiKey) {
    console.error("ERROR: Anthropic API key required. Pass --apiKey=sk-ant-... or set ANTHROPIC_API_KEY");
    process.exit(1);
  }

  if (!fs.existsSync(storagePath)) fs.mkdirSync(storagePath, { recursive: true });

  const db           = getDb(storagePath);
  const graphRepo    = new GraphRepo(db);
  const embeddingRepo = new EmbeddingRepo(db);
  const memoryRepo   = new MemoryRepo(db);
  const readmeRepo   = new ReadmeRepo(db);
  const claude       = new ClaudeClient(apiKey);
  const manager      = new MemoryManager(graphRepo, embeddingRepo, memoryRepo, readmeRepo, claude);

  const server = http.createServer(async (req, res) => {
    const parsed   = url.parse(req.url || "/", true);
    const pathname = parsed.pathname || "/";

    res.setHeader("Content-Type", "application/json");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");

    if (req.method === "OPTIONS") { res.writeHead(204); res.end(); return; }

    try {
      // GET /health
      if (pathname === "/health" && req.method === "GET") {
        respond(res, 200, { status: "ok", stats: manager.getStats() });
        return;
      }

      // GET /graph
      if (pathname === "/graph" && req.method === "GET") {
        const graph = graphRepo.getFullGraph();
        respond(res, 200, { nodes: graph.nodes.length, edges: graph.edges.length });
        return;
      }

      // POST /context  { prompt }
      if (pathname === "/context" && req.method === "POST") {
        const body = await readBody(req);
        const { prompt } = JSON.parse(body);
        if (!prompt) { respond(res, 400, { error: "prompt required" }); return; }
        const context = await manager.buildContext(prompt);
        respond(res, 200, context);
        return;
      }

      // GET /memory?q=keyword
      if (pathname === "/memory" && req.method === "GET") {
        const q = parsed.query["q"] as string | undefined;
        const entries = q ? manager.searchMemory(q) : manager.getRecentMemory(20);
        respond(res, 200, { entries });
        return;
      }

      // GET /decisions
      if (pathname === "/decisions" && req.method === "GET") {
        respond(res, 200, { decisions: manager.getRecentDecisions(20) });
        return;
      }

      // POST /decision  { description, rationale, filesChanged? }
      if (pathname === "/decision" && req.method === "POST") {
        const body = await readBody(req);
        const { description, rationale, filesChanged } = JSON.parse(body);
        if (!description) { respond(res, 400, { error: "description required" }); return; }
        const d = manager.recordDecision(description, rationale || "", filesChanged || []);
        respond(res, 201, d);
        return;
      }

      // GET /readmes
      if (pathname === "/readmes" && req.method === "GET") {
        respond(res, 200, { count: manager.getStats().readmeCount });
        return;
      }

      respond(res, 404, { error: "Not found" });
    } catch (err: any) {
      console.error("Server error:", err);
      respond(res, 500, { error: err.message });
    }
  });

  server.listen(port, "127.0.0.1", () => {
    console.log(`✅ ProjectBrain API server → http://127.0.0.1:${port}`);
    console.log(`   Storage: ${storagePath}`);
    console.log(`   API: /health /graph /context /memory /decisions /decision /readmes`);
  });
}

function arg(args: string[], key: string): string | undefined {
  return args.find((a) => a.startsWith(key + "="))?.split("=").slice(1).join("=");
}

function respond(res: http.ServerResponse, status: number, body: object) {
  res.writeHead(status);
  res.end(JSON.stringify(body, null, 2));
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks).toString()));
    req.on("error", reject);
  });
}

main().catch((err) => { console.error("Fatal:", err); process.exit(1); });
