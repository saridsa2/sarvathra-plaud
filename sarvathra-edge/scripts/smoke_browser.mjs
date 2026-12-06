/** Real Chromium WebRTC smoke; synthetic speech only, no microphone permission. */
import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";

const origin = process.argv[2];
if (!/^https:\/\/[a-z0-9.-]+\.workers\.dev$/.test(origin ?? "")) {
  throw new Error("Pass the deployed Worker HTTPS origin");
}
const auth = JSON.parse(await readFile(join(homedir(), "Library/Application Support/Sarvathra/backend/edge-auth.json"), "utf8"));
const temporary = await mkdtemp(join(tmpdir(), "sarvathra-browser-smoke-"));
const id = randomUUID();
const resource = `/v1/live/sessions/${id}`;
const fixtureKey = randomUUID();
let browser, server, prepared = false;

async function edge(path, method = "GET", body) {
  const response = await fetch(origin + path, {
    method, headers: { Authorization: `Bearer ${auth.CLIENT_TOKEN}`, "Content-Type": "application/json" },
    body, signal: AbortSignal.timeout(180000), redirect: "error",
  });
  return { status: response.status, body: await response.text() };
}

try {
  execFileSync("say", ["-r", "150", "-o", join(temporary, "speech.aiff"),
    "This is a synthetic test of live transcription. Please save a note about the design meeting."]);
  execFileSync("ffmpeg", ["-v", "error", "-i", join(temporary, "speech.aiff"), "-ar", "48000", "-ac", "2", "-c:a", "pcm_s16le", join(temporary, "speech.wav")]);
  const speech = await readFile(join(temporary, "speech.wav"));
  const started = performance.now();
  const sessionResponse = await edge("/v1/live/sessions", "POST", JSON.stringify({ session_id: id }));
  if (sessionResponse.status !== 201) throw new Error(`Preparation HTTP ${sessionResponse.status}`);
  prepared = true;
  const session = JSON.parse(sessionResponse.body);
  console.log(JSON.stringify({ stage: "prepared", seconds: +((performance.now() - started) / 1000).toFixed(2) }));

  // The local fixture proxy injects the private client token in Node. Neither
  // browser JS nor its URL contains a service/client credential.
  server = createServer(async (request, response) => {
    const path = request.url ?? "";
    try {
      if (path === `/${fixtureKey}`) {
        response.writeHead(200, { "Content-Type": "text/html" });
        response.end("<!doctype html><title>Synthetic WebRTC test</title>");
      } else if (path === `/${fixtureKey}/speech.wav`) {
        response.writeHead(200, { "Content-Type": "audio/wav" }); response.end(speech);
      } else if (path.startsWith(`/${fixtureKey}/api/`)) {
        const suffix = path.slice(`/${fixtureKey}/api`.length);
        if (!/^\/(offer|start|events(?:\?after=\d+)?)$/.test(suffix)) { response.writeHead(404); response.end(); return; }
        const chunks = [];
        let size = 0;
        for await (const chunk of request) {
          size += chunk.length;
          if (size > 65536) throw new Error("Fixture request too large");
          chunks.push(chunk);
        }
        const data = Buffer.concat(chunks).toString();
        const upstream = await edge(resource + suffix, request.method, data || undefined);
        response.writeHead(upstream.status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
        response.end(upstream.body);
      } else { response.writeHead(404); response.end(); }
    } catch { response.writeHead(502); response.end('{"error":"Fixture upstream failure"}'); }
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  browser = await chromium.launch({
    executablePath: "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    headless: true, args: ["--autoplay-policy=no-user-gesture-required"],
  });
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.address().port}/${fixtureKey}`);
  await page.exposeFunction("report", value => console.log(JSON.stringify(value)));
  const result = await page.evaluate(async ({ key, session }) => {
    const base = `/${key}`;
    const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
    const call = async (path, method = "GET", body) => {
      const response = await fetch(base + "/api" + path, {
        method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined,
      });
      if (!response.ok) throw new Error(`${path.split("?")[0]} HTTP ${response.status}`);
      return response.json();
    };
    const context = new AudioContext({ sampleRate: 48000 });
    await context.resume();
    const destination = context.createMediaStreamDestination();
    const silence = context.createConstantSource();
    silence.offset.value = 0; silence.connect(destination); silence.start();
    const speech = await context.decodeAudioData(await (await fetch(base + "/speech.wav")).arrayBuffer());
    const pc = new RTCPeerConnection({ iceServers: session.ice_servers });
    pc.onconnectionstatechange = () => window.report({ stage: "connection", state: pc.connectionState, ice: pc.iceConnectionState });
    try {
      const transceiver = pc.addTransceiver(destination.stream.getAudioTracks()[0], { direction: "sendonly" });
      transceiver.setCodecPreferences(RTCRtpSender.getCapabilities("audio").codecs.filter(codec => codec.mimeType.toLowerCase() === "audio/opus"));
      await pc.setLocalDescription(await pc.createOffer());
      let deadline = performance.now() + 15000;
      while (pc.iceGatheringState !== "complete") {
        if (performance.now() > deadline) throw new Error("ICE gathering timed out");
        await delay(100);
      }
      const answer = await call("/offer", "POST", { mid: transceiver.mid, sessionDescription: pc.localDescription.toJSON() });
      await pc.setRemoteDescription(answer.sessionDescription);
      deadline = performance.now() + 25000;
      while (pc.connectionState !== "connected") {
        if (pc.connectionState === "failed" || performance.now() > deadline) throw new Error("WebRTC connection failed");
        await delay(100);
      }
      await call("/start", "POST");
      await window.report({ stage: "streaming", transport: pc.connectionState });
      const source = context.createBufferSource(); source.buffer = speech; source.connect(destination);
      const started = performance.now(); source.start();
      deadline = started + 50000;
      let cursor = 0, first = null;
      const partials = [];
      while (performance.now() < deadline) {
        const data = await call(`/events?after=${cursor}`);
        cursor = data.cursor;
        for (const event of data.events) {
          if (event.type === "transcript.partial") {
            if (event.agent_eligible !== false) throw new Error("Provisional text authorized an agent");
            partials.push(event);
            first ??= (performance.now() - started) / 1000;
          } else if (["audio.gap", "inference.lag", "inference.error"].includes(event.type)) {
            await window.report({ stage: "event", type: event.type });
          }
        }
        if (partials.some(event => event.text.toLowerCase().includes("design meeting"))) break;
        await delay(750);
      }
      if (!partials.some(event => event.text.toLowerCase().includes("synthetic")) ||
          !partials.some(event => event.text.toLowerCase().includes("design meeting"))) throw new Error("Synthetic phrase not transcribed");
      const stats = await pc.getStats();
      let packets = 0;
      stats.forEach(stat => { if (stat.type === "outbound-rtp") packets += stat.packetsSent; });
      return { stage: "verified", path: "Chromium WebRTC → Cloudflare SFU → Modal → Worker", rtp_packets_sent: packets,
        partial_count: partials.length, first_caption_seconds: +first.toFixed(2), elapsed_seconds: +((performance.now() - started) / 1000).toFixed(2),
        text: partials.at(-1).text, agent_eligible: false };
    } finally { pc.close(); await context.close(); }
  }, { key: fixtureKey, session });
  console.log(JSON.stringify(result));
} catch (error) {
  // Only our stage/status messages; do not print Playwright/network stack traces.
  console.error(String(error.message).split("\n")[0]);
  process.exitCode = 1;
} finally {
  await browser?.close();
  if (server) await new Promise(resolve => server.close(resolve));
  if (prepared) {
    const closed = await edge(resource, "DELETE");
    const complete = closed.status === 200 && JSON.parse(closed.body).closed;
    console.log(JSON.stringify({ stage: "cleanup", closed: complete }));
    if (!complete) process.exitCode = 1;
  }
  await rm(temporary, { recursive: true, force: true });
}
