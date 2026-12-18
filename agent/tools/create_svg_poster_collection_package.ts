import { defineDynamic, defineTool } from "eve/tools";
import { z } from "zod";
import { buildSvgPosterCollectionPackage, createAndVerifySvgPosterCollectionPackage } from "../lib/svg-poster-collection-package.mjs";
import { createSvgPosterCollectionZip } from "../lib/svg-poster-collection-generator.mjs";
import { memoryRequest } from "../lib/memory-client";
import { canUseOwnerCreativeTools } from "../lib/tool-access";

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
  posters: z.array(poster).min(1).max(8),
}).strict().superRefine((value, context) => {
  const slugs = value.posters.map(item => item.slug);
  if (new Set(slugs).size !== slugs.length) context.addIssue({ code: z.ZodIssueCode.custom, path: ["posters"], message: "Poster slugs must be unique." });
});

const tool = defineTool({
  deferred: true,
  description:
    "Owner-only poster creation; no task proposal is needed. Inputs: package_id, product_id, idempotency_key (UUIDs), and specification {title, subtitle, posters}. Supply 1–8 posters; each has unique slug, title, caption, shape (blob/cloud/star/flower/mushroom/jelly/capsule/ghost), background/body/accent hex colors, and mood. Returns a privately stored, read-back-verified ZIP regenerated for owner download. Contains original 18x24-inch SVG posters, preview contact sheet, README, and SHA-256 checks. SVG only, not PNG/JPEG or photographic AI art. Draft package only; no publishing, sales, paid services, or external actions. Exposed only to the verified owner in Production; hidden in read-only turns. Stops on storage or validation errors.",
  inputSchema: z.object({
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

export default defineDynamic(ctx => canUseOwnerCreativeTools(ctx) ? tool : null);
