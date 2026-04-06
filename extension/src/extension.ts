import * as vscode from "vscode";
import * as path from "path";
import * as fs from "fs";

import { Logger }          from "extension/src/utils/logger";
import { FileScanner }     from "extension/src/services/fileScanner";
import { ContextInjector } from "extension/src/services/contextInjector";
import { MemoryProvider }  from "extension/src/providers/memoryProvider";
import { GraphProvider }   from "extension/src/providers/graphProvider";
import { analyzeProject }  from "extension/src/commands/analyzeProject";
import { enhancePrompt }   from "extension/src/commands/enhancePrompt";
import { showMemory, recordDecision } from "extension/src/commands/showMemory";

import { getDb, closeDb, resetDb } from "storage/db";
import { GraphRepo }     from "storage/repositories/graphRepo";
import { EmbeddingRepo } from "storage/repositories/embeddingRepo";
import { MemoryRepo }    from "storage/repositories/memoryRepo";
import { ReadmeRepo }    from "storage/repositories/readmeRepo";
import { ClaudeClient }  from "core/ai/claudeClient";
import { MemoryManager } from "core/memory/memoryManager";
import { COMMANDS, VIEWS, CONFIG, AI_README_FILENAME } from "shared/constants";

let memoryManager:     MemoryManager    | null = null;
let contextInjector:   ContextInjector  | null = null;
let watcherDisposable: vscode.Disposable | null = null;
let memoryProvider:    MemoryProvider   | null = null;
let graphProvider:     GraphProvider    | null = null;

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  Logger.initialize();
  Logger.info("ProjectBrain AI: activating...");

  const storagePath = context.globalStorageUri.fsPath;
  if (!fs.existsSync(storagePath)) fs.mkdirSync(storagePath, { recursive: true });

  const db            = getDb(storagePath);
  const graphRepo     = new GraphRepo(db);
  const embeddingRepo = new EmbeddingRepo(db);
  const memoryRepo    = new MemoryRepo(db);
  const readmeRepo    = new ReadmeRepo(db);

  const getApiKey = () => vscode.workspace.getConfiguration().get<string>(CONFIG.CLAUDE_API_KEY, "");
  const makeClaude = () => new ClaudeClient(getApiKey());

  memoryManager = new MemoryManager(graphRepo, embeddingRepo, memoryRepo, readmeRepo, makeClaude());

  const fileScanner   = new FileScanner();
  contextInjector     = new ContextInjector(memoryManager, fileScanner);
  memoryProvider      = new MemoryProvider(memoryManager);
  graphProvider       = new GraphProvider(graphRepo, context);

  const treeView = vscode.window.registerTreeDataProvider(VIEWS.MEMORY_TREE, memoryProvider);

  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusBar.text    = "$(brain) ProjectBrain";
  statusBar.command = COMMANDS.ENHANCE_PROMPT;
  statusBar.tooltip = "Click to enhance AI prompt with project context";
  statusBar.show();

  const cmds: vscode.Disposable[] = [
    vscode.commands.registerCommand(COMMANDS.ANALYZE, async () => {
      const fresh = new MemoryManager(graphRepo, embeddingRepo, memoryRepo, readmeRepo, makeClaude());
      memoryManager = fresh;
      contextInjector = new ContextInjector(fresh, fileScanner);
      await analyzeProject(fresh, fileScanner);
      memoryProvider?.refresh();
    }),

    vscode.commands.registerCommand(COMMANDS.ENHANCE_PROMPT, async () => {
      await enhancePrompt(memoryManager!);
      memoryProvider?.refresh();
    }),

    vscode.commands.registerCommand(COMMANDS.SHOW_MEMORY,     () => showMemory(memoryManager!)),
    vscode.commands.registerCommand(COMMANDS.RECORD_DECISION, () => recordDecision(memoryManager!)),
    vscode.commands.registerCommand(COMMANDS.SHOW_GRAPH,      () => graphProvider?.show()),

    vscode.commands.registerCommand(COMMANDS.REGEN_READMES, async () => {
      const root = fileScanner.getWorkspaceRoot();
      if (!root) { vscode.window.showWarningMessage("No workspace open"); return; }
      await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: "ProjectBrain: Regenerating READMEs..." },
        async () => {
          const count = await memoryManager!.regenerateAllReadmes(root);
          vscode.window.showInformationMessage(`✅ ProjectBrain: ${count} .ai-context.md files updated`);
          memoryProvider?.refresh();
        }
      );
    }),

    vscode.commands.registerCommand(COMMANDS.VIEW_DIR_README, async () => {
      const root   = fileScanner.getWorkspaceRoot();
      const editor = vscode.window.activeTextEditor;
      const dir    = editor ? path.dirname(editor.document.uri.fsPath) : (root || "");
      const p      = path.join(dir, AI_README_FILENAME);
      if (fs.existsSync(p)) {
        const doc = await vscode.workspace.openTextDocument(p);
        vscode.window.showTextDocument(doc, { preview: true });
      } else {
        vscode.window.showInformationMessage("No .ai-context.md here. Run 'Analyze Project' first.");
      }
    }),

    vscode.commands.registerCommand(COMMANDS.CLEAR_MEMORY, async () => {
      const confirm = await vscode.window.showWarningMessage(
        "Clear all ProjectBrain data?", { modal: true }, "Clear"
      );
      if (confirm === "Clear") {
        resetDb(storagePath);
        memoryProvider?.refresh();
        vscode.window.showInformationMessage("ProjectBrain AI: Memory cleared.");
      }
    }),
  ];

  watcherDisposable = contextInjector.startWatching();

  const configListener = vscode.workspace.onDidChangeConfiguration(e => {
    if (e.affectsConfiguration(CONFIG.CLAUDE_API_KEY)) Logger.info("API key updated");
  });

  const autoAnalyze = vscode.workspace.getConfiguration().get<boolean>(CONFIG.AUTO_ANALYZE, false);
  if (autoAnalyze && memoryManager.getStats().readmeCount === 0) {
    setTimeout(() => vscode.commands.executeCommand(COMMANDS.ANALYZE), 2500);
  }

  context.subscriptions.push(...cmds, treeView, statusBar, watcherDisposable, configListener,
    { dispose: () => Logger.dispose() });

  Logger.info(`ProjectBrain AI: ready. ${JSON.stringify(memoryManager.getStats())}`);
}

export function deactivate(): void {
  watcherDisposable?.dispose();
  closeDb();
  Logger.info("ProjectBrain AI: deactivated");
}
