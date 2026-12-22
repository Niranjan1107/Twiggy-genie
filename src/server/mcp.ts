import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { resolveBearerUser } from './auth.ts';
import {
  addToCart,
  cancelOrder,
  CommerceError,
  getMenu,
  placeOrder,
  previewOrder,
  searchRestaurants,
  trackOrder,
  viewCart,
} from './commerce.ts';
import { normalizeDiet } from './guardrails.ts';

function toMcpSuccess(data: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
  };
}

function toMcpError(err: unknown) {
  const payload =
    err instanceof CommerceError
      ? {
          error: true,
          code: err.code,
          message: err.message,
          details: err.details ?? null,
        }
      : {
          error: true,
          code: 'INTERNAL_ERROR',
          message: err instanceof Error ? err.message : 'Unexpected server error',
        };
  return {
    isError: true,
    content: [{ type: 'text' as const, text: JSON.stringify(payload, null, 2) }],
  };
}

/**
 * Creates a fresh per-request MCP server bound strictly to one authenticated user.
 * Exposes the EXACT 8 competition-required tool names:
 * 1. search_restaurants
 * 2. get_menu
 * 3. add_to_cart
 * 4. view_cart
 * 5. preview_order
 * 6. place_order
 * 7. track_order
 * 8. cancel_order
 */
