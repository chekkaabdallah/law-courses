import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { Config } from "@netlify/functions";
import { countDistinct, count, desc, gte, sql } from "drizzle-orm";
import { db } from "../../db/index.js";
import { pageViews } from "../../db/schema.js";

const SESSION_SECONDS = 7 * 24 * 60 * 60;

// Ignore differences the owner cannot see: stray spaces, invisible direction
// marks, and Arabic versus Latin digits from the keyboard layout.
const normalize = (value: string) =>
  value
    .normalize("NFKC")
    .replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, "")
    .replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (digit) => String(digit.charCodeAt(0) & 15))
    .trim();

const digest = (value: string) => createHash("sha256").update(value).digest();
const same = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));
const sign = (expires: string, secret: string) =>
  createHmac("sha256", secret).update(`session|${expires}`).digest("hex");

function hasSession(header: string | null, secret: string) {
  const [expires, signature] = (header ?? "").replace(/^Bearer /, "").split(".");
  return Boolean(signature) && Number(expires) > Date.now() && same(signature, sign(expires, secret));
}

const json = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

export default async (req: Request) => {
  const secret = process.env.STATS_PASSWORD;
  if (!secret || !normalize(secret)) return json({ error: "not_configured" }, 503);

  if (req.method === "POST") {
    const body = await req.json().catch(() => null);
    if (typeof body?.password !== "string" || !same(normalize(body.password), normalize(secret))) {
      return json({ error: "wrong_password" }, 401);
    }
    const expires = String(Date.now() + SESSION_SECONDS * 1000);
    // A token rather than a cookie: browsers block cookies when the page is
    // shown inside another site's frame, such as the Netlify preview.
    return json({ token: `${expires}.${sign(expires, secret)}` });
  }

  if (!hasSession(req.headers.get("authorization"), secret)) return json({ error: "unauthorized" }, 401);

  const days = Number(new URL(req.url).searchParams.get("days"));
  const since = [7, 30].includes(days) ? new Date(Date.now() - days * 86_400_000) : new Date(0);
  const inRange = gte(pageViews.createdAt, since);
  const visits = countDistinct(pageViews.visitKey);

  const [[totals], countries, cities, recent] = await Promise.all([
    db
      .select({
        visits,
        views: count(),
        countries: sql<number>`count(distinct nullif(${pageViews.countryCode}, ''))`.mapWith(Number),
      })
      .from(pageViews)
      .where(inRange),
    db
      .select({ country: pageViews.countryCode, visits })
      .from(pageViews)
      .where(inRange)
      .groupBy(pageViews.countryCode)
      .orderBy(desc(visits)),
    db
      .select({ country: pageViews.countryCode, region: pageViews.region, city: pageViews.city, visits })
      .from(pageViews)
      .where(inRange)
      .groupBy(pageViews.countryCode, pageViews.region, pageViews.city)
      .orderBy(desc(visits))
      .limit(50),
    db
      .select({
        at: pageViews.createdAt,
        page: pageViews.page,
        country: pageViews.countryCode,
        city: pageViews.city,
      })
      .from(pageViews)
      .where(inRange)
      .orderBy(desc(pageViews.createdAt))
      .limit(30),
  ]);

  return json({ totals, countries, cities, recent });
};

export const config: Config = {
  path: "/api/stats",
  method: ["GET", "POST"],
  rateLimit: { windowLimit: 20, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
