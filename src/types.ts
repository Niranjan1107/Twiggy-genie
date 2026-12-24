export type DietType = 'veg' | 'nonveg' | 'jain' | 'eggetarian';

export type AppRoute = 'home' | 'explore' | 'genie' | 'orders' | 'profile';

export interface AuthUser {
  id: number;
  uid: string;
  email: string;
  displayName: string;
  authProvider: string;
  isEvalUser: boolean;
}

export interface UserProfile {
  userId: number;
  fullName: string;
  address: string;
  city: string;
  lat: number;
  lng: number;
  diet: DietType;
  allergens: string[];
  defaultBudget: number;
  onboardingCompleted: boolean;
  memoryEnabled: boolean;
}

export interface FavoriteDish {
  dishId: string;
  dishName: string;
  restaurantId: string;
  restaurantName: string;
  orderCount: number;
  lastPrice: number;
}

export interface DishSummary {
  id: string;
  name: string;
  price: number;
  vegType: string;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  prepMinutes: number;
  etaMinutes: number;
  rating: number;
  safety?: {
    dietAllowed: boolean;
    dietReason: string | null;
    allergenSafe: boolean;
    allergenConflicts: string[];
    allergenReason: string | null;
  };
}

export interface RestaurantCard {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  untrustedDataSanitized?: boolean;
  untrustedDataNotice?: string | null;
  rating: number;
  openHours: string;
  isOpen: boolean;
  priceBand: number;
  distanceKm: number;
  etaMinutes: number;
  travelMinutes: number;
  matchingDishCount?: number;
  minDishPrice?: number | null;
  sampleDishes?: DishSummary[];
}

export interface CartItem {
  dishId: string;
  name: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  vegType: string;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  prepMinutes: number;
}

export interface CartView {
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    isOpen: boolean;
    rating: number;
    distanceKm: number;
    travelMinutes: number;
  } | null;
  items: CartItem[];
  itemCount: number;
  subtotal: number;
  deliveryFee: number;
  taxes: number;
  totalAmount: number;
  etaMinutes: number;
  requiresHighValueConfirm: boolean;
  highValueThreshold: number;
}

export interface OrderPreview {
  confirmationId: string;
  expiresAt: string;
  requiresHighValueConfirm: boolean;
  highValueWarning: string | null;
  simulationNotice: string;
  restaurant: CartView['restaurant'];
  items: CartItem[];
  deliveryAddress: string;
  city: string;
  subtotal: number;
  deliveryFee: number;
  taxes: number;
  totalAmount: number;
  etaMinutes: number;
  guardrailsPassed: {
    diet: DietType;
    checkedAllergens: string[];
    restaurantOpen: boolean;
  };
}

export interface OrderRecord {
  id: string;
  restaurantId: string;
  restaurantName: string;
  deliveryAddress: string;
  city: string;
  subtotal: number;
  deliveryFee: number;
  taxes: number;
  totalAmount: number;
  etaMinutes: number;
  status: string;
  canCancel: boolean;
  createdAt: string;
  updatedAt: string;
  simulationNotice?: string;
  items: Array<{
    dishId: string;
    name: string;
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    vegType?: string;
    allergens?: string[];
  }>;
  history?: Array<{
    status: string;
    note: string;
    timestamp: string;
  }>;
}

export interface ToolTraceEntry {
  id: string;
  name: string;
  args: Record<string, unknown>;
  status: 'ok' | 'blocked' | 'error';
  summary: string;
  durationMs: number;
  viaMcp?: boolean;
  data?: unknown;
}

export interface ConversationSummary {
  id: string;
  title: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string | number;
  role: 'user' | 'assistant';
  content: string;
  toolTraces?: ToolTraceEntry[];
  previewData?: OrderPreview | null;
  createdAt?: string;
}

export interface ToastItem {
  id: string;
  tone: 'success' | 'error' | 'info';
  message: string;
}