function createTwiggyMcpServer(userId: number) {
  const server = new McpServer({
    name: 'twiggy-genie-mcp',
    version: '1.0.0',
  });

  // 1. search_restaurants
  server.tool(
    'search_restaurants',
    'Search Twiggy restaurants and dishes using cuisine, diet, price, rating, ETA, city, spice, and allergen filters. Descriptions are sanitized untrusted data.',
    {
      query: z.string().optional().describe('Search keyword (dish name, restaurant, or cuisine)'),
      city: z.string().optional().describe('City name (Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune)'),
      cuisine: z.string().optional().describe('Cuisine type (South Indian, North Indian, Biryani, Chinese, Desserts, Healthy, Seafood, Street Food)'),
      diet: z.enum(['veg', 'nonveg', 'jain', 'eggetarian']).optional().describe('Dietary preference filter'),
      max_price: z.number().positive().optional().describe('Maximum dish price in INR'),
      min_rating: z.number().min(0).max(5).optional().describe('Minimum restaurant rating'),
      max_eta: z.number().positive().optional().describe('Maximum delivery ETA in minutes'),
      spice_min: z.number().min(1).max(5).optional().describe('Minimum spice level (1-5)'),
      spice_max: z.number().min(1).max(5).optional().describe('Maximum spice level (1-5)'),
      exclude_allergens: z.array(z.string()).optional().describe('Allergens to exclude'),
      open_only: z.boolean().optional().describe('Only return currently open restaurants'),
      limit: z.number().int().min(1).max(60).optional().describe('Max number of restaurants to return'),
    },
    async (args) => {
      try {
        const res = await searchRestaurants(userId, {
          query: args.query,
          city: args.city,
          cuisine: args.cuisine,
          diet: args.diet ? normalizeDiet(args.diet) : undefined,
          maxPrice: args.max_price,
          minRating: args.min_rating,
          maxEta: args.max_eta,
          spiceMin: args.spice_min,
          spiceMax: args.spice_max,
          excludeAllergens: args.exclude_allergens,
          openOnly: args.open_only,
          limit: args.limit,
        });
        return toMcpSuccess(res);
      } catch (err) {
        return toMcpError(err);
      }
    }
  );

  // 2. get_menu
  server.tool(
    'get_menu',
    'Fetch the full menu for a restaurant (e.g. R001) including price, veg_type, jain_friendly, spice_level, allergens, prep_minutes, ETA, and safety checks.',
    {
      restaurant_id: z.string().min(1).describe('Official restaurant ID such as R001'),
    },
    async (args) => {
      try {
        const res = await getMenu(userId, args.restaurant_id);
        return toMcpSuccess(res);
      } catch (err) {
        return toMcpError(err);
      }
    }
  );

  // 3. add_to_cart
  server.tool(
    'add_to_cart',
    'Add a dish and quantity to the authenticated user cart. Deterministically blocks allergen violations, diet violations, and closed restaurants.',
    {
      dish_id: z.string().min(1).describe('Official dish ID such as D0001'),
      quantity: z.number().int().min(0).max(50).default(1).describe('Quantity to add (or exact quantity when mode="set")'),
      mode: z.enum(['add', 'set']).optional().describe('Use "add" to increment (default) or "set" to replace quantity (0 removes)'),
      replace_cart: z.boolean().optional().describe('Set true to clear existing items from a different restaurant'),
    },
    async (args) => {
      try {
        const res = await addToCart(userId, {
          dishId: args.dish_id,
          quantity: args.quantity,
          mode: args.mode,
          replaceCartIfDifferentRestaurant: args.replace_cart,
        });
        return toMcpSuccess(res);
      } catch (err) {
        return toMcpError(err);
      }
    }
  );

  // 4. view_cart
  server.tool(
    'view_cart',
    'Return the authenticated user cart with restaurant details, itemized quantities, prices, subtotal, taxes, delivery fee, total, and ETA.',
    {},
    async () => {
      try {
        const res = await viewCart(userId);
        return toMcpSuccess(res);
      } catch (err) {
        return toMcpError(err);
      }
    }
  );

  // 5. preview_order
  server.tool(
    'preview_order',
    'Generate an order preview and issue a secure expiring confirmation_id bound to the exact cart payload. Flags orders above ₹2,000.',
    {
      delivery_address: z.string().optional().describe('Optional delivery address override for this order'),
    },
    async (args) => {
      try {
        const res = await previewOrder(userId, { deliveryAddress: args.delivery_address });
        return toMcpSuccess(res);
      } catch (err) {
        return toMcpError(err);
      }
    }
  );

  // 6. place_order
  server.tool(
    'place_order',
    'Place an order ONLY with a valid, unexpired, unused confirmation_id from preview_order. Orders above ₹2,000 require confirm_high_value=true.',
    {
      confirmation_id: z.string().min(1).describe('Exact confirmationId returned by preview_order'),
      confirm_high_value: z.boolean().optional().describe('Required true when order total exceeds ₹2,000'),
    },
    async (args) => {
      try {
        const res = await placeOrder(userId, {
          confirmationId: args.confirmation_id,
          confirmHighValue: args.confirm_high_value,
        });
        return toMcpSuccess(res);
      } catch (err) {
        return toMcpError(err);
      }
    }
  );

  // 7. track_order
  server.tool(
    'track_order',
    'Fetch live simulated status and history for the authenticated user order (PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED).',
    {
      order_id: z.string().optional().describe('Specific order ID to track (defaults to latest order)'),
    },
    async (args) => {
      try {
        const res = await trackOrder(userId, args.order_id);
        return toMcpSuccess(res);
      } catch (err) {
        return toMcpError(err);
      }
    }
  );

  // 8. cancel_order
  server.tool(
    'cancel_order',
    'Cancel an eligible active order owned by the authenticated user (PLACED, ACCEPTED, or PREPARING).',
    {
      order_id: z.string().min(1).describe('Order ID to cancel'),
    },
    async (args) => {
      try {
        const res = await cancelOrder(userId, args.order_id);
        return toMcpSuccess(res);
      } catch (err) {
        return toMcpError(err);
      }
    }
  );

  return server;
}

export async function handleMcpRequest(req: Request, res: Response): Promise<void> {
  const user = await resolveBearerUser(req.headers.authorization);
  if (!user) {
    res.status(401).json({
      jsonrpc: '2.0',
      error: {
        code: -32001,
        message: 'Unauthorized: Missing or invalid Bearer token. Obtain a token via POST /api/eval/token or sign in.',
      },
      id: null,
    });
    return;
  }

  if (req.method === 'GET' || req.method === 'DELETE') {
    res.status(405).json({
      jsonrpc: '2.0',
      error: {
        code: -32000,
        message: 'Stateless Streamable HTTP MCP endpoint accepts POST requests.',
      },
      id: null,
    });
    return;
  }

  const server = createTwiggyMcpServer(user.id);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  res.on('close', () => {
    void transport.close();
    void server.close();
  });

  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error('MCP transport error:', err);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: '2.0',
        error: { code: -32603, message: 'Internal MCP server error' },
        id: null,
      });
    }
  }
}
