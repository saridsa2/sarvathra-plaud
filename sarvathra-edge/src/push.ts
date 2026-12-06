/** APNs credentials stay in Worker secrets. No transcript text enters a push. */
export interface PushEnv {
  APNS_PRIVATE_KEY: string;
  APNS_KEY_ID: string;
  APNS_TEAM_ID: string;
  APNS_TOPIC: string;
  APNS_ENVIRONMENT: "sandbox" | "production";
}
const bytes = (value: string) => new TextEncoder().encode(value);
const base64url = (value: Uint8Array) => btoa(String.fromCharCode(...value)).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
let cached: { token: string; until: number; identity: string } | undefined;
async function token(env: PushEnv): Promise<string> {
  const identity = `${env.APNS_KEY_ID}:${env.APNS_TEAM_ID}`;
  if (cached?.identity === identity && cached.until > Date.now()) return cached.token;
  const pem = env.APNS_PRIVATE_KEY.replace(/-----[^-]+-----/g, "").replace(/\s/g, "");
  const key = await crypto.subtle.importKey("pkcs8", Uint8Array.from(atob(pem), c => c.charCodeAt(0)), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const header = base64url(bytes(JSON.stringify({ alg: "ES256", kid: env.APNS_KEY_ID })));
  const claims = base64url(bytes(JSON.stringify({ iss: env.APNS_TEAM_ID, iat: Math.floor(Date.now() / 1000) })));
  const unsigned = `${header}.${claims}`;
  const signature = new Uint8Array(await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, bytes(unsigned)));
  const value = `${unsigned}.${base64url(signature)}`;
  cached = { identity, token: value, until: Date.now() + 45 * 60000 };
  return value;
}
export async function sendPush(env: PushEnv, deviceToken: string, jobID: string, failed: boolean, destination: "ask" | "agents" = "ask", review = false): Promise<"sent" | "invalid" | "retry" | "unavailable"> {
  if (!env.APNS_PRIVATE_KEY || !env.APNS_KEY_ID || !env.APNS_TEAM_ID || !env.APNS_TOPIC || !["sandbox", "production"].includes(env.APNS_ENVIRONMENT)) return "unavailable";
  const host = env.APNS_ENVIRONMENT === "sandbox" ? "api.sandbox.push.apple.com" : "api.push.apple.com";
  const response = await fetch(`https://${host}/3/device/${deviceToken}`, {
    method: "POST", redirect: "manual", signal: AbortSignal.timeout(15000),
    headers: { authorization: `bearer ${await token(env)}`, "content-type": "application/json",
      "apns-topic": env.APNS_TOPIC, "apns-push-type": "alert", "apns-priority": "10",
      "apns-id": jobID, "apns-collapse-id": jobID, "apns-expiration": String(Math.floor(Date.now() / 1000) + 86400) },
    body: JSON.stringify({ aps: { alert: { title: "Sarvathra", body: destination === "agents" ? (review ? "Your agent has a result to review." : failed ? "Your agent needs attention." : "Your agent finished.") : failed ? "Your question needs another try." : "Your answer is ready." }, sound: "default", "thread-id": `sarvathra-${destination}` }, job_id: jobID, destination }),
  });
  if (response.ok) { await response.body?.cancel(); return "sent"; }
  console.warn("APNs rejected notification", { status: response.status });
  const body = await response.json().catch(() => ({})) as { reason?: string };
  if (response.status === 410 || ["BadDeviceToken", "DeviceTokenNotForTopic"].includes(body.reason ?? "")) return "invalid";
  return response.status === 429 || response.status >= 500 ? "retry" : "unavailable";
}
