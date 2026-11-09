import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

function respond(body: unknown, status: number, origin: string) {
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

Deno.serve(async request => {
  const origin = request.headers.get("Origin") ?? "";
  const allowedOrigins = (Deno.env.get("APP_ALLOWED_ORIGINS") ?? "").split(",").map(value => value.trim()).filter(Boolean);
  if (!allowedOrigins.includes(origin)) return respond({ error: "ORIGIN_NOT_ALLOWED" }, 403, origin);
  if (request.method === "OPTIONS") {
    return new Response("ok", { status: 200, headers: {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Vary": "Origin",
    } });
  }
  if (request.method !== "POST") return respond({ error: "METHOD_NOT_ALLOWED" }, 405, origin);
  const authorization = request.headers.get("Authorization");
  if (!authorization) return respond({ error: "AUTH_REQUIRED" }, 401, origin);

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anonKey || !serviceKey) return respond({ error: "FUNCTION_NOT_CONFIGURED" }, 500, origin);

    const caller = createClient(url, anonKey, { global: { headers: { Authorization: authorization } }, db: { schema: "app" } });
    const { data: { user: adminUser }, error: authError } = await caller.auth.getUser();
    if (authError || !adminUser) return respond({ error: "AUTH_REQUIRED" }, 401, origin);
    const { data: isAdmin, error: roleError } = await caller.schema("app").rpc("is_admin");
    if (roleError || !isAdmin) return respond({ error: "ADMIN_REQUIRED" }, 403, origin);

    const body = await request.json();
    const userId = typeof body?.user_id === "string" ? body.user_id : "";
    if (!userId || userId === adminUser.id) return respond({ error: "CANNOT_DELETE_ADMIN" }, 400, origin);

    const admin = createClient(url, serviceKey, { db: { schema: "app" } });
    const { data: target, error: targetError } = await admin.auth.admin.getUserById(userId);
    if (targetError || !target.user) return respond({ error: "USER_NOT_FOUND" }, 404, origin);
    const { data: targetRoles, error: targetRoleError } = await admin.from("user_roles").select("role").eq("user_id", userId);
    if (targetRoleError) return respond({ error: "USER_LOOKUP_FAILED" }, 500, origin);
    if ((targetRoles ?? []).some(row => row.role === "admin" || row.role === "moderator")) {
      return respond({ error: "CANNOT_DELETE_ADMIN" }, 400, origin);
    }

    const { error: deleteError } = await admin.auth.admin.deleteUser(userId);
    if (deleteError) {
      console.error("delete-user failed", deleteError.message);
      return respond({ error: "USER_DELETE_FAILED" }, 500, origin);
    }
    return respond({ ok: true, user_id: userId }, 200, origin);
  } catch (error) {
    console.error("delete-user failed", error instanceof Error ? error.message : "unknown error");
    return respond({ error: "USER_DELETE_FAILED" }, 500, origin);
  }
});
