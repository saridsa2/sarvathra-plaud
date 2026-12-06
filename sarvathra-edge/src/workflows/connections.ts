import type { Env } from "../index.ts";
import { connectors, pageID } from "./registry.ts";
import { digest, providerFetch, WorkflowError } from "./http.ts";
interface Token { access: string; refresh?: string; expires: number; label: string }
interface OAuthState { provider: string; expires: number; verifier: string }
const encode = (s: Uint8Array) => btoa(String.fromCharCode(...s));
const decode = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const random = () => encode(crypto.getRandomValues(new Uint8Array(32))).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
const calendarScope = "https://www.googleapis.com/auth/calendar.events.readonly";
const notionVersion = "2026-12-01";
/** OAuth state and encrypted tokens live only in the private installation's DO. */
export class Connections {
  private storage: DurableObjectStorage;
  private env: Env;
  constructor(storage: DurableObjectStorage, env: Env) { this.storage = storage; this.env = env; }
  private configured(provider: string) { return !!this.env.CONNECTOR_ENCRYPTION_KEY && (provider === "google-calendar" ? !!this.env.GOOGLE_CLIENT_ID && !!this.env.GOOGLE_CLIENT_SECRET : provider === "notion" && !!this.env.NOTION_CLIENT_ID && !!this.env.NOTION_CLIENT_SECRET); }
  private async key() {
    if (!this.env.CONNECTOR_ENCRYPTION_KEY) throw new WorkflowError(503, "Connection setup is not configured.");
    return crypto.subtle.importKey("raw", decode(this.env.CONNECTOR_ENCRYPTION_KEY), "AES-GCM", false, ["encrypt", "decrypt"]);
  }
  private async save(provider: string, token: Token) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(provider) }, await this.key(), new TextEncoder().encode(JSON.stringify(token)));
    await this.storage.put(`connection:${provider}`, { iv: encode(iv), cipher: encode(new Uint8Array(cipher)) });
    await this.storage.delete(`attention:${provider}`);
  }
  private async load(provider: string): Promise<Token | undefined> {
    const saved = await this.storage.get<{ iv: string; cipher: string }>(`connection:${provider}`); if (!saved) return;
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: decode(saved.iv), additionalData: new TextEncoder().encode(provider) }, await this.key(), decode(saved.cipher));
    return JSON.parse(new TextDecoder().decode(plain));
  }
  async statuses() {
    return Promise.all(connectors.map(async provider => {
      const token = this.configured(provider.id) ? await this.load(provider.id) : undefined;
      const attention = await this.storage.get(`attention:${provider.id}`);
      return { ...provider, status: !this.configured(provider.id) ? "not_configured" : attention ? "needs_attention" : token ? "connected" : "disconnected", account: token?.label ?? null };
    }));
  }
  private redirect(provider: string) { return `${this.env.PUBLIC_ORIGIN}/v1/integrations/${provider}/callback`; }
  async connect(provider: string) {
    if (!this.configured(provider)) throw new WorkflowError(503, "This service needs backend setup before it can be connected.");
    const pending = await this.storage.list<OAuthState>({ prefix: "oauth:" });
    for (const [key, item] of pending) if (item.expires < Date.now()) { await this.storage.delete(key); pending.delete(key); }
    if (pending.size >= 8) throw new WorkflowError(429, "Finish the current connection attempt first.");
    const state = random(), verifier = random();
    await this.storage.put(`oauth:${await digest(state)}`, { provider, expires: Date.now() + 600000, verifier });
    const url = new URL(provider === "google-calendar" ? "https://accounts.google.com/o/oauth2/v2/auth" : "https://api.notion.com/v1/oauth/authorize");
    url.search = new URLSearchParams({ client_id: provider === "google-calendar" ? this.env.GOOGLE_CLIENT_ID! : this.env.NOTION_CLIENT_ID!, redirect_uri: this.redirect(provider), response_type: "code", state }).toString();
    if (provider === "google-calendar") {
      url.searchParams.set("scope", calendarScope); url.searchParams.set("access_type", "offline"); url.searchParams.set("prompt", "consent");
      const challenge = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
      url.searchParams.set("code_challenge", encode(challenge).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_")); url.searchParams.set("code_challenge_method", "S256");
    } else url.searchParams.set("owner", "user");
    return { url: url.toString() };
  }
  async callback(provider: string, url: URL) {
    const state = url.searchParams.get("state"); if (!state || state.length > 128) throw new WorkflowError(400, "Connection expired. Start again in Sarvathra.");
    const key = `oauth:${await digest(state)}`;
    const attempt = await this.storage.get<OAuthState>(key);
    if (!attempt || attempt.expires < Date.now() || attempt.provider !== provider) throw new WorkflowError(400, "Connection expired. Start again in Sarvathra.");
    await this.storage.delete(key);
    const code = url.searchParams.get("code"); if (!code || code.length > 4096 || url.searchParams.has("error")) throw new WorkflowError(400, "Connection cancelled. You can return to Sarvathra.");
    let result: any;
    if (provider === "google-calendar") {
      result = await providerFetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ code, client_id: this.env.GOOGLE_CLIENT_ID!, client_secret: this.env.GOOGLE_CLIENT_SECRET!, redirect_uri: this.redirect(provider), grant_type: "authorization_code", code_verifier: attempt.verifier }).toString() });
      if (typeof result.scope !== "string" || !result.scope.split(" ").includes(calendarScope) || !result.refresh_token) throw new WorkflowError(400, "Allow Calendar read access and reconnect.");
    } else {
      result = await this.notionToken({ grant_type: "authorization_code", code, redirect_uri: this.redirect(provider) });
    }
    if (typeof result.access_token !== "string") throw new WorkflowError(502, "The service did not return a connection.");
    await this.save(provider, { access: result.access_token, refresh: result.refresh_token, expires: result.expires_in ? Date.now() + Number(result.expires_in) * 1000 : Number.MAX_SAFE_INTEGER, label: provider === "notion" ? String(result.workspace_name ?? "Notion workspace").slice(0,100) : "Primary calendar" });
  }
  private notionToken(body: unknown) { return providerFetch("https://api.notion.com/v1/oauth/token", { method: "POST", headers: { Authorization: `Basic ${btoa(`${this.env.NOTION_CLIENT_ID}:${this.env.NOTION_CLIENT_SECRET}`)}`, "Content-Type": "application/json", "Notion-Version": notionVersion }, body: JSON.stringify(body) }); }
  private async access(provider: string) {
    if (await this.storage.get(`attention:${provider}`)) throw new WorkflowError(424, "Reconnect this service.");
    const token = await this.load(provider); if (!token) throw new WorkflowError(424, "Connect this service before running the agent.");
    if (token.expires > Date.now() + 60000) return token.access;
    if (!token.refresh) throw new WorkflowError(424, "Reconnect this service.");
    try {
      const result = provider === "google-calendar" ? await providerFetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: this.env.GOOGLE_CLIENT_ID!, client_secret: this.env.GOOGLE_CLIENT_SECRET!, refresh_token: token.refresh, grant_type: "refresh_token" }).toString() }) : await this.notionToken({ grant_type: "refresh_token", refresh_token: token.refresh });
      if (typeof result.access_token !== "string") throw new Error("token");
      token.access = result.access_token; token.refresh = result.refresh_token ?? token.refresh; token.expires = Date.now() + (Number(result.expires_in) || 3600) * 1000;
      await this.save(provider, token); return token.access;
    } catch { await this.storage.put(`attention:${provider}`, true); throw new WorkflowError(424, "Reconnect this service."); }
  }
  async check(provider: string) { await this.access(provider); }
  async disconnect(provider: string) {
    const pending = await this.storage.list<OAuthState>({ prefix: "oauth:" });
    for (const [key, state] of pending) if (state.provider === provider) await this.storage.delete(key);
    // Block further use immediately; retain encrypted credentials if revocation must be retried.
    const token = await this.load(provider);
    await this.storage.put(`attention:${provider}`, true);
    if (token) {
      try {
        const response = await fetch(provider === "google-calendar" ? "https://oauth2.googleapis.com/revoke" : "https://api.notion.com/v1/oauth/revoke", {
          method: "POST", redirect: "manual", signal: AbortSignal.timeout(20000),
          headers: provider === "google-calendar" ? { "Content-Type": "application/x-www-form-urlencoded" } : { Authorization: `Basic ${btoa(`${this.env.NOTION_CLIENT_ID}:${this.env.NOTION_CLIENT_SECRET}`)}`, "Content-Type": "application/json", "Notion-Version": notionVersion },
          body: provider === "google-calendar" ? new URLSearchParams({ token: token.refresh ?? token.access }).toString() : JSON.stringify({ token: token.access }),
        });
        await response.body?.cancel();
        if (!response.ok && !(provider === "google-calendar" && response.status === 400)) throw new Error("revoke");
      } catch { throw new WorkflowError(502, "Access is paused. Disconnect again to finish revoking access."); }
    }

    await this.storage.delete(`connection:${provider}`); await this.storage.delete(`attention:${provider}`);
  }
  private async request(provider: string, url: string, method = "GET", body?: unknown) {
    try { return await providerFetch(url, { method, headers: { Authorization: `Bearer ${await this.access(provider)}`, "Content-Type": "application/json", ...(provider === "notion" ? { "Notion-Version": notionVersion } : {}) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); }
    catch (e) { if (e instanceof WorkflowError && e.status === 424) await this.storage.put(`attention:${provider}`, true); throw e; }
  }
  async events(start: string, duration: number) {
    const time = Date.parse(start); if (!Number.isFinite(time)) throw new WorkflowError(400, "This recording has no reliable recording date for Calendar matching.");
    const url = new URL("https://www.googleapis.com/calendar/v3/calendars/primary/events");
    url.search = new URLSearchParams({ timeMin: new Date(time - 300000).toISOString(), timeMax: new Date(time + duration * 1000 + 300000).toISOString(), singleEvents: "true", orderBy: "startTime", maxResults: "20", fields: "items(id,summary,start,end,description),nextPageToken" }).toString();
    const result = await this.request("google-calendar", url.toString());
    return { events: (result.items ?? []).map((e: any) => ({ title: String(e.summary ?? "Untitled meeting").slice(0,200), start: e.start?.dateTime ?? e.start?.date, end: e.end?.dateTime ?? e.end?.date, description: String(e.description ?? "").slice(0,1000) })), truncated: !!result.nextPageToken };
  }
  async pages(cursor?: string) {
    const data = await this.request("notion", "https://api.notion.com/v1/search", "POST", { filter: { value: "page", property: "object" }, page_size: 50, ...(cursor ? { start_cursor: cursor } : {}) });
    return { items: (data.results ?? []).filter((p: any) => !p.archived && !p.in_trash).map((p: any) => ({ id: p.id, title: (Object.values(p.properties ?? {}) as any[]).find(x => x.type === "title")?.title?.map((t: any) => t.plain_text ?? t.text?.content ?? "").join("").slice(0,200) || "Untitled page" })), cursor: data.has_more ? data.next_cursor : null };
  }
  async createPage(parent: string, title: string, content: string) {
    if (!pageID(parent) || !title || title.length > 80 || !content || content.length > 12000) throw new WorkflowError(400, "Check the page content and destination.");
    const chunks = content.match(/[\s\S]{1,1800}/gu) ?? [];
    const data = await this.request("notion", "https://api.notion.com/v1/pages", "POST", { parent: { type: "page_id", page_id: parent }, properties: { title: { type: "title", title: [{ type: "text", text: { content: title } }] } }, children: chunks.map(text => ({ object: "block", type: "paragraph", paragraph: { rich_text: [{ type: "text", text: { content: text } }] } })) });
    if (!pageID(data.id)) throw new WorkflowError(502, "Could not verify the created page.");
    return { pageID: data.id, url: `https://www.notion.so/${data.id.replace(/-/g, "")}`, text: content };
  }
}
