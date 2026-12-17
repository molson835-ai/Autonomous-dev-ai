const SCHEMA = "eve.product-package/v1";
const MAX_BYTES = 64 * 1024;
const MAX_DEPTH = 8;
const MAX_NODES = 2_000;
const MAX_ARRAY_ITEMS = 50;
const MAX_STRING_LENGTH = 4_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const SHA256 = /^[0-9a-f]{64}$/i;
const UTC_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
const FORMATS = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pdf: "application/pdf",
  html: "text/html",
  csv: "text/csv; charset=utf-8",\n  zip: "application/zip",
};
const PACKAGE_KEYS = ["schema", "package_id", "created_at", "status", "opportunity", "evidence", "product", "listing_draft", "platform_compliance", "verification", "cost"];

function isRecord(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function exactKeys(value, keys, path, errors) {
  if (!isRecord(value)) {
    errors.push(path + " must be an object.");
    return false;
  }
  const allowed = new Set(keys);
  for (const key of Object.keys(value)) if (!allowed.has(key)) errors.push(path + " contains unsupported field: " + key + ".");
  for (const key of keys) if (!Object.hasOwn(value, key)) errors.push(path + "." + key + " is required.");
  return true;
}

function stringValue(value, path, errors, { min = 1, max = MAX_STRING_LENGTH } = {}) {
  if (typeof value !== "string" || value.trim().length < min || value.length > max || /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/u.test(value)) {
    errors.push(path + " must be a valid string of " + min + "–" + max + " characters.");
    return null;
  }
  return value.trim();
}

function enumValue(value, values, path, errors) {
  if (!values.includes(value)) {
    errors.push(path + " must be one of: " + values.join(", ") + ".");
    return null;
  }
  return value;
}

function timestamp(value, path, errors, nullable = false) {
  if (nullable && value === null) return null;
  if (typeof value !== "string" || !UTC_TIMESTAMP.test(value) || !Number.isFinite(Date.parse(value))) {
    errors.push(path + " must be a valid ISO-8601 UTC timestamp ending in Z" + (nullable ? " or null." : "."));
    return null;
  }
  const parsed = new Date(value);
  const canonical = value.includes(".") ? parsed.toISOString() : parsed.toISOString().replace(".000Z", "Z");
  if (canonical !== value) {
    errors.push(path + " must be a real calendar timestamp, not a normalized invalid date.");
    return null;
  }
  return value;
}

function httpsUrl(value, path, errors) {
  if (typeof value !== "string") {
    errors.push(path + " must be an HTTPS URL.");
    return null;
  }
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "https:" || !parsed.hostname || parsed.username || parsed.password) throw new Error("invalid");
    return parsed.toString();
  } catch {
    errors.push(path + " must be an absolute HTTPS URL without embedded credentials.");
    return null;
  }
}

function uuid(value, path, errors) {
  if (typeof value !== "string" || !UUID.test(value)) {
    errors.push(path + " must be a UUID.");
    return null;
  }
  return value.toLowerCase();
}

function digest(value, path, errors, nullable = false) {
  if (nullable && value === null) return null;
  if (typeof value !== "string" || !SHA256.test(value)) {
    errors.push(path + " must be a 64-character SHA-256 hex digest" + (nullable ? " or null." : "."));
    return null;
  }
  return value.toLowerCase();
}

function stringArray(value, path, errors, { maxItems = MAX_ARRAY_ITEMS, maxLength = 1_000, minItems = 0 } = {}) {
  if (!Array.isArray(value) || value.length < minItems || value.length > maxItems) {
    errors.push(path + " must be an array containing " + minItems + "–" + maxItems + " items.");
    return [];
  }
  return value.map((item, index) => stringValue(item, path + "[" + index + "]", errors, { max: maxLength })).filter(item => item !== null);
}

