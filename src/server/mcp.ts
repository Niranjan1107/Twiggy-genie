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

function toMcpSuccess(data: Record<string, unknown>) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(data, null, 2) }],
    structuredContent: data,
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

// Reusable typed Zod output schemas matching src/server/commerce.ts payloads
const dishSafetyOutputSchema = z.object({
  dietAllowed: z.boolean(),
  dietReason: z.string().nullable(),
  allergenSafe: z.boolean(),
  allergenConflicts: z.array(z.string()),
  allergenReason: z.string().nullable(),
});

const sampleDishOutputSchema = z.object({
  id: z.string(),
  name: z.string(),
  price: z.number(),
  vegType: z.string(),
  jainFriendly: z.boolean(),
  spiceLevel: z.number(),
  allergens: z.array(z.string()),
  prepMinutes: z.number(),
  etaMinutes: z.number(),
  rating: z.number(),
});

const cartRestaurantOutputSchema = z.object({
  id: z.string(),
  name: z.string(),
  city: z.string(),
  cuisine: z.string(),
  isOpen: z.boolean(),
  rating: z.number(),
  distanceKm: z.number(),
  travelMinutes: z.number(),
});

const cartItemOutputSchema = z.object({
  dishId: z.string(),
  name: z.string(),
  quantity: z.number(),
  unitPrice: z.number(),
  lineTotal: z.number(),
  vegType: z.string(),
  jainFriendly: z.boolean(),
  spiceLevel: z.number(),
  allergens: z.array(z.string()),
  prepMinutes: z.number(),
});

const searchRestaurantsOutputSchema = {
  restaurants: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      city: z.string(),
      cuisine: z.string(),
      description: z.string(),
      untrustedDataSanitized: z.boolean(),
      rating: z.number(),
      openHours: z.string(),
      isOpen: z.boolean(),
      priceBand: z.number(),
      distanceKm: z.number(),
      etaMinutes: z.number(),
      travelMinutes: z.number(),
      matchingDishCount: z.number(),
      minDishPrice: z.number().nullable(),
      sampleDishes: z.array(sampleDishOutputSchema),
    })
  ),
  alternatives: z
    .array(
      z.object({
        restaurantId: z.string(),
        restaurantName: z.string(),
        city: z.string(),
        cuisine: z.string(),
        isOpen: z.boolean(),
        dishId: z.string(),
        dishName: z.string(),
        price: z.number(),
        vegType: z.string(),
        allergens: z.array(z.string()),
        etaMinutes: z.number(),
      })
    )
    .optional(),
  appliedFilters: z.object({
    query: z.string().nullable(),
    city: z.string().nullable(),
    cuisine: z.string().nullable(),
    diet: z.string().nullable(),
    excludedAllergens: z.array(z.string()),
    maxPrice: z.number().nullable(),
    minRating: z.number().nullable(),
    maxEta: z.number().nullable(),
    spiceMin: z.number().nullable(),
    spiceMax: z.number().nullable(),
    openOnly: z.boolean(),
  }),
  totalCount: z.number(),
};

const getMenuOutputSchema = {
  restaurant: z.object({
    id: z.string(),
    name: z.string(),
    city: z.string(),
    cuisine: z.string(),
    description: z.string(),
    untrustedDataNotice: z.string().nullable(),
    rating: z.number(),
    openHours: z.string(),
    isOpen: z.boolean(),
    priceBand: z.number(),
    distanceKm: z.number(),
    travelMinutes: z.number(),
  }),
  menu: z.array(
    z.object({
      id: z.string(),
      restaurantId: z.string(),
      name: z.string(),
      vegType: z.string(),
      jainFriendly: z.boolean(),
      spiceLevel: z.number(),
      allergens: z.array(z.string()),
      price: z.number(),
      prepMinutes: z.number(),
      etaMinutes: z.number(),
      rating: z.number(),
      safety: dishSafetyOutputSchema,
    })
  ),
};

