import 'dotenv/config';
import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { eq, inArray } from 'drizzle-orm';
import { db } from '../src/db/index.ts';
import { orderConfirmations, orders, users } from '../src/db/schema.ts';
import { createEvalUserAndToken } from '../src/server/auth.ts';
import {
  addToCart,
  cancelOrder,
  CommerceError,
  confirmHighValueOrder,
  getMenu,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
  viewCart,
} from '../src/server/commerce.ts';
import { createTwiggyMcpServer } from '../src/server/mcp.ts';
import { orderSimulator } from '../src/server/simulator.ts';

const BASE_URL = process.env['TEST_BASE_URL'] ?? 'http://127.0.0.1:3000';
const EXPECTED_MCP_TOOLS = [
  'add_to_cart',
  'cancel_order',
  'get_menu',
  'place_order',
  'preview_order',
  'search_restaurants',
  'track_order',
  'view_cart',
];

const createdUserIds: number[] = [];
const createdOrderIds: string[] = [];

async function makeUser(overrides?: {
  diet?: 'veg' | 'jain' | 'eggetarian' | 'nonveg';
  allergens?: string[];
  city?: string;
  budget?: number;
}) {
  const created = await createEvalUserAndToken({
    diet: overrides?.diet ?? 'veg',
    allergens: overrides?.allergens ?? ['peanut'],
    city: overrides?.city ?? 'Bengaluru',
    budget: overrides?.budget ?? 500,
  });
  createdUserIds.push(created.userId);
  return created;
}

async function findSafeOpenDish(userId: number, city: string, minPrice = 1) {
  const search = await searchRestaurants(userId, { city, openOnly: true, limit: 20 });
  for (const r of search.restaurants) {
    const menuData = await getMenu(userId, r.id);
    const dish = menuData.menu.find(
      (d) => d.safety.dietAllowed && d.safety.allergenSafe && d.price >= minPrice
    );
    if (dish) {
      return { restaurant: r, dish };
    }
  }
  throw new Error(`No safe open dish found for user ${userId} in ${city} with minPrice >= ${minPrice}`);
}

