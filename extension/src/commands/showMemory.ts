import * as vscode from "vscode";
import { MemoryManager } from "core/memory/memoryManager";
import { MemoryEntry, Decision } from "shared/types";

export async function showMemory(memoryManager: MemoryManager): Promise<void> {
  const choice = await vscode.window.showQuickPick([
    { label: "$(history) Recent Memory",    value: "recent"    },
    { label: "$(search) Search Memory",     value: "search"    },
    { label: "$(checklist) View Decisions", value: "decisions" },
    { label: "$(graph) Project Stats",      value: "stats"     },
  ], { placeHolder: "ProjectBrain: What would you like to view?" });

  if (!choice) return;

  switch (choice.value) {
    case "recent":    await showRecentMemory(memoryManager); break;
    case "search":    await searchMemory(memoryManager);     break;
    case "decisions": await showDecisions(memoryManager);    break;
    case "stats":     showStats(memoryManager);              break;
  }
}

export async function recordDecision(memoryManager: MemoryManager): Promise<void> {
  const description = await vscode.window.showInputBox({
    prompt: "What decision did you make?",
    placeHolder: 'e.g. "Using JWT tokens instead of sessions"',
    ignoreFocusOut: true,
  });
  if (!description) return;

  const rationale = await vscode.window.showInputBox({
    prompt: "Why? (optional)",
    placeHolder: 'e.g. "Stateless, easier to scale horizontally"',
    ignoreFocusOut: true,
  });

  const editor = vscode.window.activeTextEditor;
  const filesChanged = editor ? [editor.document.uri.fsPath] : [];
  const decision = memoryManager.recordDecision(description, rationale || "", filesChanged);
  vscode.window.showInformationMessage(`✅ Decision recorded: "${decision.description.slice(0, 50)}"`);
}

// ─── Helpers ──────────────────────────────────────────────────────

async function showRecentMemory(mm: MemoryManager): Promise<void> {
  const entries = mm.getRecentMemory(30);
  if (!entries.length) {
    vscode.window.showInformationMessage("No memory entries yet. Run Analyze Project first.");
    return;
  }
  const items = entries.map(e => ({
    label: `$(book) ${e.summary.slice(0, 70)}`,
    description: `${e.type} · ${e.timestamp.slice(0, 10)}`,
    entry: e,
  }));
  const selected = await vscode.window.showQuickPick(items, { placeHolder: "Select entry to view" });
  if (selected) {
    const doc = await vscode.workspace.openTextDocument({ content: formatMemory(selected.entry), language: "markdown" });
    vscode.window.showTextDocument(doc, { preview: true });
  }
}

async function searchMemory(mm: MemoryManager): Promise<void> {
  const keyword = await vscode.window.showInputBox({ prompt: "Search memory...", placeHolder: '"auth", "database", "refactor"' });
  if (!keyword) return;
  const results = mm.searchMemory(keyword);
  if (!results.length) { vscode.window.showInformationMessage(`No memory found for "${keyword}"`); return; }
  const items = results.map(e => ({ label: e.summary.slice(0, 70), description: `${e.type} · ${e.timestamp.slice(0, 10)}`, entry: e }));
  const selected = await vscode.window.showQuickPick(items, { placeHolder: `${results.length} results` });
  if (selected) {
    const doc = await vscode.workspace.openTextDocument({ content: formatMemory(selected.entry), language: "markdown" });
    vscode.window.showTextDocument(doc, { preview: true });
  }
}

async function showDecisions(mm: MemoryManager): Promise<void> {
  const decisions = mm.getRecentDecisions(20);
  if (!decisions.length) {
    vscode.window.showInformationMessage("No decisions yet. Use 'Record Decision' to track architectural choices.");
    return;
  }
  const items = decisions.map(d => ({
    label: `$(lightbulb) ${d.description.slice(0, 70)}`,
    description: d.timestamp.slice(0, 10),
    detail: d.rationale?.slice(0, 100),
    decision: d,
  }));
  const selected = await vscode.window.showQuickPick(items, { placeHolder: `${decisions.length} decisions`, matchOnDetail: true });
  if (selected) {
    const d = selected.decision;
    const content = `# ${d.description}\n\n**Date:** ${d.timestamp.slice(0, 10)}\n\n**Rationale:** ${d.rationale || "N/A"}\n\n**Files:**\n${d.filesChanged.map(f => `- ${f}`).join("\n")}`;
    const doc = await vscode.workspace.openTextDocument({ content, language: "markdown" });
    vscode.window.showTextDocument(doc, { preview: true });
  }
}

function showStats(mm: MemoryManager): void {
  const s = mm.getStats();
  vscode.window.showInformationMessage([
    `📁 Files: ${s.fileCount}`,
    `🧩 Symbols: ${s.nodeCount}`,
    `📝 READMEs: ${s.readmeCount} (~${s.readmeTokens} tokens)`,
    `💡 Decisions: ${s.decisionCount}`,
    `🕐 Last indexed: ${s.lastIndexed?.slice(0, 16).replace("T", " ") || "Never"}`,
  ].join("\n"), { modal: true });
}

function formatMemory(e: MemoryEntry): string {
  return `# ${e.type.toUpperCase()}\n**Date:** ${e.timestamp.slice(0, 19).replace("T", " ")}\n\n## Prompt\n${e.prompt}\n\n## Summary\n${e.summary}\n\n**Tags:** ${e.tags.join(", ")}`;
}
