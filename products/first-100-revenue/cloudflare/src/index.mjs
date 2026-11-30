import { APP_HTML, RECONCILE_MODULE, SAMPLE_ACTIVE, SAMPLE_INVENTORY } from "./site-assets.mjs";

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
};

const ASSET_HEADERS = {
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
};

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: JSON_HEADERS,
  });
}

function assetResponse(body, contentType) {
  return new Response(body, {
    headers: { ...ASSET_HEADERS, "content-type": contentType },
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      if (request.method !== "GET") {
        return jsonResponse({ error: "method_not_allowed" }, 405);
      }
      return jsonResponse({
        service: "first-100-revenue-app",
        status: "ok",
        mode: "local-inventory-audit",
      });
    }

    if (url.pathname.startsWith("/api/")) {
      return jsonResponse({ error: "not_found" }, 404);
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", {
        status: 405,
        headers: { allow: "GET, HEAD", "cache-control": "no-store" },
      });
    }

    if (url.pathname === "/") {
      return Response.redirect(new URL("/inventory-audit/", url), 302);
    }

    if (url.pathname === "/inventory-audit") {
      return Response.redirect(new URL("/inventory-audit/", url), 308);
    }

    let body;
    let contentType;
    if (url.pathname === "/inventory-audit/") {
      body = APP_HTML;
      contentType = "text/html; charset=utf-8";
    } else if (url.pathname === "/inventory-audit/reconcile.mjs") {
      body = RECONCILE_MODULE;
      contentType = "text/javascript; charset=utf-8";
    } else if (url.pathname === "/inventory-audit/samples/sample-active-listings.csv") {
      body = SAMPLE_ACTIVE;
      contentType = "text/csv; charset=utf-8";
    } else if (url.pathname === "/inventory-audit/samples/sample-physical-inventory.csv") {
      body = SAMPLE_INVENTORY;
      contentType = "text/csv; charset=utf-8";
    }

    if (body !== undefined) {
      return assetResponse(request.method === "HEAD" ? null : body, contentType);
    }

    if (env.ASSETS && typeof env.ASSETS.fetch === "function") {
      return env.ASSETS.fetch(request);
    }

    return new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
  },
};
