import * as fs from "fs";
import * as path from "path";
import { BM25_K1, BM25_B, AI_README_FILENAME, TOP_K_RESULTS } from "shared/constants";
import { BM25SearchResult } from "shared/types";

interface IndexedDoc {
  id: string;
  filePath: string;
  content: string;
  terms: Map<string, number>;   // term → frequency
  isReadme: boolean;
}

export class BM25Index {
  private docs: IndexedDoc[] = [];
  private idf = new Map<string, number>();
  private avgDocLen = 0;

  /** Build or rebuild the index from a set of files */
  build(files: string[], readmeFiles: string[] = []): void {
    this.docs = [];

    const allFiles = [
      ...readmeFiles.map((f) => ({ path: f, isReadme: true })),
      ...files.map((f) => ({ path: f, isReadme: false })),
    ];

    for (const { path: filePath, isReadme } of allFiles) {
      try {
        const content = fs.readFileSync(filePath, "utf-8");
        const terms   = this.tokenize(content);
        this.docs.push({ id: filePath, filePath, content, terms, isReadme });
      } catch {
        // skip unreadable files
      }
    }

    this.computeIDF();
    this.avgDocLen = this.docs.reduce((s, d) => s + d.terms.size, 0) / (this.docs.length || 1);
  }

  /**
   * Search using BM25 ranking.
   * README files get a 1.5× relevance boost — they're already compressed summaries.
   */
  search(query: string, topK = TOP_K_RESULTS): BM25SearchResult[] {
    const queryTerms = this.tokenize(query);
    if (!queryTerms.size || !this.docs.length) return [];

    const scored = this.docs.map((doc) => {
      let score = this.bm25Score(doc, queryTerms);
      if (doc.isReadme) score *= 1.5;   // README boost
      return { doc, score };
    });

    return scored
      .filter((s) => s.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, topK)
      .map(({ doc, score }) => ({
        filePath: doc.filePath,
        score,
        excerpt: this.extractExcerpt(doc.content, queryTerms),
        isReadme: doc.isReadme,
      }));
  }

  /** Search only README files */
  searchReadmes(query: string, topK = TOP_K_RESULTS): BM25SearchResult[] {
    return this.search(query, topK * 2).filter((r) => r.isReadme).slice(0, topK);
  }

  // ─── BM25 implementation ──────────────────────────────────────

  private bm25Score(doc: IndexedDoc, queryTerms: Map<string, number>): number {
    let score = 0;
    const docLen = doc.terms.size;

    for (const [term] of queryTerms) {
      const tf  = doc.terms.get(term) || 0;
      const idf = this.idf.get(term)  || 0;

      if (tf === 0 || idf === 0) continue;

      const numerator   = tf * (BM25_K1 + 1);
      const denominator = tf + BM25_K1 * (1 - BM25_B + BM25_B * (docLen / this.avgDocLen));

      score += idf * (numerator / denominator);
    }

    return score;
  }

  private computeIDF(): void {
    this.idf.clear();
    const N = this.docs.length;

    // Count how many docs contain each term
    const df = new Map<string, number>();
    for (const doc of this.docs) {
      for (const [term] of doc.terms) {
        df.set(term, (df.get(term) || 0) + 1);
      }
    }

    // Robertson IDF
    for (const [term, count] of df) {
      const idf = Math.log((N - count + 0.5) / (count + 0.5) + 1);
      this.idf.set(term, idf);
    }
  }

  // ─── Tokenization ─────────────────────────────────────────────

  private tokenize(text: string): Map<string, number> {
    const terms = new Map<string, number>();

    // Split on non-alphanumeric, camelCase boundaries, underscores
    const raw = text
      .replace(/([a-z])([A-Z])/g, "$1 $2")           // camelCase split
      .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2")    // acronym split
      .toLowerCase()
      .split(/[\s\W_]+/)
      .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));

    for (const token of raw) {
      terms.set(token, (terms.get(token) || 0) + 1);
    }

    return terms;
  }

  // ─── Excerpt extraction ───────────────────────────────────────

  private extractExcerpt(content: string, queryTerms: Map<string, number>): string {
    const lines = content.split("\n");
    const termSet = new Set(queryTerms.keys());

    // Find line with most query terms
    let bestLine = 0;
    let bestScore = -1;

    for (let i = 0; i < lines.length; i++) {
      const lineLow = lines[i].toLowerCase();
      let hits = 0;
      for (const t of termSet) {
        if (lineLow.includes(t)) hits++;
      }
      if (hits > bestScore) {
        bestScore = hits;
        bestLine  = i;
      }
    }

    // Return a 5-line window around best line
    const start = Math.max(0, bestLine - 2);
    const end   = Math.min(lines.length, bestLine + 3);
    return lines.slice(start, end).join("\n").slice(0, 400);
  }

  get docCount(): number {
    return this.docs.length;
  }
}

// ─── Stop words ───────────────────────────────────────────────────

const STOP_WORDS = new Set([
  "the", "a", "an", "and", "or", "but", "in", "on", "at", "to", "for",
  "of", "with", "by", "from", "is", "are", "was", "were", "be", "been",
  "being", "have", "has", "had", "do", "does", "did", "will", "would",
  "could", "should", "may", "might", "must", "shall", "can", "this",
  "that", "these", "those", "it", "its", "as", "if", "so", "than",
  "then", "when", "where", "which", "who", "what", "how", "why",
  "import", "export", "const", "let", "var", "function", "return",
  "class", "interface", "type", "async", "await", "new", "null", "undefined",
]);
