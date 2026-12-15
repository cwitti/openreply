import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { encryptToken, decryptToken } from "@/lib/meta/oauth";

export const provider = "https://api.superclerk.com";
export const apps = "instagram facebook-page linkedin-profile linkedin-page threads tiktok youtube google-business-profile";
export const random = () => randomBytes(32).toString("base64url");
export const challenge = (s: string) => createHash("sha256").update(s).digest("base64url");

const envelope = z.object({
  purpose: z.enum(["signin", "session", "frame"]),
  owner: z.string(),
  expires: z.number(),
  value: z.string(),
  label: z.string(),
});

type Purpose = z.infer<typeof envelope>["purpose"];

export function seal(purpose: Purpose, owner: string, value: string, seconds: number, label = "") {
  const data = { purpose, owner, expires: Date.now() + seconds * 1000, value, label };
  return Buffer.from(encryptToken(JSON.stringify(data)), "base64").toString("base64url");
}

export function unseal(purpose: Purpose, owner: string, token?: string) {
  if (!token) return null;
  try {
    const data = envelope.parse(JSON.parse(decryptToken(Buffer.from(token, "base64url").toString("base64"))));
    return data.purpose === purpose && data.owner === owner && data.expires > Date.now() ? data : null;
  } catch {
    return null;
  }
}

// Next has already decoded each segment. Keep provider IDs opaque and encode
// them once on the way out, as the Superclerk SDK does. Reject path controls
// and nested escapes before matching any route.
export function validSegment(value: string) {
  return value.length > 0 && value !== "." && value !== ".." &&
    !/[\\/%\p{Cc}]/u.test(value);
}

// Explicit SDK operations only. Never expose the generic connection proxy or tools API.
const endpoints: Record<string, RegExp> = {
  GET: /^v1\/(?:connections(?:\/[^/]+\/accounts)?|social\/(?:accounts(?:\/[^/]+\/analytics(?:\/posts)?)?|(?:media|posts)(?:\/[^/]+)?))$/,
  POST: /^v1\/(?:connect\/links|connections\/[^/]+\/accounts|social\/posts(?:\/[^/]+\/(?:cancel|reschedule))?)$/,
  PUT: /^v1\/social\/posts\/[^/]+$/,
  DELETE: /^v1\/social\/accounts\/[^/]+$/,
};

export function allowed(method: string, path: string) {
  return Object.hasOwn(endpoints, method) && path.split("/").every(validSegment) && endpoints[method].test(path);
}

export const uploadMeta = z.object({
  filename: z.string().min(1).max(255).regex(/^[^\r\n]+$/),
  contentType: z.enum(["image/jpeg", "image/png", "image/webp", "video/mp4"]),
  storageAccess: z.enum(["public", "private"]),
  sizeBytes: z.number().int().positive().max(4194304),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
}).strict();

export function problem(status: number, message: string) {
  return Response.json({ error: { code: "planner_error", message } }, { status });
}

export function send(url: string, init?: RequestInit) {
  return fetch(url, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(45000), ...init });
}

export async function upload(request: Request, authorization: string) {
  const meta = uploadMeta.safeParse(JSON.parse(decodeURIComponent(request.headers.get("x-upload") ?? "null")));
  const key = request.headers.get("idempotency-key");
  if (!meta.success || !key || Number(request.headers.get("content-length")) !== meta.data.sizeBytes) {
    return problem(400, "Invalid upload metadata or file size");
  }
  const created = await send(provider + "/v1/social/media", {
    method: "POST",
    headers: { authorization, "content-type": "application/json", "idempotency-key": key },
    body: JSON.stringify(meta.data),
  });
  if (!created.ok) return created;
  const { asset, upload } = await created.json();
  if (asset.status === "ready") return Response.json(asset);
  if (!/^https:\/\//.test(upload.url) || upload.method !== "PUT") return problem(502, "Invalid upload destination");
  const stored = await send(upload.url, {
    method: "PUT", headers: upload.headers, body: await request.arrayBuffer(),
  });
  if (!stored.ok && stored.status !== 412) return problem(502, "File could not be stored");
  return send(provider + "/v1/social/media/" + encodeURIComponent(asset.id) + "/confirm", {
    method: "POST", headers: { authorization, "idempotency-key": crypto.randomUUID() },
  });
}
