import * as vscode from "vscode";
import { MemoryManager } from "core/memory/memoryManager";
import { MemoryEntry } from "shared/types";

type Kind = "header" | "memory" | "decision" | "stat" | "readme";

class Item extends vscode.TreeItem {
  constructor(label: string, state: vscode.TreeItemCollapsibleState, public kind: Kind) {
    super(label, state);
    this.contextValue = kind;
  }
}

export class MemoryProvider implements vscode.TreeDataProvider<Item> {
  private _change = new vscode.EventEmitter<Item | undefined | null | void>();
  readonly onDidChangeTreeData = this._change.event;

  constructor(private mm: MemoryManager) {}
  refresh(): void { this._change.fire(); }
  getTreeItem(e: Item): Item { return e; }

  getChildren(element?: Item): Item[] {
    if (!element) return this.roots();
    return this.children(element.label as string);
  }

  private roots(): Item[] {
    const s = this.mm.getStats();
    return [
      this.header("📊 Project Stats",    `${s.fileCount} files · ${s.nodeCount} symbols`),
      this.header("📝 AI Context Files", `${s.readmeCount} .ai-context.md · ~${s.readmeTokens} tokens`),
      this.header("💡 Recent Decisions", `${s.decisionCount} recorded`),
      this.header("🧠 Memory Entries",   "Recent context history"),
    ];
  }

  private header(label: string, tooltip: string): Item {
    const i = new Item(label, vscode.TreeItemCollapsibleState.Collapsed, "header");
    i.tooltip = tooltip; i.description = tooltip;
    return i;
  }

  private children(label: string): Item[] {
    if (label.includes("Stats"))     return this.statItems();
    if (label.includes("Context"))   return this.readmeItems();
    if (label.includes("Decisions")) return this.decisionItems();
    if (label.includes("Memory"))    return this.memoryItems();
    return [];
  }

  private statItems(): Item[] {
    const s = this.mm.getStats();
    return [
      ["Files indexed", String(s.fileCount)],
      ["Symbols", String(s.nodeCount)],
      ["READMEs", String(s.readmeCount)],
      ["README tokens", `~${s.readmeTokens}`],
      ["Decisions", String(s.decisionCount)],
      ["Last indexed", s.lastIndexed?.slice(0, 16).replace("T", " ") || "Never"],
    ].map(([l, v]) => { const i = new Item(l, vscode.TreeItemCollapsibleState.None, "stat"); i.description = v; return i; });
  }

  private readmeItems(): Item[] {
    const i = new Item("View current directory README", vscode.TreeItemCollapsibleState.None, "readme");
    i.command = { command: "projectbrain-ai.viewDirReadme", title: "View" };
    i.iconPath = new vscode.ThemeIcon("markdown");
    i.description = "Click to open .ai-context.md";
    return [i];
  }

  private decisionItems(): Item[] {
    const ds = this.mm.getRecentDecisions(15);
    if (!ds.length) { const i = new Item("No decisions yet", vscode.TreeItemCollapsibleState.None, "stat"); i.description = "Use 'Record Decision'"; return [i]; }
    return ds.map(d => {
      const i = new Item(d.description.slice(0, 50), vscode.TreeItemCollapsibleState.None, "decision");
      i.description = d.timestamp.slice(0, 10);
      i.tooltip = d.description;
      i.iconPath = new vscode.ThemeIcon("lightbulb");
      return i;
    });
  }

  private memoryItems(): Item[] {
    const es = this.mm.getRecentMemory(20);
    if (!es.length) { const i = new Item("No memory yet", vscode.TreeItemCollapsibleState.None, "stat"); i.description = "Run Analyze Project"; return [i]; }
    return es.map(e => {
      const i = new Item(e.summary.slice(0, 55), vscode.TreeItemCollapsibleState.None, "memory");
      i.description = `${e.type} · ${e.timestamp.slice(0, 10)}`;
      i.tooltip = e.prompt.slice(0, 120);
      i.iconPath = new vscode.ThemeIcon("book");
      return i;
    });
  }
}
