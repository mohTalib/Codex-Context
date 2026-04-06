import Anthropic from "@anthropic-ai/sdk";
import { CLAUDE_MODEL, CLAUDE_MAX_TOKENS } from "shared/constants";
import { Logger } from "extension/src/utils/logger";

const RETRY_ATTEMPTS = 3;
const RETRY_BASE_MS  = 1000;

export class ClaudeClient {
  private client: Anthropic;

  constructor(apiKey: string) {
    this.client = new Anthropic({ apiKey });
  }

  /**
   * Single-turn completion — used for README generation and summarization.
   * Returns the text response.
   */
  async complete(
    systemPrompt: string,
    userMessage: string,
    maxTokens = CLAUDE_MAX_TOKENS
  ): Promise<string> {
    for (let attempt = 1; attempt <= RETRY_ATTEMPTS; attempt++) {
      try {
        const response = await this.client.messages.create({
          model: CLAUDE_MODEL,
          max_tokens: maxTokens,
          system: systemPrompt,
          messages: [{ role: "user", content: userMessage }],
        });

        const block = response.content.find((b) => b.type === "text");
        return block ? (block as { type: "text"; text: string }).text : "";
      } catch (err: any) {
        const isRateLimit = err?.status === 429;
        const isOverload  = err?.status === 529;

        Logger.warn(
          `ClaudeClient: attempt ${attempt} failed (${err?.status}): ${err?.message}`
        );

        if (attempt === RETRY_ATTEMPTS) throw err;

        const delay = isRateLimit || isOverload
          ? RETRY_BASE_MS * Math.pow(2, attempt)   // exponential back-off
          : RETRY_BASE_MS * attempt;

        await sleep(delay);
      }
    }
    throw new Error("ClaudeClient: exhausted retries");
  }

  /**
   * Stream a completion — used for longer README generations.
   * Calls onChunk(text) incrementally; returns full text at end.
   */
  async stream(
    systemPrompt: string,
    userMessage: string,
    onChunk: (text: string) => void,
    maxTokens = CLAUDE_MAX_TOKENS
  ): Promise<string> {
    const stream = await this.client.messages.stream({
      model: CLAUDE_MODEL,
      max_tokens: maxTokens,
      system: systemPrompt,
      messages: [{ role: "user", content: userMessage }],
    });

    let full = "";
    for await (const chunk of stream) {
      if (
        chunk.type === "content_block_delta" &&
        chunk.delta.type === "text_delta"
      ) {
        full += chunk.delta.text;
        onChunk(chunk.delta.text);
      }
    }
    return full;
  }
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}