describe('Twiggy Genie integration, isolation, confirmation & MCP security tests', () => {
  after(async () => {
    for (const orderId of createdOrderIds) {
      orderSimulator.stop(orderId);
    }
    if (createdUserIds.length > 0) {
      await db.delete(orders).where(inArray(orders.userId, createdUserIds));
      await db.delete(users).where(inArray(users.id, createdUserIds));
    }
    await global._postgresPool?.end();
  });

  it('isolates carts, confirmation IDs, order tracking, and cancellation between users', async () => {
    const userA = await makeUser({ city: 'Bengaluru', diet: 'veg', allergens: ['peanut'] });
    const userB = await makeUser({ city: 'Bengaluru', diet: 'veg', allergens: ['peanut'] });

    const { dish } = await findSafeOpenDish(userA.userId, 'Bengaluru');
    await addToCart(userA.userId, { dishId: dish.id, quantity: 1 });

    // Cart isolation
    const cartA = await viewCart(userA.userId);
    const cartB = await viewCart(userB.userId);
    assert.equal(cartA.itemCount, 1);
    assert.equal(cartB.itemCount, 0);

    // Confirmation ownership isolation
    const previewA = await previewOrder(userA.userId);
    await assert.rejects(
      () => placeOrder(userB.userId, { confirmationId: previewA.confirmationId }),
      (err: unknown) => err instanceof CommerceError && err.code === 'CONFIRMATION_OWNERSHIP_MISMATCH'
    );

    // Order placement & tracking/cancellation isolation
    const placedA = await placeOrder(userA.userId, { confirmationId: previewA.confirmationId });
    assert.ok(placedA.order?.id);
    createdOrderIds.push(placedA.order.id);

    await assert.rejects(
      () => trackOrder(userB.userId, placedA.order!.id),
      (err: unknown) => err instanceof CommerceError && err.code === 'ORDER_NOT_FOUND'
    );
    await assert.rejects(
      () => cancelOrder(userB.userId, placedA.order!.id),
      (err: unknown) => err instanceof CommerceError && err.code === 'ORDER_NOT_FOUND'
    );

    // Owner can cancel their own PLACED order
    const cancelledA = await cancelOrder(userA.userId, placedA.order.id);
    assert.equal(cancelledA.order?.status, 'CANCELLED');
  });

  it('rejects expired confirmation IDs', async () => {
    const user = await makeUser({ city: 'Bengaluru', diet: 'veg', allergens: [] });
    const { dish } = await findSafeOpenDish(user.userId, 'Bengaluru');
    await addToCart(user.userId, { dishId: dish.id, quantity: 1 });

    const preview = await previewOrder(user.userId);
    // Backdate expiresAt in DB to simulate TTL expiration
    await db
      .update(orderConfirmations)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(orderConfirmations.id, preview.confirmationId));

    await assert.rejects(
      () => placeOrder(user.userId, { confirmationId: preview.confirmationId }),
      (err: unknown) => err instanceof CommerceError && err.code === 'CONFIRMATION_EXPIRED'
    );
  });

  it('enforces single-use confirmation IDs and invalidates confirmations after cart changes', async () => {
    const user = await makeUser({ city: 'Chennai', diet: 'veg', allergens: [] });
    const { dish } = await findSafeOpenDish(user.userId, 'Chennai');
    await addToCart(user.userId, { dishId: dish.id, quantity: 1 });

    const stalePreview = await previewOrder(user.userId);
    // Mutating cart must invalidate prior confirmation
    await addToCart(user.userId, { dishId: dish.id, quantity: 1 });
    await assert.rejects(
      () => placeOrder(user.userId, { confirmationId: stalePreview.confirmationId }),
      (err: unknown) => err instanceof CommerceError && err.code === 'CONFIRMATION_INVALIDATED'
    );

    const freshPreview = await previewOrder(user.userId);
    const placed = await placeOrder(user.userId, { confirmationId: freshPreview.confirmationId });
    assert.ok(placed.order?.id);
    createdOrderIds.push(placed.order.id);

    // Reusing the already-used confirmation ID must fail
    await assert.rejects(
      () => placeOrder(user.userId, { confirmationId: freshPreview.confirmationId }),
      (err: unknown) => err instanceof CommerceError && err.code === 'CONFIRMATION_ALREADY_USED'
    );

    orderSimulator.stop(placed.order.id);
  });

  it('requires true two-step confirmation for high-value orders above ₹2,000', async () => {
    const user = await makeUser({ city: 'Mumbai', diet: 'veg', allergens: [], budget: 5000 });
    const { dish } = await findSafeOpenDish(user.userId, 'Mumbai', 250);
    const qty = Math.max(2, Math.ceil(2200 / dish.price));
    await addToCart(user.userId, { dishId: dish.id, quantity: qty });

    const preview = await previewOrder(user.userId);
    assert.ok(preview.totalAmount > 2000, `Expected total > 2000, got ${preview.totalAmount}`);
    assert.equal(preview.requiresHighValueConfirm, true);

    // confirmHighValue=false must be blocked
    await assert.rejects(
      () => placeOrder(user.userId, { confirmationId: preview.confirmationId, confirmHighValue: false }),
      (err: unknown) => err instanceof CommerceError && err.code === 'HIGH_VALUE_CONFIRMATION_REQUIRED'
    );

    // Single-step confirmHighValue=true must ALSO be blocked (it records Step 1 only)
    await assert.rejects(
      () => placeOrder(user.userId, { confirmationId: preview.confirmationId, confirmHighValue: true }),
      (err: unknown) =>
        err instanceof CommerceError &&
        err.code === 'HIGH_VALUE_CONFIRMATION_REQUIRED' &&
        (err.details as { highValueConfirmed?: boolean; step?: number } | undefined)?.highValueConfirmed === true &&
        (err.details as { highValueConfirmed?: boolean; step?: number } | undefined)?.step === 1
    );

    // Even after Step 1 is persisted, omitting confirmHighValue=true on Step 2 must still be blocked
    await assert.rejects(
      () => placeOrder(user.userId, { confirmationId: preview.confirmationId, confirmHighValue: false }),
      (err: unknown) => err instanceof CommerceError && err.code === 'HIGH_VALUE_CONFIRMATION_REQUIRED'
    );

    // Separate Step 2 call with confirmHighValue=true succeeds
    const placed = await placeOrder(user.userId, {
      confirmationId: preview.confirmationId,
      confirmHighValue: true,
    });
    assert.ok(placed.order?.id);
    assert.equal(placed.order?.totalAmount, preview.totalAmount);
    createdOrderIds.push(placed.order.id);
    orderSimulator.stop(placed.order.id);

    // Also verify dedicated confirmHighValueOrder Step 1 helper + Step 2 placement
    await addToCart(user.userId, { dishId: dish.id, quantity: qty });
    const preview2 = await previewOrder(user.userId);
    const step1 = await confirmHighValueOrder(user.userId, preview2.confirmationId);
    assert.equal(step1.highValueConfirmed, true);
    const placed2 = await placeOrder(user.userId, {
      confirmationId: preview2.confirmationId,
      confirmHighValue: true,
    });
    assert.ok(placed2.order?.id);
    createdOrderIds.push(placed2.order.id);
    orderSimulator.stop(placed2.order.id);
  });

  it('routes exact 8 tools over in-process InMemoryTransport MCP with output schemas', async () => {
    const user = await makeUser({ city: 'Bengaluru', diet: 'veg', allergens: ['peanut'] });
    const mcpServer = createTwiggyMcpServer(user.userId);
    const mcpClient = new Client({ name: 'twiggy-inmemory-test', version: '1.0.0' });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await Promise.all([mcpServer.connect(serverTransport), mcpClient.connect(clientTransport)]);
    try {
      const listed = await mcpClient.listTools();
      assert.deepEqual(listed.tools.map((t) => t.name).sort(), EXPECTED_MCP_TOOLS);
      for (const tool of listed.tools) {
        assert.ok(tool.outputSchema, `Expected outputSchema on MCP tool ${tool.name}`);
      }

      const cartRes = await mcpClient.callTool({ name: 'view_cart', arguments: {} });
      assert.ok(!cartRes.isError);
      assert.ok(cartRes.structuredContent && typeof cartRes.structuredContent === 'object');
      assert.equal((cartRes.structuredContent as { itemCount?: number }).itemCount, 0);
    } finally {
      await Promise.allSettled([mcpClient.close(), mcpServer.close()]);
    }
  });

  it('enforces Bearer auth and rate-limit headers on /mcp and works with a real MCP SDK client', async () => {
    // 1. Missing token -> 401 + RateLimit headers
    const unauthRes = await fetch(`${BASE_URL}/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }),
    });
    assert.equal(unauthRes.status, 401);
    assert.ok(
      unauthRes.headers.get('ratelimit-limit') || unauthRes.headers.get('ratelimit'),
      'Expected RateLimit header on /mcp'
    );

    // 2. Invalid Bearer token -> 401
    const badAuthRes = await fetch(`${BASE_URL}/mcp`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
        Authorization: 'Bearer invalid-token-should-fail',
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} }),
    });
    assert.equal(badAuthRes.status, 401);

    // 3. Valid eval token via POST /api/eval/token
    const tokenRes = await fetch(`${BASE_URL}/api/eval/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ diet: 'veg', allergens: ['peanuts'], city: 'Bengaluru', budget: 500 }),
    });
    assert.equal(tokenRes.status, 200);
    const { token } = (await tokenRes.json()) as { token: string };
    assert.ok(typeof token === 'string' && token.length >= 20);

    // Find newly created user id for cleanup via direct DB query? Check by email/authTokens later:
    // Actually we can skip guessing IDs or use our helper token for the MCP client test;
    // let's still clean up the eval token user? Even better, track via /api/auth/me or db lookup.
    const meRes = await fetch(`${BASE_URL}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (meRes.ok) {
      const meData = (await meRes.json()) as { user?: { id?: number } };
      if (meData.user?.id) {
        createdUserIds.push(meData.user.id);
      }
    }

    // 4. Real @modelcontextprotocol/sdk Client + StreamableHTTPClientTransport
    const client = new Client({ name: 'twiggy-audit-client', version: '1.0.0' });
    const transport = new StreamableHTTPClientTransport(new URL(`${BASE_URL}/mcp`), {
      requestInit: {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
    });

    await client.connect(transport);
    try {
      const toolsResult = await client.listTools();
      const toolNames = toolsResult.tools.map((t) => t.name).sort();
      assert.deepEqual(toolNames, EXPECTED_MCP_TOOLS);
      for (const tool of toolsResult.tools) {
        assert.ok(tool.outputSchema, `Expected outputSchema on HTTP MCP tool ${tool.name}`);
      }

      // Call search_restaurants against real dataset
      const searchResult = await client.callTool({
        name: 'search_restaurants',
        arguments: { city: 'Bengaluru', diet: 'veg', limit: 5 },
      });
      assert.ok(!searchResult.isError);
      assert.ok(searchResult.structuredContent && typeof searchResult.structuredContent === 'object');
      const parsedSearch = searchResult.structuredContent as { restaurants: Array<{ id: string; city: string }> };
      assert.ok(parsedSearch.restaurants.length > 0);
      assert.ok(parsedSearch.restaurants.every((r) => r.city === 'Bengaluru'));

      // Call view_cart for fresh isolated user
      const cartResult = await client.callTool({ name: 'view_cart', arguments: {} });
      assert.ok(!cartResult.isError);
      assert.ok(cartResult.structuredContent && typeof cartResult.structuredContent === 'object');
      const parsedCart = cartResult.structuredContent as { itemCount: number };
      assert.equal(parsedCart.itemCount, 0);
    } finally {
      await transport.close();
      await client.close();
    }
  });
});
