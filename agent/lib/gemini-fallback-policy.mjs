/**
 * Free provider fallbacks are opt-in. A key alone never enables a provider.
 * Billing flags are owner attestations; they are not provider API verification.
 */
export const GEMINI_FREE_TIER_MODEL = "gemini-3.8-flash";
export const GROQ_FREE_TIER_MODEL = "openai/gpt-oss-120b";

function enabledWithoutBilling({ apiKey, enabled, billingAccountAttached } = {}) {
  return enabled === "true"
    && billingAccountAttached === "false"
    && typeof apiKey === "string"
    && apiKey.trim().length > 0;
}

export function isGeminiFreeTierFallbackEnabled(options) {
  return enabledWithoutBilling(options);
}

export function isGroqFreeTierFallbackEnabled(options) {
  return enabledWithoutBilling(options);
}

export function isLocalNeuronBudgetFallback(error) {
  return error?.name === "EVEQuotaReservationError"
    && error?.reason_code === "local_neuron_budget_reached";
}
