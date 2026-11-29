export declare const GEMINI_FREE_TIER_MODEL: "gemini-3.8-flash";
export declare const GROQ_FREE_TIER_MODEL: "openai/gpt-oss-120b";

export declare function isGeminiFreeTierFallbackEnabled(options?: {
  apiKey?: string;
  enabled?: string;
  billingAccountAttached?: string;
}): boolean;

export declare function isGroqFreeTierFallbackEnabled(options?: {
  apiKey?: string;
  enabled?: string;
  billingAccountAttached?: string;
}): boolean;

export declare function isLocalNeuronBudgetFallback(error: unknown): boolean;
