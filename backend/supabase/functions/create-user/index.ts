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

Deno.serve(async (request) => {
  const origin = request.headers.get("Origin") ?? "";
  const allowedOrigins = (Deno.env.get("APP_ALLOWED_ORIGINS") ?? "").split(",").map((value) => value.trim()).filter(Boolean);
  if (!allowedOrigins.includes(origin)) return respond({ error: "ORIGIN_NOT_ALLOWED" }, 403, origin);
  if (request.method === "OPTIONS") return new Response("ok", { status: 200, headers: {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  } });
  if (request.method !== "POST") return respond({ error: "METHOD_NOT_ALLOWED" }, 405, origin);
  const authorization = request.headers.get("Authorization");
  if (!authorization) return respond({ error: "AUTH_REQUIRED" }, 401, origin);

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !anonKey || !serviceKey) return respond({ error: "FUNCTION_NOT_CONFIGURED" }, 500, origin);
    const caller = createClient(url, anonKey, { global: { headers: { Authorization: authorization } }, db: { schema: "app" } });
    const { data: { user }, error: authError } = await caller.auth.getUser();
    if (authError || !user) return respond({ error: "AUTH_REQUIRED" }, 401, origin);
    const { data: isAdmin, error: roleError } = await caller.schema("app").rpc("is_admin");
    if (roleError || !isAdmin) return respond({ error: "ADMIN_REQUIRED" }, 403, origin);

    const body = await request.json();
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const verificationToken = typeof body?.verification_token === "string" ? body.verification_token : "";
    const displayName = typeof body?.display_name === "string" ? body.display_name.trim() : "";
    const gender = body?.gender;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || !displayName || displayName.length > 100 ||
      !["male", "female", "other"].includes(gender)) {
      return respond({ error: "INVALID_USER_DETAILS" }, 400, origin);
    }

    const admin = createClient(url, serviceKey, { db: { schema: "app" } });
    const { data: { user: verifiedUser }, error: verifiedUserError } = await admin.auth.getUser(verificationToken);
    if (verifiedUserError || !verifiedUser || verifiedUser.email?.toLowerCase() !== email || !verifiedUser.email_confirmed_at ||
      verifiedUser.user_metadata?.admin_create_requested !== true || verifiedUser.user_metadata?.admin_created_by !== user.id) {
      return respond({ error: "EMAIL_VERIFICATION_REQUIRED" }, 403, origin);
    }
    const { data: profileId, error: profileError } = await caller.schema("app").rpc("admin_complete_user_profile", {
      p_user_id: verifiedUser.id,
      p_display_name: displayName,
      p_date_of_birth: null,
      p_gender: gender,
      p_marital_status_id: null,
      p_mobile_number: null,
      p_city: null,
      p_state: null,
      p_country: null,
      p_occupation: null,
      p_full_address: null,
      p_about_me: null,
      p_partner_preferences: null,
    });
    if (profileError || !profileId) {
      console.error("create-user profile update failed", profileError?.message ?? "profile not found");
      if (profileError?.message.includes("EMAIL_VERIFICATION_REQUIRED")) return respond({ error: "EMAIL_VERIFICATION_REQUIRED" }, 403, origin);
      if (profileError?.message.includes("PROFILE_DETAILS_INVALID") || profileError?.message.includes("MARITAL_STATUS_INVALID")) return respond({ error: "INVALID_USER_DETAILS" }, 400, origin);
      return respond({ ok: true, user_id: verifiedUser.id, profile_saved: false }, 200, origin);
    }
    return respond({ ok: true, user_id: verifiedUser.id, profile_saved: true }, 200, origin);
  } catch (error) {
    console.error("create-user failed", error instanceof Error ? error.message : "unknown error");
    return respond({ error: "USER_CREATION_FAILED" }, 500, origin);
  }
});
