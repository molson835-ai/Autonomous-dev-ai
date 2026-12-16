import type { LanguageModelV4 } from "@ai-sdk/provider";

export declare function createGeminiFallbackError(cause: unknown): Error;

export declare function summarizeActiveTurnToolCalls(params: unknown): {
  assistantToolCalls: number;
  signedAssistantToolCalls: number;
};

export declare function reserveOrRunWithGeminiFallback(options: {
  reserve: () => Promise<string>;
  fallbackModel?: LanguageModelV4;
  secondaryFallbackModel?: LanguageModelV4;
  params: Parameters<LanguageModelV4["doGenerate"]>[0];
  mode: "generate" | "stream";
  onFallback?: () => void;
  onSecondaryFallback?: (details: { reason: "quota" | "transient" | "local_neuron_budget_reached"; estimatedTokens?: number; from?: "cloudflare" | "gemini" }) => void;
}): Promise<
  | { kind: "primary"; reservationId: string }
  | { kind: "fallback"; provider: "gemini" | "groq"; result: any }
>;
