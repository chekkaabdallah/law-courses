import { createHmac } from "node:crypto";
import type { Config, Context } from "@netlify/functions";
import { db } from "../../db/index.js";
import { pageViews } from "../../db/schema.js";

const PAGE = /^(home|cour[a-z0-9_]{1,80})$/;
const BOT = /bot|crawl|spider|slurp|headless|lighthouse|preview/i;

export default async (req: Request, context: Context) => {
  const secret = process.env.STATS_PASSWORD;
  if (!secret) return new Response("Not configured", { status: 503 });

  const agent = req.headers.get("user-agent") ?? "";
  const done = new Response(null, { status: 204 });
  if (!agent || BOT.test(agent)) return done;

  const page = (await req.text()).slice(0, 100);
  if (!PAGE.test(page)) return new Response("Bad request", { status: 400 });

  const day = new Date().toISOString().slice(0, 10);
  const visitKey = createHmac("sha256", secret)
    .update(`visit|${day}|${context.ip}|${agent}`)
    .digest("hex");

  await db.insert(pageViews).values({
    page,
    countryCode: context.geo?.country?.code ?? "",
    region: context.geo?.subdivision?.name ?? "",
    city: context.geo?.city ?? "",
    visitKey,
  });
  return done;
};

export const config: Config = {
  path: "/api/track",
  method: "POST",
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ["ip", "domain"] },
};