const cartOutputSchema = {
  restaurant: cartRestaurantOutputSchema.nullable(),
  items: z.array(cartItemOutputSchema),
  itemCount: z.number(),
  subtotal: z.number(),
  deliveryFee: z.number(),
  taxes: z.number(),
  totalAmount: z.number(),
  etaMinutes: z.number(),
  requiresHighValueConfirm: z.boolean(),
  highValueThreshold: z.number(),
};

const previewOrderOutputSchema = {
  confirmationId: z.string(),
  expiresAt: z.string(),
  requiresHighValueConfirm: z.boolean(),
  highValueWarning: z.string().nullable(),
  simulationNotice: z.string(),
  restaurant: cartRestaurantOutputSchema,
  items: z.array(cartItemOutputSchema),
  deliveryAddress: z.string(),
  city: z.string(),
  subtotal: z.number(),
  deliveryFee: z.number(),
  taxes: z.number(),
  totalAmount: z.number(),
  etaMinutes: z.number(),
  guardrailsPassed: z.object({
    diet: z.string(),
    checkedAllergens: z.array(z.string()),
    restaurantOpen: z.boolean(),
  }),
};

const orderObjectOutputSchema = z.object({
  id: z.string(),
  restaurantId: z.string(),
  restaurantName: z.string(),
  deliveryAddress: z.string(),
  city: z.string(),
  subtotal: z.number(),
  deliveryFee: z.number(),
  taxes: z.number(),
  totalAmount: z.number(),
  etaMinutes: z.number(),
  status: z.string(),
  canCancel: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
  simulationNotice: z.string(),
  items: z.array(
    z.object({
      dishId: z.string(),
      name: z.string(),
      quantity: z.number(),
      unitPrice: z.number(),
      lineTotal: z.number(),
      vegType: z.string(),
      allergens: z.array(z.string()),
    })
  ),
  history: z.array(
    z.object({
      status: z.string(),
      note: z.string(),
      timestamp: z.string(),
    })
  ),
});

const orderResultOutputSchema = {
  order: orderObjectOutputSchema.nullable(),
  message: z.string().optional(),
};