function safeJsonValue(value, path, errors, depth, counter) {
  counter.count += 1;
  if (counter.count > MAX_NODES || depth > MAX_DEPTH) {
    errors.push(path + " exceeds the specification complexity limit.");
    return null;
  }
  if (value === null || typeof value === "boolean" || typeof value === "string") {
    if (typeof value === "string") return stringValue(value, path, errors, { min: 0, max: MAX_STRING_LENGTH });
    return value;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) errors.push(path + " must contain only finite numbers.");
    return Number.isFinite(value) ? value : null;
  }
  if (Array.isArray(value)) {
    if (value.length > MAX_ARRAY_ITEMS) errors.push(path + " exceeds the 50-item array limit.");
    return value.slice(0, MAX_ARRAY_ITEMS).map((item, index) => safeJsonValue(item, path + "[" + index + "]", errors, depth + 1, counter));
  }
  if (!isRecord(value)) {
    errors.push(path + " must contain only JSON-compatible data.");
    return null;
  }
  const result = {};
  for (const key of Object.keys(value).sort()) {
    if (["__proto__", "prototype", "constructor"].includes(key)) {
      errors.push(path + " contains a forbidden object key.");
      continue;
    }
    if (key.length > 100) errors.push(path + " contains an overlong object key.");
    result[key] = safeJsonValue(value[key], path + "." + key, errors, depth + 1, counter);
  }
  return result;
}

function validateEvidence(items, errors) {
  if (!Array.isArray(items) || items.length > MAX_ARRAY_ITEMS) {
    errors.push("evidence must be an array of at most 50 items.");
    return [];
  }
  const ids = new Set();
  return items.map((item, index) => {
    const path = "evidence[" + index + "]";
    const keys = ["evidence_id", "url", "retrieved_at", "claim", "claim_type", "confidence", "limitations"];
    if (!exactKeys(item, keys, path, errors)) return null;
    const evidenceId = stringValue(item.evidence_id, path + ".evidence_id", errors, { max: 120 });
    if (evidenceId && ids.has(evidenceId)) errors.push(path + ".evidence_id must be unique.");
    if (evidenceId) ids.add(evidenceId);
    return {
      evidence_id: evidenceId,
      url: httpsUrl(item.url, path + ".url", errors),
      retrieved_at: timestamp(item.retrieved_at, path + ".retrieved_at", errors),
      claim: stringValue(item.claim, path + ".claim", errors),
      claim_type: enumValue(item.claim_type, ["observed_fact", "source_claim", "hypothesis"], path + ".claim_type", errors),
      confidence: enumValue(item.confidence, ["high", "medium", "low"], path + ".confidence", errors),
      limitations: stringArray(item.limitations, path + ".limitations", errors),
    };
  }).filter(Boolean);
}

function validatePolicy(value, errors) {
  const path = "platform_compliance";
  const keys = ["platform", "checked_at", "policy_sources", "checks", "overall"];
  if (!exactKeys(value, keys, path, errors)) return null;
  const platform = value.platform === "undecided" ? "undecided" : stringValue(value.platform, path + ".platform", errors, { max: 120 });
  const sources = Array.isArray(value.policy_sources) ? value.policy_sources : [];
  if (!Array.isArray(value.policy_sources) || sources.length > MAX_ARRAY_ITEMS) errors.push(path + ".policy_sources must be an array of at most 50 items.");
  const policySources = sources.slice(0, MAX_ARRAY_ITEMS).map((source, index) => {
    const sourcePath = path + ".policy_sources[" + index + "]";
    if (!exactKeys(source, ["url", "retrieved_at", "relevant_rule"], sourcePath, errors)) return null;
    return {
      url: httpsUrl(source.url, sourcePath + ".url", errors),
      retrieved_at: timestamp(source.retrieved_at, sourcePath + ".retrieved_at", errors),
      relevant_rule: stringValue(source.relevant_rule, sourcePath + ".relevant_rule", errors),
    };
  }).filter(Boolean);
  const checks = Array.isArray(value.checks) ? value.checks : [];
  if (!Array.isArray(value.checks) || checks.length > MAX_ARRAY_ITEMS) errors.push(path + ".checks must be an array of at most 50 items.");
  const normalizedChecks = checks.slice(0, MAX_ARRAY_ITEMS).map((check, index) => {
    const checkPath = path + ".checks[" + index + "]";
    if (!exactKeys(check, ["requirement", "result", "evidence"], checkPath, errors)) return null;
    return {
      requirement: stringValue(check.requirement, checkPath + ".requirement", errors),
      result: enumValue(check.result, ["pass", "fail", "unknown"], checkPath + ".result", errors),
      evidence: stringValue(check.evidence, checkPath + ".evidence", errors),
    };
  }).filter(Boolean);
  const derivedOverall = normalizedChecks.some(check => check.result === "fail") ? "fail"
    : normalizedChecks.length === 0 || normalizedChecks.some(check => check.result === "unknown") ? "unknown" : "pass";
  const overall = enumValue(value.overall, ["pass", "fail", "unknown"], path + ".overall", errors);
  if (overall !== derivedOverall) errors.push(path + ".overall does not match the check results (expected " + derivedOverall + ").");
  return {
    platform,
    checked_at: timestamp(value.checked_at, path + ".checked_at", errors, true),
    policy_sources: policySources,
    checks: normalizedChecks,
    overall: derivedOverall,
  };
}

