import * as vscode from "vscode";
import { MemoryManager, IndexingProgress } from "core/memory/memoryManager";
import { FileScanner } from "extension/src/services/fileScanner";
import { Logger } from "extension/src/utils/logger";
import { CONFIG } from "shared/constants";

export async function analyzeProject(
  memoryManager: MemoryManager,
  fileScanner: FileScanner
): Promise<void> {
  const apiKey = vscode.workspace.getConfiguration().get<string>(CONFIG.CLAUDE_API_KEY, "");
  if (!apiKey || !apiKey.startsWith("sk-ant-")) {
    const action = await vscode.window.showErrorMessage(
      "ProjectBrain AI: Anthropic API key not configured. Must start with sk-ant-",
      "Open Settings"
    );
    if (action === "Open Settings") {
      vscode.commands.executeCommand("workbench.action.openSettings", "projectbrain-ai.claudeApiKey");
    }
    return;
  }

  const root = fileScanner.getWorkspaceRoot();
  if (!root) {
    vscode.window.showWarningMessage("ProjectBrain AI: No workspace folder open.");
    return;
  }

  await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title: "ProjectBrain AI", cancellable: true },
    async (progress, token) => {
      try {
        progress.report({ message: "Scanning files..." });
        const files = await fileScanner.scanWorkspace();
        if (!files.length) {
          vscode.window.showWarningMessage("No supported source files found.");
          return;
        }

        progress.report({ message: `Found ${files.length} files. Indexing...` });
        let lastPercent = 0;

        await memoryManager.indexProject(files, root, (p: IndexingProgress) => {
          if (token.isCancellationRequested) return;
          const percent = p.total > 0 ? Math.floor((p.current / p.total) * 100) : 0;
          progress.report({ increment: percent - lastPercent, message: p.message });
          lastPercent = percent;
        });

        const stats = memoryManager.getStats();
        vscode.window.showInformationMessage(
          `✅ ProjectBrain: ${stats.fileCount} files | ${stats.nodeCount} symbols | ${stats.readmeCount} .ai-context.md files`
        );
      } catch (err: any) {
        Logger.error(`analyzeProject: ${err.message}`);
        vscode.window.showErrorMessage(`ProjectBrain AI: ${err.message}`);
      }
    }
  );
}
