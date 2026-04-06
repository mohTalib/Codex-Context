import * as vscode from "vscode";
import { GraphRepo } from "storage/repositories/graphRepo";
import { ProjectGraph } from "shared/types";

export class GraphProvider {
  private panel: vscode.WebviewPanel | null = null;

  constructor(private graphRepo: GraphRepo, private context: vscode.ExtensionContext) {}

  show(): void {
    if (this.panel) { this.panel.reveal(vscode.ViewColumn.Beside); this.refresh(); return; }

    this.panel = vscode.window.createWebviewPanel(
      "projectbrainGraph", "ProjectBrain: Code Graph",
      vscode.ViewColumn.Beside,
      { enableScripts: true, retainContextWhenHidden: true }
    );
    this.panel.onDidDispose(() => { this.panel = null; });
    this.panel.webview.onDidReceiveMessage(msg => {
      if (msg.command === "ready") this.refresh();
      if (msg.command === "openFile") {
        vscode.workspace.openTextDocument(msg.path)
          .then(doc => vscode.window.showTextDocument(doc));
      }
    });
    this.panel.webview.html = this.html();
  }

  private refresh(): void {
    if (!this.panel) return;
    const graph = this.graphRepo.getFullGraph();
    const nodeColors: Record<string, string> = {
      file: "#4FC3F7", function: "#81C784", class: "#FFB74D",
      interface: "#CE93D8", module: "#F48FB1",
    };
    const nodes = graph.nodes.slice(0, 200).map(n => ({
      id: n.id, label: n.name.length > 20 ? n.name.slice(0, 20) + "…" : n.name,
      fullName: n.name, path: n.path, type: n.type,
      color: nodeColors[n.type] || "#90A4AE",
      size: n.type === "file" ? 20 : n.type === "class" ? 15 : 10,
    }));
    const nodeIds = new Set(nodes.map(n => n.id));
    const edges = graph.edges.filter(e => nodeIds.has(e.from) && nodeIds.has(e.to)).slice(0, 500)
      .map(e => ({ from: e.from, to: e.to, type: e.type,
        color: e.type === "imports" ? "#90A4AE" : e.type === "calls" ? "#EF9A9A" : "#A5D6A7" }));
    this.panel.webview.postMessage({ command: "loadGraph",
      data: { nodes, edges, stats: { totalNodes: graph.nodes.length, totalEdges: graph.edges.length } } });
  }

  private html(): string {
    return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">
<title>ProjectBrain Graph</title>
<script src="https://unpkg.com/vis-network@9.1.6/dist/vis-network.min.js"></script>
<style>
* { box-sizing: border-box; margin: 0; padding: 0; }
body { background: #1e1e1e; color: #ccc; font-family: monospace; height: 100vh; display: flex; flex-direction: column; }
#toolbar { display: flex; align-items: center; gap: 12px; padding: 8px 12px; background: #252526; border-bottom: 1px solid #3c3c3c; flex-shrink: 0; }
#toolbar h3 { font-size: 13px; color: #4FC3F7; }
.stat { font-size: 11px; color: #888; }
.legend { display: flex; gap: 10px; margin-left: auto; }
.legend-item { display: flex; align-items: center; gap: 4px; font-size: 11px; }
.dot { width: 10px; height: 10px; border-radius: 50%; display: inline-block; }
#filter { background: #3c3c3c; border: 1px solid #555; color: #ccc; padding: 3px 8px; border-radius: 3px; font-size: 12px; }
#graph { flex: 1; }
#loading { position: absolute; inset: 0; display: flex; align-items: center; justify-content: center; background: #1e1e1e; font-size: 14px; color: #888; }
#tip { position: fixed; background: #252526; border: 1px solid #3c3c3c; padding: 8px 12px; border-radius: 4px; font-size: 12px; pointer-events: none; display: none; z-index: 100; max-width: 300px; }
</style></head><body>
<div id="toolbar">
  <h3>🧠 ProjectBrain Code Graph</h3>
  <span class="stat" id="statsLabel">Loading...</span>
  <input id="filter" type="text" placeholder="Filter by name..." oninput="filterNodes(this.value)" />
  <div class="legend">
    <span class="legend-item"><span class="dot" style="background:#4FC3F7"></span>File</span>
    <span class="legend-item"><span class="dot" style="background:#81C784"></span>Fn</span>
    <span class="legend-item"><span class="dot" style="background:#FFB74D"></span>Class</span>
    <span class="legend-item"><span class="dot" style="background:#CE93D8"></span>Interface</span>
  </div>
</div>
<div id="graph"></div>
<div id="loading">⏳ Waiting for graph data...</div>
<div id="tip"></div>
<script>
const vscode = acquireVsCodeApi();
let network = null, allNodes = [], allEdges = [];
const opts = {
  nodes: { shape: "dot", font: { color: "#ccc", size: 11 }, borderWidth: 1.5 },
  edges: { arrows: { to: { enabled: true, scaleFactor: 0.5 } }, smooth: { type: "continuous" }, width: 1 },
  physics: { stabilization: { iterations: 150 }, barnesHut: { gravitationalConstant: -3000, springLength: 120 } },
  interaction: { hover: true, keyboard: true },
};
window.addEventListener("message", e => { if (e.data.command === "loadGraph") render(e.data.data); });
function render(data) {
  document.getElementById("loading").style.display = "none";
  allNodes = data.nodes; allEdges = data.edges;
  document.getElementById("statsLabel").textContent = data.stats.totalNodes + " symbols · " + data.stats.totalEdges + " relationships";
  network = new vis.Network(document.getElementById("graph"), { nodes: new vis.DataSet(data.nodes), edges: new vis.DataSet(data.edges) }, opts);
  network.on("click", p => { if (p.nodes.length) { const n = data.nodes.find(x => x.id === p.nodes[0]); if (n?.path && n.type === "file") vscode.postMessage({ command: "openFile", path: n.path }); } });
  network.on("hoverNode", p => { const n = data.nodes.find(x => x.id === p.node); if (!n) return; const t = document.getElementById("tip"); t.innerHTML = "<strong>" + n.fullName + "</strong><br/><span style='color:#888'>" + n.type + "</span>"; t.style.display = "block"; });
  network.on("blurNode", () => { document.getElementById("tip").style.display = "none"; });
  document.getElementById("graph").addEventListener("mousemove", e => { const t = document.getElementById("tip"); t.style.left = (e.clientX+15)+"px"; t.style.top = (e.clientY-10)+"px"; });
}
function filterNodes(q) {
  if (!network) return;
  const f = q.toLowerCase();
  const fn = f ? allNodes.filter(n => n.label.toLowerCase().includes(f) || n.fullName.toLowerCase().includes(f)) : allNodes;
  const ids = new Set(fn.map(n => n.id));
  network.setData({ nodes: new vis.DataSet(fn), edges: new vis.DataSet(allEdges.filter(e => ids.has(e.from) && ids.has(e.to))) });
}
vscode.postMessage({ command: "ready" });
</script></body></html>`;
  }
}
