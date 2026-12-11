import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

export function respond(body: unknown, status: number, origin: string) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Vary": "Origin",
    },
  });
}

type AdminClient = ReturnType<typeof createClient>;

export function adminRequest(
  handler: (request: Request, origin: string, caller: AdminClient, admin: AdminClient, callerId: string) => Promise<Response>,
  additionalOrigins = "",
) {
  return async (request: Request) => {
    const origin = request.headers.get("Origin") ?? "";
    const allowedOrigins = [Deno.env.get("APP_ALLOWED_ORIGINS") ?? "", additionalOrigins]
      .join(",").split(",").map(value => value.trim()).filter(Boolean);
    if (!allowedOrigins.includes(origin)) return respond({ error: "ORIGIN_NOT_ALLOWED" }, 403, origin);
    if (request.method === "OPTIONS") return respond(null, 200, origin);
    if (request.method !== "POST") return respond({ error: "METHOD_NOT_ALLOWED" }, 405, origin);

    const authorization = request.headers.get("Authorization");
    if (!authorization) return respond({ error: "AUTH_REQUIRED" }, 401, origin);
    const url = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anonKey || !serviceKey) return respond({ error: "FUNCTION_NOT_CONFIGURED" }, 500, origin);

    try {
      const caller = createClient(url, anonKey, {
        db: { schema: "app" },
        global: { headers: { Authorization: authorization } },
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data: { user }, error: authError } = await caller.auth.getUser();
      if (authError || !user) return respond({ error: "AUTH_REQUIRED" }, 401, origin);
      const { data: isAdmin, error: roleError } = await caller.schema("app").rpc("is_admin");
      if (roleError || !isAdmin) return respond({ error: "ADMIN_REQUIRED" }, 403, origin);

      const admin = createClient(url, serviceKey, {
        db: { schema: "app" },
        auth: { persistSession: false, autoRefreshToken: false },
      });
      return await handler(request, origin, caller, admin, user.id);
    } catch {
      return respond({ error: "ADMIN_REQUEST_FAILED" }, 500, origin);
    }
  };
}

export function validAdminPassword(value: unknown): value is string {
  return typeof value === "string" && value.length >= 8 && new TextEncoder().encode(value).length <= 72;
}
