import { index, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

export const pageViews = pgTable(
  "page_views",
  {
    id: serial().primaryKey(),
    page: text().notNull(),
    countryCode: text("country_code").notNull().default(""),
    region: text().notNull().default(""),
    city: text().notNull().default(""),
    // Keyed hash of day + IP + browser. The IP address itself is never stored.
    visitKey: text("visit_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("page_views_created_at_idx").on(table.createdAt)],
);
