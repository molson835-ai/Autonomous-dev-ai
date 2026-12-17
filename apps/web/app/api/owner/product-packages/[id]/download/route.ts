import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createInventoryWorkbook } from "../../../../../../../../agent/lib/inventory-workbook-generator.mjs";
import { createGeneralXlsxWorkbook } from "../../../../../../../../agent/lib/general-xlsx-workbook-generator.mjs";
import { createSvgPosterCollectionZip } from "../../../../../../../../agent/lib/svg-poster-collection-generator.mjs";
import { OWNER_SESSION_COOKIE, getVerifiedOwnerLogin, isSameOriginRequest } from "@/lib/owner-github";
import { prepareProductPackageDownload } from "@/lib/product-package-download.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MEMORY_API = "https://autonomous-dev-memory.molson835.workers.dev";
const REQUEST_TIMEOUT_MS = 15_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Origin not allowed." }, { status: 403, headers: { "cache-control": "no-store" } });
  }

  const ownerLogin = await getVerifiedOwnerLogin();
  if (ownerLogin !== "molson835-ai") {
    return NextResponse.json({ error: "Sign in with the owner GitHub account to download this product." }, { status: 401, headers: { "cache-control": "no-store" } });
  }

  const { id } = await context.params;
  if (!UUID.test(id)) {
    return NextResponse.json({ error: "A valid product package ID is required." }, { status: 400, headers: { "cache-control": "no-store" } });
  }
  const token = (await cookies()).get(OWNER_SESSION_COOKIE)?.value;
  if (!token || token.length > 4096) {
    return NextResponse.json({ error: "Owner session expired." }, { status: 401, headers: { "cache-control": "no-store" } });
  }

  try {
    const upstream = await fetch(MEMORY_API + "/v1/owner/product-packages/" + encodeURIComponent(id), {
      headers: { authorization: "Bearer " + token, accept: "application/json" },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!upstream.ok) {
      return NextResponse.json(
        { error: upstream.status === 404 ? "Product package not found." : "Could not verify the stored product package." },
        { status: upstream.status === 404 ? 404 : 502, headers: { "cache-control": "no-store" } },
      );
    }
    const payload: unknown = await upstream.json();
    if (!payload || typeof payload !== "object" || !("package" in payload)) {
      return NextResponse.json({ error: "The package service returned an invalid response." }, { status: 502, headers: { "cache-control": "no-store" } });
    }
    const pkg = (payload as { package: { product?: { generator_id?: string } } }).package;
    const generate = pkg?.product?.generator_id === "xlsx-general-table"
      ? createGeneralXlsxWorkbook
      : pkg?.product?.generator_id === "xlsx-inventory-checker"
        ? createInventoryWorkbook
        : pkg?.product?.generator_id === "svg-poster-collection"
          ? createSvgPosterCollectionZip
          : undefined;
    const result = await prepareProductPackageDownload(pkg, generate);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status, headers: { "cache-control": "no-store" } });
    }
    if (typeof result.mediaType !== "string" || !result.mediaType.trim()) {
      return NextResponse.json({ error: "The verified package is missing its media type." }, { status: 502, headers: { "cache-control": "no-store" } });
    }

    return new Response(result.bytes, {
      status: 200,
      headers: {
        "content-type": result.mediaType,
        "content-disposition": 'attachment; filename="' + result.filename + '"',
        "content-length": String(result.bytes.byteLength),
        "x-content-type-options": "nosniff",
        "cache-control": "no-store, private",
        "x-eve-output-sha256": String(result.sha256),
      },
    });
  } catch {
    return NextResponse.json({ error: "The owner download request failed or timed out. No file was delivered." }, { status: 502, headers: { "cache-control": "no-store" } });
  }
}
