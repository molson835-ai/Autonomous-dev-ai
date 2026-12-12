export declare function stripGeminiUnsupportedReasoningContent(body: string): string;
export declare function summarizeGeminiRequestSignatures(body: string | object): {
  assistantToolCalls: number;
  signedAssistantToolCalls: number;
};
export declare function preserveGeminiLateThoughtSignatures(
  response: Response,
  options?: {
    onTelemetry?: (profile: {
      toolCallDeltas: number;
      signedToolCallDeltas: number;
      promotedSignatures: number;
    }) => void;
  },
): Response;
