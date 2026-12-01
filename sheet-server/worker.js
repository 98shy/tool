const encoder = new TextEncoder();

export default {
  async fetch(request, env) {
    if (request.headers.get("Origin") !== env.SITE_ORIGIN) {
      return new Response(null, { status: 403 });
    }
    const headers = {
      "Access-Control-Allow-Origin": env.SITE_ORIGIN,
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Cache-Control": "no-store",
      "Vary": "Origin",
    };
    if (new URL(request.url).pathname !== "/unlock") return new Response(null, { status: 404, headers });
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (request.method !== "POST") return new Response(null, { status: 405, headers });
    if (!/^[0-9]{6}$/.test(env.SHEET_PASSWORD ?? "") || !env.SHEET_URL) {
      return new Response(null, { status: 503, headers });
    }

    const key = request.headers.get("CF-Connecting-IP") || "unknown";
    const { success } = await env.SHEET_ATTEMPTS.limit({ key });
    if (!success) return new Response(null, { status: 429, headers: { ...headers, "Retry-After": "60" } });

    if (Number(request.headers.get("Content-Length")) > 256) return new Response(null, { status: 413, headers });
    const payload = await request.json().catch(() => null);
    const password = payload?.password;
    if (typeof password !== "string" || !/^[0-9]{6}$/.test(password) ||
        !crypto.subtle.timingSafeEqual(encoder.encode(password), encoder.encode(env.SHEET_PASSWORD))) {
      return new Response(null, { status: 401, headers });
    }

    return Response.json({ url: env.SHEET_URL }, { headers });
  },
};
