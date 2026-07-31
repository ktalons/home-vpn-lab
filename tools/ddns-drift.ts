#!/usr/bin/env bun
/**
 * ddns-drift: watches a DDNS hostname for silent staleness.
 *
 * Behind double NAT the inner router never sees the public IP change, so its
 * DDNS client may never learn it needs to re-register. If that happens the
 * hostname quietly points at a dead address and every WireGuard peer fails at
 * once, with nothing on the router to say why.
 *
 * This compares what the internet resolves the hostname to against the actual
 * public egress IP, and shouts if they diverge.
 *
 * Usage:
 *   DDNS_HOST=yourname.tplinkdns.com bun tools/ddns-drift.ts           # check once
 *   DDNS_HOST=yourname.tplinkdns.com bun tools/ddns-drift.ts --quiet   # output only on drift
 *
 * Log: ~/.local/state/ddns-drift/ddns-drift.log, override with DDNS_LOG.
 * Exit codes: 0 = in sync, 1 = drift detected, 2 = check failed
 */

import { appendFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

const HOST = process.env.DDNS_HOST;
if (!HOST) {
  console.error("DDNS_HOST is not set. Point it at the hostname to watch:");
  console.error("  DDNS_HOST=yourname.tplinkdns.com bun tools/ddns-drift.ts");
  process.exit(2);
}

const QUIET = process.argv.includes("--quiet");
const LOG =
  process.env.DDNS_LOG ?? `${process.env.HOME}/.local/state/ddns-drift/ddns-drift.log`;

/** Resolve an A record via Cloudflare DoH. Deliberately not the local resolver,
 *  so the answer is what the rest of the internet sees rather than a cached one. */
async function resolveViaCloudflare(host: string): Promise<string | null> {
  const res = await fetch(
    `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(host)}&type=A`,
    { headers: { accept: "application/dns-json" }, signal: AbortSignal.timeout(10_000) },
  );
  if (!res.ok) throw new Error(`DoH HTTP ${res.status}`);
  const json = (await res.json()) as { Answer?: Array<{ type: number; data: string }> };
  return json.Answer?.find((a) => a.type === 1)?.data ?? null;
}

async function publicIp(): Promise<string> {
  const res = await fetch("https://api.ipify.org?format=json", {
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`ipify HTTP ${res.status}`);
  return ((await res.json()) as { ip: string }).ip;
}

async function notify(title: string, message: string): Promise<void> {
  if (process.platform !== "darwin") return;
  const esc = (s: string) => s.replace(/["\\]/g, "\\$&");
  await Bun.spawn([
    "osascript",
    "-e",
    `display notification "${esc(message)}" with title "${esc(title)}" sound name "Basso"`,
  ]).exited;
}

function log(line: string): void {
  mkdirSync(dirname(LOG), { recursive: true });
  appendFileSync(LOG, `${line}\n`);
}

const stamp = new Date().toISOString();

try {
  const [resolved, actual] = await Promise.all([resolveViaCloudflare(HOST), publicIp()]);

  if (resolved === null) {
    const line = `${stamp}  FAIL   ${HOST} has no A record`;
    log(line);
    await notify("DDNS check failed", `${HOST} has no A record. Peers cannot connect.`);
    if (!QUIET) console.error(line);
    process.exit(2);
  }

  const drift = resolved !== actual;
  const line = `${stamp}  ${drift ? "DRIFT " : "OK    "} dns=${resolved} actual=${actual}`;
  log(line);

  if (drift) {
    await notify(
      "DDNS drift",
      `${HOST} points at ${resolved} but the public IP is ${actual}. Peers will fail.`,
    );
    console.error(line);
    console.error(`\nFix: re-save DDNS on the router (Advanced > Network > Dynamic DNS),`);
    console.error(`then re-check. Peer configs need no change, they use the hostname.`);
    process.exit(1);
  }

  if (!QUIET) console.log(line);
  process.exit(0);
} catch (err) {
  const line = `${stamp}  ERROR  ${err instanceof Error ? err.message : String(err)}`;
  log(line);
  if (!QUIET) console.error(line);
  process.exit(2);
}
