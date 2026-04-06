import * as vscode from "vscode";
import { MemoryManager } from "core/memory/memoryManager";
import { Logger } from "extension/src/utils/logger";
import { BuiltContext } from "shared/types";

export async function enhancePrompt(memoryManager: MemoryManager): Promise<void> {
  const stats = memoryManager.getStats();
  if (stats.readmeCount === 0 && stats.nodeCount === 0) {
    const action = await vscode.window.showWarningMessage(
      "ProjectBrain AI: Project not indexed yet. Run 'Analyze Project' first.",
      "Analyze Now"
    );
    if (action === "Analyze Now") {
      vscode.commands.executeCommand("projectbrain-ai.analyzeProject");
    }
    return;
  }

  const userPrompt = await vscode.window.showInputBox({
    prompt: "What do you want to ask AI about your project?",
    placeHolder: 'e.g. "Add Google OAuth", "Fix the login bug", "Refactor auth module"',
    ignoreFocusOut: true,
  });
  if (!userPrompt?.trim()) return;

  await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title: "ProjectBrain: Building context...", cancellable: false },
    async () => {
      try {
        const context = await memoryManager.buildContext(userPrompt);

        const choice = await vscode.window.showQuickPick([
          { label: "$(clippy) Copy to Clipboard", description: "Paste into Claude, ChatGPT, Gemini", value: "clipboard" },
          { label: "$(file-code) Open in Editor",  description: "View as markdown document",         value: "editor" },
          { label: "$(info) Show Summary",          description: "See what was found",               value: "summary" },
        ], { placeHolder: "How do you want to use the enhanced prompt?" });

        if (!choice) return;

        if (choice.value === "clipboard") {
          await vscode.env.clipboard.writeText(context.enhancedPrompt);
          vscode.window.showInformationMessage(
            `✅ Copied! ~${context.tokenCount} tokens | ${context.relevantFiles.length} relevant files`
          );
        } else if (choice.value === "editor") {
          const doc = await vscode.workspace.openTextDocument({ content: context.enhancedPrompt, language: "markdown" });
          await vscode.window.showTextDocument(doc, { preview: true, viewColumn: vscode.ViewColumn.Beside });
        } else {
          const lines = [
            `Prompt: "${userPrompt.slice(0, 60)}"`,
            `Context: ~${context.tokenCount} tokens`,
            `Relevant files: ${context.relevantFiles.length}`,
            `Decisions included: ${context.recentDecisions.length}`,
            context.techStack.frameworks.length ? `Stack: ${context.techStack.frameworks.join(", ")}` : "",
          ].filter(Boolean).join("\n");
          vscode.window.showInformationMessage(lines, { modal: true });
        }
      } catch (err: any) {
        Logger.error(`enhancePrompt: ${err.message}`);
        vscode.window.showErrorMessage(`ProjectBrain AI: ${err.message}`);
      }
    }
  );
}