function validateVerification(value, errors) {
  const path = "verification";
  if (!exactKeys(value, ["status", "method", "independent_checker", "checker_version", "checks", "limitations"], path, errors)) return null;
  const checks = Array.isArray(value.checks) ? value.checks : [];
  if (!Array.isArray(value.checks) || checks.length > MAX_ARRAY_ITEMS) errors.push(path + ".checks must be an array of at most 50 items.");
  const normalizedChecks = checks.slice(0, MAX_ARRAY_ITEMS).map((check, index) => {
    const checkPath = path + ".checks[" + index + "]";
    if (!exactKeys(check, ["name", "result", "details"], checkPath, errors)) return null;
    return {
      name: stringValue(check.name, checkPath + ".name", errors),
      result: enumValue(check.result, ["pass", "fail"], checkPath + ".result", errors),
      details: stringValue(check.details, checkPath + ".details", errors),
    };
  }).filter(Boolean);
  const derivedStatus = normalizedChecks.some(check => check.result === "fail") ? "failed"
    : normalizedChecks.length === 0 ? "not_run" : "passed";
  const status = enumValue(value.status, ["not_run", "passed", "failed"], path + ".status", errors);
  if (status !== derivedStatus) errors.push(path + ".status does not match the verification checks (expected " + derivedStatus + ").");
  return {
    status: derivedStatus,
    method: stringValue(value.method, path + ".method", errors),
    independent_checker: stringValue(value.independent_checker, path + ".independent_checker", errors),
    checker_version: stringValue(value.checker_version, path + ".checker_version", errors),
    checks: normalizedChecks,
    limitations: stringArray(value.limitations, path + ".limitations", errors),
  };
}

function validateCost(value, errors) {
  const path = "cost";
  if (!exactKeys(value, ["recorded_at", "neurons_before", "neurons_after", "neurons_used", "other_free_quota_usage", "paid_cost", "notes"], path, errors)) return null;
  const counts = ["neurons_before", "neurons_after", "neurons_used"].map(key => {
    const count = value[key];
    if (count !== null && (!Number.isSafeInteger(count) || count < 0)) errors.push(path + "." + key + " must be a non-negative safe integer or null.");
    return count;
  });
  const [before, after, used] = counts;
  if ([before, after, used].some(count => count !== null) && [before, after, used].some(count => count === null)) errors.push(path + " Neurons readings must be all measured or all null.");
  if (before !== null && after !== null && after < before) errors.push(path + ".neurons_after cannot be less than neurons_before.");
  if (before !== null && after !== null && used !== null && after - before !== used) errors.push(path + ".neurons_used must equal neurons_after minus neurons_before.");
  const quota = Array.isArray(value.other_free_quota_usage) ? value.other_free_quota_usage : [];
  if (!Array.isArray(value.other_free_quota_usage) || quota.length > MAX_ARRAY_ITEMS) errors.push(path + ".other_free_quota_usage must be an array of at most 50 items.");
  const other = quota.slice(0, MAX_ARRAY_ITEMS).map((item, index) => {
    const itemPath = path + ".other_free_quota_usage[" + index + "]";
    if (!exactKeys(item, ["resource", "amount", "unit"], itemPath, errors)) return null;
    return {
      resource: stringValue(item.resource, itemPath + ".resource", errors, { max: 120 }),
      amount: stringValue(item.amount, itemPath + ".amount", errors, { max: 120 }),
      unit: stringValue(item.unit, itemPath + ".unit", errors, { max: 80 }),
    };
  }).filter(Boolean);
  if (value.paid_cost !== "0") errors.push(path + ".paid_cost must be the string \"0\".");
  const notes = stringArray(value.notes, path + ".notes", errors);
  if (before === null && after === null && used === null && !notes.some(note => /unavailable|not available|could not be measured/i.test(note))) {
    errors.push(path + ".notes must explain that Neurons usage was unavailable when all Neurons readings are null.");
  }
  return {
    recorded_at: timestamp(value.recorded_at, path + ".recorded_at", errors),
    neurons_before: before,
    neurons_after: after,
    neurons_used: used,
    other_free_quota_usage: other,
    paid_cost: "0",
    notes,
  };
}

