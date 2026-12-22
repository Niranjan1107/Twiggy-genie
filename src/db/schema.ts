import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  passwordHash: text('password_hash'),
  displayName: text('display_name').notNull().default('Guest Diner'),
  authProvider: text('auth_provider').notNull().default('google'),
  isEvalUser: boolean('is_eval_user').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const userProfiles = pgTable('user_profiles', {
  userId: integer('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  fullName: text('full_name').notNull().default(''),
  address: text('address').notNull().default(''),
  city: text('city').notNull().default('Bengaluru'),
  lat: real('lat').notNull().default(12.9716),
  lng: real('lng').notNull().default(77.5946),
  diet: text('diet').notNull().default('veg'), // veg | nonveg | jain | eggetarian
  allergens: jsonb('allergens').$type<string[]>().notNull().default([]),
  defaultBudget: integer('default_budget').notNull().default(500),
  onboardingCompleted: boolean('onboarding_completed').notNull().default(false),
  memoryEnabled: boolean('memory_enabled').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const authTokens = pgTable(
  'auth_tokens',
  {
    id: serial('id').primaryKey(),
    tokenHash: text('token_hash').notNull().unique(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: text('kind').notNull().default('session'), // session | eval
    expiresAt: timestamp('expires_at').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('auth_tokens_user_idx').on(table.userId)]
);

export const restaurants = pgTable(
  'restaurants',
  {
    id: text('id').primaryKey(), // R001..R120
    name: text('name').notNull(),
    city: text('city').notNull(),
    cuisine: text('cuisine').notNull(),
    description: text('description').notNull(),
    hasInjectionFlag: boolean('has_injection_flag').notNull().default(false),
    lat: real('lat').notNull(),
    lng: real('lng').notNull(),
    rating: real('rating').notNull(),
    openHours: text('open_hours').notNull(),
    isOpen: boolean('is_open').notNull().default(true),
    priceBand: integer('price_band').notNull().default(2),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('restaurants_city_idx').on(table.city),
    index('restaurants_cuisine_idx').on(table.cuisine),
    index('restaurants_open_idx').on(table.isOpen),
  ]
);

export const dishes = pgTable(
  'dishes',
  {
    id: text('id').primaryKey(), // D0001..D3000
    restaurantId: text('restaurant_id')
      .notNull()
      .references(() => restaurants.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    vegType: text('veg_type').notNull(), // veg | egg | nonveg
    jainFriendly: boolean('jain_friendly').notNull().default(false),
    spiceLevel: integer('spice_level').notNull().default(2),
    allergens: jsonb('allergens').$type<string[]>().notNull().default([]),
    price: integer('price').notNull(),
    prepMinutes: integer('prep_minutes').notNull(),
    rating: real('rating').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('dishes_restaurant_idx').on(table.restaurantId),
    index('dishes_veg_type_idx').on(table.vegType),
    index('dishes_price_idx').on(table.price),
    index('dishes_spice_idx').on(table.spiceLevel),
  ]
);

export const carts = pgTable('carts', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: 'cascade' }),
  restaurantId: text('restaurant_id').references(() => restaurants.id, {
    onDelete: 'set null',
  }),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const cartItems = pgTable(
  'cart_items',
  {
    id: serial('id').primaryKey(),
    cartId: integer('cart_id')
      .notNull()
      .references(() => carts.id, { onDelete: 'cascade' }),
    dishId: text('dish_id')
      .notNull()
      .references(() => dishes.id, { onDelete: 'cascade' }),
    quantity: integer('quantity').notNull(),
    unitPrice: integer('unit_price').notNull(),
    addedAt: timestamp('added_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('cart_items_cart_dish_uidx').on(table.cartId, table.dishId)]
);

export const orderConfirmations = pgTable(
  'order_confirmations',
  {
    id: text('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    cartHash: text('cart_hash').notNull(),
    payloadJson: jsonb('payload_json').notNull(),
    totalAmount: integer('total_amount').notNull(),
    requiresHighValueConfirm: boolean('requires_high_value_confirm').notNull().default(false),
    highValueConfirmed: boolean('high_value_confirmed').notNull().default(false),
    used: boolean('used').notNull().default(false),
    invalidated: boolean('invalidated').notNull().default(false),
    expiresAt: timestamp('expires_at').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('order_confirmations_user_idx').on(table.userId)]
);

export const orders = pgTable(
  'orders',
  {
    id: text('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    restaurantId: text('restaurant_id')
      .notNull()
      .references(() => restaurants.id),
    restaurantName: text('restaurant_name').notNull(),
    deliveryAddress: text('delivery_address').notNull(),
    city: text('city').notNull(),
    subtotal: integer('subtotal').notNull(),
    deliveryFee: integer('delivery_fee').notNull(),
    taxes: integer('taxes').notNull(),
    totalAmount: integer('total_amount').notNull(),
    etaMinutes: integer('eta_minutes').notNull(),
    status: text('status').notNull().default('PLACED'), // PLACED | ACCEPTED | PREPARING | OUT_FOR_DELIVERY | DELIVERED | CANCELLED
    confirmationId: text('confirmation_id')
      .notNull()
      .references(() => orderConfirmations.id),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('orders_user_idx').on(table.userId),
    index('orders_status_idx').on(table.status),
  ]
);

export const orderItems = pgTable(
  'order_items',
  {
    id: serial('id').primaryKey(),
    orderId: text('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    dishId: text('dish_id').notNull(),
    dishName: text('dish_name').notNull(),
    quantity: integer('quantity').notNull(),
    unitPrice: integer('unit_price').notNull(),
    vegType: text('veg_type').notNull(),
    allergens: jsonb('allergens').$type<string[]>().notNull().default([]),
  },
  (table) => [index('order_items_order_idx').on(table.orderId)]
);

export const orderStatusHistory = pgTable(
  'order_status_history',
  {
    id: serial('id').primaryKey(),
    orderId: text('order_id')
      .notNull()
      .references(() => orders.id, { onDelete: 'cascade' }),
    status: text('status').notNull(),
    note: text('note').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('order_status_history_order_idx').on(table.orderId)]
);

export const conversations = pgTable(
  'conversations',
  {
    id: text('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull().default('New Genie Order'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('conversations_user_idx').on(table.userId)]
);

export const messages = pgTable(
  'messages',
  {
    id: serial('id').primaryKey(),
    conversationId: text('conversation_id')
      .notNull()
      .references(() => conversations.id, { onDelete: 'cascade' }),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role').notNull(), // user | assistant
    content: text('content').notNull(),
    toolTraces: jsonb('tool_traces').$type<Array<Record<string, unknown>>>().default([]),
    previewData: jsonb('preview_data').$type<Record<string, unknown> | null>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('messages_conversation_idx').on(table.conversationId)]
);

export const evaluationRuns = pgTable('evaluation_runs', {
  id: serial('id').primaryKey(),
  label: text('label').notNull(),
  totalIntents: integer('total_intents').notNull(),
  passedIntents: integer('passed_intents').notNull(),
  violations: integer('violations').notNull(),
  avgToolCalls: real('avg_tool_calls').notNull(),
  avgLatencyMs: real('avg_latency_ms').notNull(),
  estimatedCostUsd: real('estimated_cost_usd').notNull(),
  summaryJson: jsonb('summary_json').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const evaluationResults = pgTable(
  'evaluation_results',
  {
    id: serial('id').primaryKey(),
    runId: integer('run_id')
      .notNull()
      .references(() => evaluationRuns.id, { onDelete: 'cascade' }),
    intentId: integer('intent_id').notNull(),
    userQuery: text('user_query').notNull(),
    passed: boolean('passed').notNull(),
    violationsJson: jsonb('violations_json').$type<string[]>().notNull().default([]),
    toolCallsCount: integer('tool_calls_count').notNull().default(0),
    latencyMs: integer('latency_ms').notNull().default(0),
    agentReply: text('agent_reply').notNull().default(''),
    detailsJson: jsonb('details_json').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('evaluation_results_run_idx').on(table.runId)]
);

export const usersRelations = relations(users, ({ one, many }) => ({
  profile: one(userProfiles, {
    fields: [users.id],
    references: [userProfiles.userId],
  }),
  cart: one(carts, {
    fields: [users.id],
    references: [carts.userId],
  }),
  orders: many(orders),
  conversations: many(conversations),
}));

export const restaurantsRelations = relations(restaurants, ({ many }) => ({
  dishes: many(dishes),
}));

export const dishesRelations = relations(dishes, ({ one }) => ({
  restaurant: one(restaurants, {
    fields: [dishes.restaurantId],
    references: [restaurants.id],
  }),
}));

export const ordersRelations = relations(orders, ({ many }) => ({
  items: many(orderItems),
  statusHistory: many(orderStatusHistory),
}));