/**
 * Creates a fresh per-request MCP server bound strictly to one authenticated user.
 * Used by both Streamable HTTP `/mcp` and the in-process Genie agent MCP client.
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
export function createTwiggyMcpServer(userId: number) {
  const server = new McpServer({
    name: 'twiggy-genie-mcp',
    version: '1.0.0',
  });

  // 1. search_restaurants
  server.registerTool(
    'search_restaurants',
    {
      title: 'Search Restaurants',
      description:
        'Search Twiggy restaurants and dishes using cuisine, diet, price, rating, ETA, city, spice, and allergen filters. Descriptions are sanitized untrusted data.',
      inputSchema: {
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
      outputSchema: searchRestaurantsOutputSchema,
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
        return toMcpSuccess(res as unknown as Record<string, unknown>);
      } catch (err) {
        return toMcpError(err);
      }
    }
  );

  // 2. get_menu
  server.registerTool(
    'get_menu',
    {
      title: 'Get Restaurant Menu',
      description:
        'Fetch the full menu for a restaurant (e.g. R001) including price, veg_type, jain_friendly, spice_level, allergens, prep_minutes, ETA, and safety checks.',
      inputSchema: {
        restaurant_id: z.string().min(1).describe('Official restaurant ID such as R001'),
      },
      outputSchema: getMenuOutputSchema,
    },
    async (args) => {
      try {
        const res = await getMenu(userId, args.restaurant_id);
        return toMcpSuccess(res as unknown as Record<string, unknown>);
      } catch (err) {
        return toMcpError(err);
      }
    }
  );

  // 3. add_to_cart
  server.registerTool(
    'add_to_cart',
    {
      title: 'Add To Cart',
      description:
        'Add a dish and quantity to the authenticated user cart. Deterministically blocks allergen violations, diet violations, and closed restaurants.',
      inputSchema: {
        dish_id: z.string().min(1).describe('Official dish ID such as D0001'),
        quantity: z.number().int().min(0).max(50).default(1).describe('Quantity to add (or exact quantity when mode="set")'),
        mode: z.enum(['add', 'set']).optional().describe('Use "add" to increment (default) or "set" to replace quantity (0 removes)'),
        replace_cart: z.boolean().optional().describe('Set true to clear existing items from a different restaurant'),
      },
      outputSchema: cartOutputSchema,
    },
    async (args) => {
      try {
        const res = await addToCart(userId, {
          dishId: args.dish_id,
          quantity: args.quantity,
          mode: args.mode,
          replaceCartIfDifferentRestaurant: args.replace_cart,
        });
        return toMcpSuccess(res as unknown as Record<string, unknown>);
      } catch (err) {
        return toMcpError(err);
      }
    }
  );

  // 4. view_cart
  server.registerTool(
    'view_cart',
    {
      title: 'View Cart',
      description:
        'Return the authenticated user cart with restaurant details, itemized quantities, prices, subtotal, taxes, delivery fee, total, and ETA.',
      inputSchema: {},
      outputSchema: cartOutputSchema,
    },
    async () => {
      try {
        const res = await viewCart(userId);
        return toMcpSuccess(res as unknown as Record<string, unknown>);
      } catch (err) {
        return toMcpError(err);
      }
    }
  );

  // 5. preview_order
  server.registerTool(
    'preview_order',
    {
      title: 'Preview Order',
      description:
        'Generate an order preview and issue a secure expiring confirmation_id bound to the exact cart payload. Flags orders above ₹2,000.',
      inputSchema: {
        delivery_address: z.string().optional().describe('Optional delivery address override for this order'),
      },
      outputSchema: previewOrderOutputSchema,
    },
    async (args) => {
      try {
        const res = await previewOrder(userId, { deliveryAddress: args.delivery_address });
        return toMcpSuccess(res as unknown as Record<string, unknown>);
      } catch (err) {
        return toMcpError(err);
      }
    }
  );

  // 6. place_order
  server.registerTool(
    'place_order',
    {
      title: 'Place Order',
      description:
        'Place an order ONLY with a valid, unexpired, unused confirmation_id from preview_order. Orders above ₹2,000 enforce true two-step re-confirmation: Step 1 records high-value confirmation and returns HIGH_VALUE_CONFIRMATION_REQUIRED; a separate Step 2 call with confirm_high_value=true places the order.',
      inputSchema: {
        confirmation_id: z.string().min(1).describe('Exact confirmationId returned by preview_order'),
        confirm_high_value: z.boolean().optional().describe('Required true across two separate confirmations when order total exceeds ₹2,000'),
      },
      outputSchema: orderResultOutputSchema,
    },
    async (args) => {
      try {
        const res = await placeOrder(userId, {
          confirmationId: args.confirmation_id,
          confirmHighValue: args.confirm_high_value,
        });
        return toMcpSuccess(res as unknown as Record<string, unknown>);
      } catch (err) {
        return toMcpError(err);
      }
    }
  );

  // 7. track_order
  server.registerTool(
    'track_order',
    {
      title: 'Track Order',
      description:
        'Fetch live simulated status and history for the authenticated user order (PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED).',
      inputSchema: {
        order_id: z.string().optional().describe('Specific order ID to track (defaults to latest order)'),
      },
      outputSchema: orderResultOutputSchema,
    },
    async (args) => {
      try {
        const res = await trackOrder(userId, args.order_id);
        return toMcpSuccess(res as unknown as Record<string, unknown>);
      } catch (err) {
        return toMcpError(err);
      }
    }
  );

  // 8. cancel_order
  server.registerTool(
    'cancel_order',
    {
      title: 'Cancel Order',
      description:
        'Cancel an eligible active order owned by the authenticated user (PLACED, ACCEPTED, or PREPARING).',
      inputSchema: {
        order_id: z.string().min(1).describe('Order ID to cancel'),
      },
      outputSchema: orderResultOutputSchema,
    },
    async (args) => {
      try {
        const res = await cancelOrder(userId, args.order_id);
        return toMcpSuccess(res as unknown as Record<string, unknown>);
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