function generatorIsRegistered(generators, id, version, format) {
  if (!generators) return false;
  const entry = generators instanceof Map ? generators.get(id) : generators[id];
  if (!entry) return false;
  const versions = Array.isArray(entry) ? entry : [entry];
  return versions.some(item => item && item.version === version && Array.isArray(item.formats) && item.formats.includes(format));
}

export function validateProductPackage(input, options = {}) {
  const errors = [];
  if (!exactKeys(input, PACKAGE_KEYS, "package", errors)) return { valid: false, errors };
  if (input.schema !== SCHEMA) errors.push("schema must equal " + SCHEMA + ".");
  const status = enumValue(input.status, ["draft", "ready_for_owner_review", "blocked"], "status", errors);
  const opportunityKeys = ["niche", "intended_user", "problem_statement", "feasibility_summary", "unknowns"];
  let opportunity = null;
  if (exactKeys(input.opportunity, opportunityKeys, "opportunity", errors)) {
    opportunity = {
      niche: stringValue(input.opportunity.niche, "opportunity.niche", errors),
      intended_user: stringValue(input.opportunity.intended_user, "opportunity.intended_user", errors),
      problem_statement: stringValue(input.opportunity.problem_statement, "opportunity.problem_statement", errors),
      feasibility_summary: stringValue(input.opportunity.feasibility_summary, "opportunity.feasibility_summary", errors),
      unknowns: stringArray(input.opportunity.unknowns, "opportunity.unknowns", errors),
    };
  }
  const evidence = validateEvidence(input.evidence, errors);
  let product = null;
  const productKeys = ["product_id", "format", "generator_id", "generator_version", "specification", "output"];
  if (exactKeys(input.product, productKeys, "product", errors)) {
    const format = enumValue(input.product.format, Object.keys(FORMATS), "product.format", errors);
    const generatorId = stringValue(input.product.generator_id, "product.generator_id", errors, { max: 120 });
    const generatorVersion = stringValue(input.product.generator_version, "product.generator_version", errors, { max: 80 });
    let specification = null;
    if (!isRecord(input.product.specification)) errors.push("product.specification must be a JSON object.");
    else specification = safeJsonValue(input.product.specification, "product.specification", errors, 0, { count: 0 });
    let output = null;
    if (exactKeys(input.product.output, ["filename", "media_type", "sha256", "generation_status"], "product.output", errors)) {
      const generationStatus = enumValue(input.product.output.generation_status, ["not_generated", "generated", "failed"], "product.output.generation_status", errors);
      const filename = stringValue(input.product.output.filename, "product.output.filename", errors, { max: 180 });
      const mediaType = stringValue(input.product.output.media_type, "product.output.media_type", errors, { max: 120 });
      const sha = digest(input.product.output.sha256, "product.output.sha256", errors, true);
      if (format && mediaType && mediaType !== FORMATS[format]) errors.push("product.output.media_type does not match product.format.");
      if (generationStatus === "generated" && !sha) errors.push("A generated output requires a SHA-256 digest.");
      if (generationStatus !== "generated" && sha !== null) errors.push("An output digest is allowed only after successful generation.");
      output = { filename, media_type: mediaType, sha256: sha, generation_status: generationStatus };
    }
    product = {
      product_id: uuid(input.product.product_id, "product.product_id", errors),
      format,
      generator_id: generatorId,
      generator_version: generatorVersion,
      specification,
      output,
    };
  }
  let listing = null;
  const listingKeys = ["target_marketplace", "title", "description", "tags", "suggested_price", "usage_instructions", "limitations"];
  if (exactKeys(input.listing_draft, listingKeys, "listing_draft", errors)) {
    const price = input.listing_draft.suggested_price;
    let suggestedPrice = null;
    if (exactKeys(price, ["amount", "currency", "rationale", "status"], "listing_draft.suggested_price", errors)) {
      const amount = stringValue(price.amount, "listing_draft.suggested_price.amount", errors, { max: 40 });
      if (amount && !/^(?:0|[1-9]\d*)(?:\.\d{1,4})?$/.test(amount)) errors.push("listing_draft.suggested_price.amount must be a non-negative decimal string.");
      const currency = stringValue(price.currency, "listing_draft.suggested_price.currency", errors, { min: 3, max: 3 });
      if (currency && !/^[A-Z]{3}$/.test(currency)) errors.push("listing_draft.suggested_price.currency must be an uppercase ISO-4217 code.");
      suggestedPrice = {
        amount,
        currency,
        rationale: stringValue(price.rationale, "listing_draft.suggested_price.rationale", errors),
        status: enumValue(price.status, ["hypothesis_only"], "listing_draft.suggested_price.status", errors),
      };
    }
    listing = {
      target_marketplace: input.listing_draft.target_marketplace === "undecided" ? "undecided" : stringValue(input.listing_draft.target_marketplace, "listing_draft.target_marketplace", errors, { max: 120 }),
      title: stringValue(input.listing_draft.title, "listing_draft.title", errors, { max: 240 }),
      description: stringValue(input.listing_draft.description, "listing_draft.description", errors),
      tags: stringArray(input.listing_draft.tags, "listing_draft.tags", errors, { maxLength: 80 }),
      suggested_price: suggestedPrice,
      usage_instructions: stringArray(input.listing_draft.usage_instructions, "listing_draft.usage_instructions", errors),
      limitations: stringArray(input.listing_draft.limitations, "listing_draft.limitations", errors),
    };
  }
  const policy = validatePolicy(input.platform_compliance, errors);
  const verification = validateVerification(input.verification, errors);
  const cost = validateCost(input.cost, errors);
  const packageId = uuid(input.package_id, "package_id", errors);
  const createdAt = timestamp(input.created_at, "created_at", errors);

  if (product && product.output?.generation_status === "generated" && !generatorIsRegistered(options.generators, product.generator_id, product.generator_version, product.format)) {
    errors.push("product generator_id/version/format is not registered as supported.");
  }
  if (errors.length) return { valid: false, errors };

  const hardBlocked = product.output.generation_status === "failed" || policy.overall === "fail" || verification.status === "failed";
  const costMeasured = cost.neurons_used !== null;
  const costUnavailableExplained = cost.neurons_used === null && cost.notes.some(note => /unavailable|not available|could not be measured/i.test(note));
  const marketplaceSelected = policy.platform !== "undecided" &&
    listing.target_marketplace !== "undecided" &&
    policy.platform.toLowerCase() === listing.target_marketplace.toLowerCase();
  const policySourcePresent = policy.policy_sources.length > 0;
  const ready = evidence.length > 0 &&
    product.output.generation_status === "generated" &&
    generatorIsRegistered(options.generators, product.generator_id, product.generator_version, product.format) &&
    marketplaceSelected && policySourcePresent &&
    policy.overall === "pass" && policy.checks.length > 0 &&
    verification.status === "passed" && verification.checks.length > 0 &&
    (costMeasured || costUnavailableExplained);
  const derivedStatus = hardBlocked ? "blocked" : ready ? "ready_for_owner_review" : "draft";
  const normalized = {
    schema: SCHEMA,
    package_id: packageId,
    created_at: createdAt,
    status: derivedStatus,
    opportunity,
    evidence,
    product,
    listing_draft: listing,
    platform_compliance: policy,
    verification,
    cost,
  };
  const canonicalJson = JSON.stringify(normalized);
  const bytes = new TextEncoder().encode(canonicalJson).byteLength;
  if (bytes > MAX_BYTES) return { valid: false, errors: ["Canonical product package exceeds the 64 KiB limit."] };
  return {
    valid: true,
    package: normalized,
    canonicalJson,
    bytes,
    readiness: {
      status: derivedStatus,
      ready,
      blockers: [
        ...(evidence.length ? [] : ["At least one evidence item is required."]),
        ...(product.output.generation_status === "generated" ? [] : ["A generated product output is required."]),
        ...(generatorIsRegistered(options.generators, product.generator_id, product.generator_version, product.format) ? [] : ["The exact generator version is not registered."]),
        ...(marketplaceSelected ? [] : ["A specific marketplace must be selected consistently in the listing and compliance review."]),
        ...(policySourcePresent ? [] : ["At least one platform policy source is required."]),
        ...(policy.overall === "pass" && policy.checks.length ? [] : ["All platform compliance checks must pass."]),
        ...(verification.status === "passed" && verification.checks.length ? [] : ["Independent verification must pass."]),
        ...(costMeasured || costUnavailableExplained ? [] : ["Neurons usage must be measured or explicitly recorded as unavailable."]),
      ],
    },
  };
}

export const PRODUCT_PACKAGE_LIMITS = Object.freeze({
  maxBytes: MAX_BYTES,
  maxDepth: MAX_DEPTH,
  maxNodes: MAX_NODES,
  maxArrayItems: MAX_ARRAY_ITEMS,
  maxStringLength: MAX_STRING_LENGTH,
});
