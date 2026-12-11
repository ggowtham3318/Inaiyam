import { adminRequest, respond, validAdminPassword } from "../_shared/admin-request.ts";

function text(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function validBirthDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) return false;
  const today = new Date();
  const birthday = value.slice(5);
  const age = today.getUTCFullYear() - date.getUTCFullYear() - Number(today.toISOString().slice(5, 10) < birthday);
  return age >= 18 && age <= 100;
}

Deno.serve(adminRequest(async (request, origin, caller, admin, callerId) => {
  const multipart = request.headers.get("Content-Type")?.startsWith("multipart/form-data");
  const form = multipart ? await request.formData().catch(() => null) : null;
  const photo = form?.get("photo");
  const rawDetails = form?.get("details");
  let body;
  try {
    body = multipart ? (typeof rawDetails === "string" ? JSON.parse(rawDetails) : null) : await request.json();
  } catch {
    return respond({ error: "INVALID_USER_DETAILS" }, 400, origin);
  }
  const details = body?.profile;
  const publishProfile = body?.publish_profile === true;
  const email = text(body?.email).toLowerCase();
  const displayName = text(details?.display_name ?? body?.display_name);
  const gender = details?.gender ?? body?.gender;
  const password = body?.password;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || !displayName || displayName.length > 100 ||
    !["male", "female", "other"].includes(gender) || !validAdminPassword(password)) {
    return respond({ error: "INVALID_USER_DETAILS" }, 400, origin);
  }
  const dob = text(details?.date_of_birth);
  const maritalStatusId = text(details?.marital_status_id);
  const mobile = text(details?.mobile_number);
  const city = text(details?.city);
  const state = text(details?.state);
  const country = text(details?.country);
  const occupation = text(details?.occupation);
  const address = text(details?.full_address);
  const introduction = text(details?.about_me);
  const preferences = text(details?.partner_preferences);
  if (multipart || details !== undefined || publishProfile) {
    const validText = [[displayName, 2, 100], [city, 2, 100], [state, 2, 100], [country, 1, 100],
      [occupation, 2, 200], [address, 10, 1000], [introduction, 30, 5000], [preferences, 10, 2000]] as const;
    if (!validBirthDate(dob) || (mobile && !/^\+91[6-9]\d{9}$/.test(mobile)) ||
      !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(maritalStatusId) ||
      validText.some(([value, min, max]) => value.length < min || value.length > max)) {
      return respond({ error: "INVALID_PROFILE_DETAILS" }, 400, origin);
    }
    const { data: maritalStatus, error: lookupError } = await caller.from("lookup_marital_statuses")
      .select("id").eq("id", maritalStatusId).eq("is_active", true).maybeSingle();
    if (lookupError) return respond({ error: "PROFILE_LOOKUP_FAILED" }, 500, origin);
    if (!maritalStatus) return respond({ error: "INVALID_PROFILE_DETAILS" }, 400, origin);
  }
  if (photo != null && (!(photo instanceof File) || !["image/jpeg", "image/png", "image/webp"].includes(photo.type) ||
    photo.size === 0 || photo.size > 5 * 1024 * 1024)) {
    return respond({ error: "INVALID_PROFILE_PHOTO" }, 400, origin);
  }

  const { data: { user }, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: displayName, gender },
    app_metadata: { portal_created_by: callerId },
  });
  if (error?.code === "email_exists" || error?.code === "user_already_exists") {
    return respond({ error: "USER_ALREADY_EXISTS" }, 409, origin);
  }
  if (error?.code === "weak_password") return respond({ error: "WEAK_PASSWORD" }, 400, origin);
  if (error?.code === "email_address_invalid" || error?.code === "validation_failed") {
    return respond({ error: "INVALID_USER_DETAILS" }, 400, origin);
  }
  if (error || !user) {
    console.error("admin-create-user Auth provisioning failed", error?.code ?? "MISSING_USER");
    return respond({ error: "USER_CREATION_FAILED" }, 500, origin);
  }

  const bucket = admin.storage.from("photos-approved");
  let photoPath: string | undefined;
  try {
    const { data: profileId, error: profileError } = await caller.rpc("admin_complete_user_profile", {
      p_user_id: user.id,
      p_display_name: displayName,
      p_date_of_birth: dob || null,
      p_gender: gender,
      p_marital_status_id: maritalStatusId || null,
      p_mobile_number: mobile || null,
      p_city: city || null,
      p_state: state || null,
      p_country: country || null,
      p_occupation: occupation || null,
      p_full_address: address || null,
      p_about_me: introduction || null,
      p_partner_preferences: preferences || null,
    });
    if (profileError || !profileId) throw new Error(profileError?.code ?? "PROFILE_NOT_FOUND");
    if (photo instanceof File) {
      photoPath = `${user.id}/${crypto.randomUUID()}-${photo.name.replace(/[^a-zA-Z0-9._-]/g, "-").slice(-120)}`;
      const { error: uploadError } = await bucket.upload(photoPath, photo, { upsert: false });
      if (uploadError) throw new Error("PHOTO_UPLOAD_FAILED");
      const { error: attachError } = await caller.rpc("add_profile_photo", {
        p_profile_id: profileId, p_storage_path: photoPath, p_is_primary: true,
      });
      if (attachError) throw new Error(attachError.code ?? "PHOTO_ATTACH_FAILED");
    }
    if (publishProfile) {
      const { error: publishError } = await caller.rpc("admin_set_profile_status", {
        p_profile_id: profileId, p_status: "approved",
      });
      if (publishError) throw new Error(publishError.code ?? "PROFILE_PUBLISH_FAILED");
    }
    return respond({ ok: true, user_id: user.id, profile_saved: true, profile_published: publishProfile }, 200, origin);
  } catch (cause) {
    console.error("admin-create-user profile provisioning failed", cause instanceof Error ? cause.message : "UNKNOWN");
    const fileCleanup = photoPath ? await bucket.remove([photoPath]).catch(() => ({ error: true })) : null;
    const cleanup = await admin.auth.admin.deleteUser(user.id).catch(() => ({ error: true }));
    if (cleanup.error || fileCleanup?.error) {
      console.error("admin-create-user cleanup failed", { userId: user.id });
      return respond({ error: "PROVISIONING_INCOMPLETE" }, 500, origin);
    }
    return respond({ error: "PROFILE_SAVE_FAILED" }, 500, origin);
  }
}, Deno.env.get("ADMIN_CREATE_USER_ALLOWED_ORIGINS")));
