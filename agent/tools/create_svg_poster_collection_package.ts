import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { buildSvgPosterCollectionPackage, createAndVerifySvgPosterCollectionPackage } from "../lib/svg-poster-collection-package.mjs";
import { createSvgPosterCollectionZip } from "../lib/svg-poster-collection-generator.mjs";
import { isAuthorizedDigitalProductTask } from "../lib/product-workspace-write.mjs";
import { memoryRequest } from "../lib/memory-client";
import { canUseWriteTools } from "../lib/tool-access";

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const poster = z.object({
  slug: z.string().min(1).max(48).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
  title: z.string().min(1).max(80),
  caption: z.string().min(1).max(120),
  shape: z.enum(["blob", "cloud", "star", "flower", "mushroom", "jelly", "capsule", "ghost"]),
  background: color,
  body: color,
  accent: color,
  mood: z.string().min(1).max(40),
}).strict();
const specificationSchema = z.object({
  title: z.string().min(1).max(100),
  subtitle: z.string().min(1).max(160),
  posters: z.array(poster).min(5).max(8),
}).strict().superRefine((value, context) => {
  const slugs = value.posters.map(item => item.slug);
  if (new Set(slugs).size !== slugs.length) context.addIssue({ code: z.ZodIssueCode.custom, path: ["posters"], message: "Poster slugs must be unique." });
});

const tool = defineTool({
  deferred: true,
  description:
    "Create one privately stored, independently verified original vector poster collection ZIP for an exact currently running task under Eve's server-approved digital-product goal. Inputs: task_id, package_id, product_id, idempotency_key (UUIDs), and specification {title, subtitle, posters}. Create 5–8 distinct poster designs; each poster has a unique lowercase slug, title, caption, shape (blob/cloud/star/flower/mushroom/jelly/capsule/ghost), background/body/accent six-digit hex colors, and mood. The deterministic generator creates individual original 18x24-inch (3:4) SVG vector posters, a collection-preview.svg contact sheet, and README.txt with file SHA-256 values. It creates a ZIP in memory, checks ZIP structure, CRC-32, exact contents, SVG safety, and archive SHA-256; stores only a bounded canonical product manifest; then reads the exact package back and verifies its manifest SHA-256. The ZIP is regenerated from the stored specification for private owner download; binary ZIP bytes are not persisted in Cloudflare storage. Output is vector SVG, not PNG/JPEG or photographic AI imagery. No evidence, marketplace policy review, demand, pricing, or sales are invented; the package remains a draft. Neurons usage is recorded as unavailable, not guessed. The task is re-read from the authenticated Worker and must satisfy the existing exact approved digital-product task policy. No paid API, external image service, publishing, customer contact, payment, fulfillment, merge, or deployment is performed.",
  inputSchema: z.object({
    task_id: z.string().uuid(),
    package_id: z.string().uuid(),
    product_id: z.string().uuid(),
    idempotency_key: z.string().uuid(),
    specification: z.unknown(),
  }).strict(),
  async execute(input) {
    const parsed = specificationSchema.safeParse(input.specification);
    if (!parsed.success) {
      return {
        ok: false,
        error: "invalid_svg_poster_collection_specification",
        details: parsed.error.issues.slice(0, 30).map(issue => ({
          path: issue.path.map(part => typeof part === "number" ? part : String(part)).join("."),
          code: issue.code,
          message: issue.message.slice(0, 240),
        })),
      };
    }
    if (new TextEncoder().encode(JSON.stringify(parsed.data)).byteLength > 48 * 1024) {
      return { ok: false, error: "invalid_svg_poster_collection_specification", details: [{ path: "specification", code: "too_big", message: "The canonical specification exceeds the 48 KiB manifest limit." }] };
    }
    // Run the same deterministic generator before any storage write, so invalid
    // artwork or archive structure never creates a misleading package record.
    try { createSvgPosterCollectionZip(parsed.data); }
    catch (error) { return { ok: false, error: "poster_collection_preflight_failed", details: [{ message: (error instanceof Error ? error.message : "Validation failed.").slice(0, 240) }] }; }

    let lookup;
    try {
      lookup = await memoryRequest<{ task?: Record<string, unknown> | null }>("v1/tasks/" + encodeURIComponent(input.task_id));
    } catch {
      return { ok: false, error: "digital_product_task_lookup_failed" };
    }
    if (!isAuthorizedDigitalProductTask(lookup?.task)) return { ok: false, error: "active_digital_product_task_required" };

    const packageDraft = buildSvgPosterCollectionPackage({
      packageId: input.package_id,
      productId: input.product_id,
      createdAt: new Date().toISOString(),
      specification: parsed.data,
    });
    return createAndVerifySvgPosterCollectionPackage({
      package: packageDraft,
      idempotencyKey: input.idempotency_key,
      request: memoryRequest,
    });
  },
});

export default defineDynamic(ctx => canUseWriteTools(ctx) ? tool : null);
