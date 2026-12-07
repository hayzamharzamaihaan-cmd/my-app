import { sql } from 'drizzle-orm';
import { check, index, integer, jsonb, pgTable, primaryKey, serial, text, timestamp, boolean, uniqueIndex } from 'drizzle-orm/pg-core';

const date = (name: string) => timestamp(name, { withTimezone: true, mode: 'string' }).defaultNow().notNull();
const object = (name: string) => jsonb(name).default({}).notNull();

export const players = pgTable('lootlet_players', {
  id: text().primaryKey(), name: text().notNull(), coins: integer().default(250).notNull(), gems: integer().default(15).notNull(),
  xp: integer().default(0).notNull(), stats: object('stats'), settings: object('settings'), equipped: jsonb().default([]).notNull(),
  suspended: boolean().default(false).notNull(), created: date('created'), seen: date('seen'),
}, table => [check('lootlet_players_balances_valid', sql`${table.coins} >= 0 and ${table.gems} >= 0 and ${table.xp} >= 0`)]);

export const packs = pgTable('lootlet_packs', {
  id: text().primaryKey(), owner: text().notNull().references(() => players.id), name: text().notNull(), description: text().notNull(),
  icon: text().notNull(), background: text().notNull(), price: integer().notNull(), status: text().notNull(),
  eligible: boolean().default(false).notNull(), revision: integer().default(1).notNull(), drops: jsonb().default([]).notNull(), created: date('created'),
}, table => [index('lootlet_packs_owner_idx').on(table.owner), check('lootlet_packs_price_valid', sql`${table.price} >= 1`)]);

export const blooks = pgTable('lootlet_blooks', {
  id: text().primaryKey(), pack: text().notNull().references(() => packs.id), name: text().notNull(), description: text().notNull(),
  art: text().notNull(), rarity: text().notNull(), rate: integer().notNull(), price: integer().notNull(),
}, table => [index('lootlet_blooks_pack_idx').on(table.pack), check('lootlet_blooks_rate_and_price_valid', sql`${table.rate} between 0 and 10000 and ${table.price} >= 0`)]);

export const stock = pgTable('lootlet_stock', {
  owner: text().notNull().references(() => players.id), kind: text().notNull(), item: text().notNull(),
  quantity: integer().default(0).notNull(), meta: object('meta'), discovered: date('discovered'),
}, table => [primaryKey({ columns: [table.owner, table.kind, table.item] }), index('lootlet_stock_item_idx').on(table.kind, table.item), check('lootlet_stock_quantity_valid', sql`${table.quantity} >= 0`)]);

export const records = pgTable('lootlet_records', {
  id: text().primaryKey(), kind: text().notNull(), owner: text().notNull(), related: text().default('').notNull(),
  status: text().default('').notNull(), data: object('data'), created: date('created'), updated: date('updated'),
}, table => [index('lootlet_records_kind_owner_idx').on(table.kind, table.owner), index('lootlet_records_kind_related_idx').on(table.kind, table.related), index('lootlet_records_kind_status_idx').on(table.kind, table.status)]);

export const messages = pgTable('lootlet_messages', {
  id: serial().primaryKey(), room: text().notNull(), owner: text().notNull().references(() => players.id),
  body: text().notNull(), role: text().default('player').notNull(), replyTo: integer('reply_to'), created: date('created'),
}, table => [index('lootlet_messages_room_idx').on(table.room, table.id), index('lootlet_messages_owner_idx').on(table.owner, table.id)]);

export const ledger = pgTable('lootlet_ledger', {
  id: serial().primaryKey(), owner: text().notNull().references(() => players.id), reason: text().notNull(),
  coins: integer().default(0).notNull(), gems: integer().default(0).notNull(), xp: integer().default(0).notNull(),
  data: object('data'), created: date('created'),
}, table => [index('lootlet_ledger_owner_idx').on(table.owner, table.id)]);

export const accounts = pgTable('lootlet_accounts', {
  id: text().primaryKey(), email: text().notNull(), passwordHash: text('password_hash').notNull(),
  playerId: text('player_id').notNull().references(() => players.id), created: date('created'),
}, table => [uniqueIndex('lootlet_accounts_email_idx').on(table.email)]);
