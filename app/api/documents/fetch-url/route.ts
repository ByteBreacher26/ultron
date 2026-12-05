import { lookup } from "node:dns/promises";
import net from "node:net";
import { Readability } from "@mozilla/readability";
import { JSDOM } from "jsdom";
import { NextRequest, NextResponse } from "next/server";
import { requireSessionOrDemo } from "@/lib/auth-guard";
import { getDocumentsAdapter } from "@/lib/integrations/documents";

const FETCH_TIMEOUT_MS = 10_000;
const MAX_HTML_BYTES = 2 * 1024 * 1024; // 2 MB

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split(".").map(Number);
    const [a, b] = parts;
    if (a === 10) return true;
    if (a === 127) return true;
    if (a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === "::1" || lower === "::") return true;
    if (lower.startsWith("fc") || lower.startsWith("fd")) return true; // ULA
    if (lower.startsWith("fe80:")) return true; // link-local
    if (lower.startsWith("::ffff:")) {
      return isPrivateIp(lower.slice(7));
    }
    return false;
  }
  return true;
}

async function assertSafeUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error("Invalid URL");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only http and https URLs are allowed");
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  ) {
    throw new Error("Localhost and internal hostnames are blocked");
  }

  if (net.isIP(host)) {
    if (isPrivateIp(host)) {
      throw new Error("Private IP addresses are blocked");
    }
    return parsed;
  }

  const records = await lookup(host, { all: true });
  if (records.length === 0) {
    throw new Error("Could not resolve hostname");
  }
  for (const rec of records) {
    if (isPrivateIp(rec.address)) {
      throw new Error("Resolved to a blocked private IP address");
    }
  }
  return parsed;
}

export async function POST(req: NextRequest) {
  const gate = await requireSessionOrDemo();
  if (!gate.ok) return gate.response;

  const body = (await req.json().catch(() => ({}))) as { url?: string };
  const rawUrl = body.url?.trim();
  if (!rawUrl) {
    return NextResponse.json({ error: "Missing url" }, { status: 400 });
  }

  let safeUrl: URL;
  try {
    safeUrl = await assertSafeUrl(rawUrl);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Blocked URL" },
      { status: 400 },
    );
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  let html: string;
  try {
    const res = await fetch(safeUrl.toString(), {
      signal: controller.signal,
      headers: { "User-Agent": "ULTRON-Document-Fetcher/1.0" },
      redirect: "follow",
    });
    if (!res.ok) {
      return NextResponse.json(
        { error: `Failed to fetch URL (HTTP ${res.status})` },
        { status: 502 },
      );
    }

    const contentLength = Number(res.headers.get("content-length") || "0");
    if (contentLength > MAX_HTML_BYTES) {
      return NextResponse.json(
        { error: "Page exceeds 2 MB limit" },
        { status: 413 },
      );
    }

    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.byteLength > MAX_HTML_BYTES) {
      return NextResponse.json(
        { error: "Page exceeds 2 MB limit" },
        { status: 413 },
      );
    }
    html = buf.toString("utf8");
  } catch (err) {
    const msg = err instanceof Error && err.name === "AbortError"
      ? "URL fetch timed out (10s limit)"
      : "Failed to fetch URL";
    return NextResponse.json({ error: msg }, { status: 502 });
  } finally {
    clearTimeout(timer);
  }

  const dom = new JSDOM(html, { url: safeUrl.toString() });
  const article = new Readability(dom.window.document).parse();
  const title = (article?.title || safeUrl.hostname).trim();
  const extractedText = (article?.textContent || dom.window.document.body?.textContent || "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (!extractedText) {
    return NextResponse.json(
      { error: "Could not extract readable text from this URL" },
      { status: 422 },
    );
  }

  const docContent = `Source URL: ${safeUrl.toString()}\nTitle: ${title}\n\n${extractedText}`;
  const bytes = Buffer.from(docContent, "utf8");
  const filename = `${title.slice(0, 60).replace(/[^a-zA-Z0-9._-]+/g, "-") || "webpage"}.txt`;

  const adapter = getDocumentsAdapter();
  const doc = await adapter.uploadDocument({
    name: filename,
    mime: "text/plain",
    bytes,
  });

  await adapter.logAction("fetch_url_document", { url: safeUrl.toString(), name: doc.name }, { id: doc.id });

  return NextResponse.json({ mode: adapter.mode, document: doc }, { status: 201 });
}
