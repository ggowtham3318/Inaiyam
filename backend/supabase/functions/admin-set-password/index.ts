import { adminRequest, respond, validAdminPassword } from "../_shared/admin-request.ts";

Deno.serve(adminRequest(async (request, origin, _caller, admin, callerId) => {
  const body = await request.json().catch(() => null);
  const { user_id: userId, password } = body ?? {};
  if (typeof userId !== "string" || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(userId) ||
    !validAdminPassword(password)) {
    return respond({ error: "INVALID_PASSWORD_CHANGE" }, 400, origin);
  }

  const { data: roles, error: roleError } = await admin.from("user_roles").select("role").eq("user_id", userId);
  if (roleError) return respond({ error: "USER_LOOKUP_FAILED" }, 500, origin);
  if (userId === callerId || roles?.some(row => row.role === "admin" || row.role === "moderator")) {
    return respond({ error: "CANNOT_CHANGE_STAFF_PASSWORD" }, 403, origin);
  }

  // GoTrue writes this server-controlled marker and the password in one transaction.
  const { error } = await admin.auth.admin.updateUserById(userId, {
    password,
    app_metadata: { portal_password_change_id: crypto.randomUUID() },
  });
  if (error?.code === "user_not_found") return respond({ error: "USER_NOT_FOUND" }, 404, origin);
  if (error?.code === "weak_password" || error?.code === "same_password") {
    return respond({ error: error.code }, 400, origin);
  }
  if (error) return respond({ error: "PASSWORD_CHANGE_FAILED" }, 500, origin);
  return respond({ ok: true }, 200, origin);
}));
