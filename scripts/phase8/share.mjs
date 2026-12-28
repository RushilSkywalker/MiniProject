// Start a time-limited classroom preview of the protected app only.
// The database and the normal localhost development port stay private.
import { spawn } from "node:child_process";
import { once } from "node:events";
import {
  chmodSync,
  mkdirSync,
  readFileSync,
  unlinkSync,
  writeFileSync,
  existsSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { createInterface } from "node:readline";

const state = resolve(".local-graphquery");
const secret = join(state, "access-code.txt");
const current = join(state, "presentation.json");
const home = join(state, "home");

async function ready(url, signal, ssh) {
  const probe = async (path, init = {}) =>
    fetch(url + path, {
      ...init,
      redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(18000)]),
    });
  // Quick Tunnel DNS can take over a minute to propagate.
  // Avoid immediately caching a negative DNS result for a new address.
  await delay(ssh ? 500 : 30000, undefined, { signal });
  for (let i = 0; i < (ssh ? 4 : 19); i++) {
    await delay(ssh ? 1500 : 5000, undefined, { signal });
    let res;
    try {
      res = await probe("/api/health");
    } catch (error) {
      if (i % 5 === 0)
        console.log("Waiting for HTTPS", error.cause?.code || error.name);
      continue;
    }
    if (!res.ok) {
      if (i % 5 === 0)
        console.log("Waiting for the search page. HTTP", res.status);
      await res.body?.cancel();
      continue;
    }
    const health = await res.json();
    if (
      !health.configured ||
      !health.requiresAccessCode ||
      health.mode !== "live" ||
      !health.examples?.length
    )
      throw Error("Protected live mode required");
    const denial = await probe("/api/query", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: url },
      body: "{}",
    });
    if (
      denial.status !== 401 ||
      (await denial.json()).error?.code !== "ACCESS_CODE"
    )
      throw Error("Access check failed");
    return;
  }
  throw Error("URL unavailable");
}

async function attempt(port, code, shutdown, ssh) {
  const { signal } = shutdown;
  if (signal.aborted) return;
  if (!Number.isInteger(port) || !code || code.length < 24)
    throw Error("Missing presentation settings");
  mkdirSync(home, { recursive: true, mode: 0o700 });
  chmodSync(state, 0o700);
  if (existsSync(current)) {
    const old = JSON.parse(readFileSync(current, "utf8"));
    if (Number.isInteger(old.pid) && old.pid > 0) {
      try {
        process.kill(old.pid, 0);
        throw Error("Presentation already active");
      } catch (e) {
        if (e.code !== "ESRCH") throw e;
      }
    }
    unlinkSync(current);
    if (existsSync(secret)) unlinkSync(secret);
  }
  const localBinary = join(state, "cloudflared");
  const bin = existsSync(localBinary) ? localBinary : "cloudflared";
  const env = { HOME: home, PATH: process.env.PATH };
  // Pinned to the provider's published host key. Use an anonymous connection
  // without credentials, personal SSH settings, agent forwarding or shell access.
  const tunnel = ssh
    ? spawn(
        "ssh",
        [
          "-F",
          "/dev/null",
          "-T",
          "-o",
          "StrictHostKeyChecking=yes",
          "-o",
          "GlobalKnownHostsFile=/dev/null",
          "-o",
          "UserKnownHostsFile=" +
            resolve("scripts/phase8/localhost.run.known_hosts"),
          "-o",
          "BatchMode=yes",
          "-o",
          "PreferredAuthentications=none",
          "-o",
          "IdentityAgent=none",
          "-o",
          "ExitOnForwardFailure=yes",
          "-o",
          "ConnectTimeout=12",
          "-o",
          "ServerAliveInterval=25",
          "-o",
          "ServerAliveCountMax=3",
          "-R",
          "80:127.0.0.1:" + port,
          "nokey@localhost.run",
        ],
        { env, cwd: home, stdio: ["ignore", "pipe", "pipe"] },
      )
    : spawn(
        bin,
        [
          "tunnel",
          "--no-autoupdate",
          "--metrics",
          "127.0.0.1:0",
          "--url",
          "http://127.0.0.1:" + port,
        ],
        { env, cwd: home, stdio: ["ignore", "ignore", "pipe"] },
      );
  if (ssh) tunnel.stderr.resume();
  const log = ssh ? tunnel.stdout : tunnel.stderr;
  const stop = () => {
    if (tunnel.exitCode === null && tunnel.signalCode === null)
      tunnel.kill("SIGTERM");
  };
  signal.addEventListener("abort", stop, { once: true });
  const ended = once(tunnel, "close").catch(() => undefined);
  const lines = createInterface({ input: log });
  const startup = setTimeout(stop, 190000);
  let created = false,
    expiry;
  try {
    console.log(
      "Waiting for a temporary HTTPS address and checking search protection…",
    );
    let url;
    for await (const line of lines) {
      if (!url)
        url = line.match(
          ssh
            ? /https:\/\/[a-z0-9-]+(?:\.app)?\.lhr\.life\b/i
            : /https:\/\/[a-z0-9-]+\.trycloudflare\.com\b/i,
        )?.[0];
      if (url) break;
    }
    if (!url || signal.aborted) throw Error("Tunnel unavailable");
    console.log("Checking the public address. Keep this terminal open.");
    log.resume();
    await ready(url, signal, ssh);
    if (
      signal.aborted ||
      tunnel.exitCode !== null ||
      tunnel.signalCode !== null
    )
      throw Error("Tunnel unavailable");
    clearTimeout(startup);
    const duration = 2 * 60 * 60 * 1000;
    const ends = new Date(Date.now() + duration);
    writeFileSync(
      current,
      JSON.stringify({ pid: process.pid, url, expires: ends.toISOString() }) +
        "\n",
      { mode: 0o600, flag: "wx" },
    );
    created = true;
    writeFileSync(secret, code + "\n", { mode: 0o600, flag: "wx" });
    console.log("Live presentation ready at " + url);
    console.log("Private access code saved in " + secret);
    console.log(
      "40 searches maximum. Ends by " +
        ends.toLocaleString() +
        " or when you press Control+C.",
    );
    expiry = setTimeout(() => shutdown.abort(), duration);
    await ended;
    if (!signal.aborted) throw Error("Tunnel stopped");
  } finally {
    clearTimeout(startup);
    clearTimeout(expiry);
    signal.removeEventListener("abort", stop);
    stop();
    await ended;
    if (created) {
      if (existsSync(secret)) unlinkSync(secret);
      if (existsSync(current)) unlinkSync(current);
    }
  }
}

export async function share(port, code, shutdown) {
  // Mac users already have the SSH client. Allow an explicit Quick Tunnel
  // when the network blocks SSH or the classroom needs another address.
  const useSSH = !process.argv.includes("--cloudflare");
  for (let n = 0; n < 2; n++) {
    try {
      return await attempt(port, code, shutdown, useSSH);
    } catch (error) {
      if (shutdown.signal.aborted) return;
      if (n || error.message !== "URL unavailable") throw error;
      console.log("Temporary address unavailable. Requesting a fresh address…");
    }
  }
}
