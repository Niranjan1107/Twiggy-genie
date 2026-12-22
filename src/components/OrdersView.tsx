import React, { useEffect, useState } from 'react';
import {
  Loader2,
  RefreshCw,
  Receipt,
  CheckCircle2,
  ChefHat,
  Bike,
  Home,
  XCircle,
  Clock,
  MapPin,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import type { OrderRecord } from '../types.ts';

const LIFECYCLE_STEPS = [
  { key: 'PLACED', label: 'Placed', icon: Receipt },
  { key: 'ACCEPTED', label: 'Accepted', icon: CheckCircle2 },
  { key: 'PREPARING', label: 'Preparing', icon: ChefHat },
  { key: 'OUT_FOR_DELIVERY', label: 'Out for delivery', icon: Bike },
  { key: 'DELIVERED', label: 'Delivered', icon: Home },
] as const;

interface OrdersViewProps {
  onToast: (tone: 'success' | 'error' | 'info', message: string) => void;
  refreshSignal: number;
}

export const OrdersView: React.FC<OrdersViewProps> = ({ onToast, refreshSignal }) => {
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [selectedOrder, setSelectedOrder] = useState<OrderRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);

  const loadOrders = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<{ orders: OrderRecord[] }>('/api/orders', {
        requireAuth: true,
      });
      setOrders(data.orders);
      if (data.orders.length > 0) {
        const targetId = selectedOrder?.id ?? data.orders[0].id;
        const exists = data.orders.some((o) => o.id === targetId);
        const detail = await apiFetch<{ order: OrderRecord }>(
          `/api/orders/${encodeURIComponent(exists ? targetId : data.orders[0].id)}`,
          { requireAuth: true }
        );
        setSelectedOrder(detail.order);
      } else {
        setSelectedOrder(null);
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load orders.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadOrders();
  }, [refreshSignal]);

  const selectOrder = async (orderId: string) => {
    setConfirmCancelId(null);
    try {
      const detail = await apiFetch<{ order: OrderRecord }>(
        `/api/orders/${encodeURIComponent(orderId)}`,
        { requireAuth: true }
      );
      setSelectedOrder(detail.order);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load order details.');
    }
  };

  const handleCancel = async (orderId: string) => {
    setCancellingId(orderId);
    try {
      const res = await apiFetch<{ order: OrderRecord }>(
        `/api/orders/${encodeURIComponent(orderId)}/cancel`,
        { method: 'POST', requireAuth: true }
      );
      setSelectedOrder(res.order);
      setConfirmCancelId(null);
      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, status: 'CANCELLED', canCancel: false } : o))
      );
      onToast('success', 'Order cancelled.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not cancel order.');
    } finally {
      setCancellingId(null);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-6xl px-6 py-8">
        <div className="skeleton-shimmer h-10 w-56 rounded-xl" />
        <div className="mt-6 grid gap-6 lg:grid-cols-12">
          <div className="space-y-3 lg:col-span-4">
            {[1, 2, 3].map((n) => (
              <div key={n} className="skeleton-shimmer h-24 rounded-2xl border border-[#EAE5DE]" />
            ))}
          </div>
          <div className="skeleton-shimmer h-96 rounded-2xl border border-[#EAE5DE] lg:col-span-8" />
        </div>
      </div>
    );
  }

  return (
    <div className="animate-fade-in-up mx-auto max-w-6xl px-6 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#EAE5DE] pb-6">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-[#17233B] md:text-3xl">
            Order Tracking
          </h1>
          <p className="mt-1 text-sm text-[#687386]">
            Live backend-simulated status updates stream from PLACED through DELIVERED.
          </p>
        </div>
        <button
          onClick={() => void loadOrders()}
          className="inline-flex items-center gap-1.5 rounded-xl border border-[#D6D3CD] bg-white px-4 py-2 text-xs font-semibold text-[#17233B] shadow-sm transition-colors hover:border-[#17233B]"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh
        </button>
      </div>

      {orders.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-[#EAE5DE] bg-white p-12 text-center shadow-sm">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FFF9F2] text-[#94A3B8]">
            <Receipt className="h-6 w-6" />
          </div>
          <p className="mt-4 text-base font-bold text-[#17233B]">No orders placed yet</p>
          <p className="mt-1 text-sm text-[#687386]">
            Explore kitchens or ask Twiggy Genie to place your first simulated order.
          </p>
        </div>
      ) : (
        <div className="mt-6 grid gap-6 lg:grid-cols-12">
          {/* Order History List */}
          <div className="space-y-3 lg:col-span-4">
            {orders.map((ord) => {
              const selected = selectedOrder?.id === ord.id;
              const tone =
                ord.status === 'CANCELLED'
                  ? 'bg-red-50 text-red-700'
                  : ord.status === 'DELIVERED'
                    ? 'bg-[#EAF7F3] text-[#13866B]'
                    : 'bg-[#FFE7D5] text-[#D95514]';

              return (
                <button
                  key={ord.id}
                  onClick={() => void selectOrder(ord.id)}
                  className={`w-full rounded-2xl border p-4 text-left transition-all ${
                    selected
                      ? 'border-[#F26722] bg-white shadow-[0_8px_24px_rgba(234,88,12,0.08)]'
                      : 'border-[#EAE5DE] bg-white hover:border-[#CBD5E1] hover:shadow-sm'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-bold text-[#17233B]">
                      {ord.restaurantName}
                    </span>
                    <span className="text-xs font-extrabold text-[#17233B] tabular-nums">
                      ₹{ord.totalAmount}
                    </span>
                  </div>
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${tone}`}>
                      {ord.status.replaceAll('_', ' ')}
                    </span>
                    <span className="text-[11px] font-medium text-[#687386] tabular-nums">
                      {ord.etaMinutes} min ETA
                    </span>
                  </div>
                  <p className="mt-2 truncate font-mono text-[10px] text-[#94A3B8]">{ord.id}</p>
                </button>
              );
            })}
          </div>

          {/* Active Order Tracker */}
          {selectedOrder && (
            <div className="rounded-[24px] border border-[#EAE5DE] bg-white p-6 shadow-sm lg:col-span-8 md:p-7">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="font-mono text-xs text-[#687386]">{selectedOrder.id}</p>
                  <h2 className="mt-1 text-2xl font-extrabold text-[#17233B]">
                    {selectedOrder.restaurantName}
                  </h2>
                  <p className="mt-1.5 flex items-center gap-1.5 text-sm text-[#687386]">
                    <MapPin className="h-4 w-4 shrink-0 text-[#F26722]" />
                    {selectedOrder.deliveryAddress}, {selectedOrder.city}
                  </p>
                </div>
                <div className="rounded-2xl border border-[#EAE5DE] bg-[#FFF9F2] px-4 py-2.5 text-right">
                  <p
                    className={`text-xs font-extrabold uppercase tracking-wide ${
                      selectedOrder.status === 'CANCELLED'
                        ? 'text-red-700'
                        : selectedOrder.status === 'DELIVERED'
                          ? 'text-[#13866B]'
                          : 'text-[#F26722]'
                    }`}
                  >
                    {selectedOrder.status.replaceAll('_', ' ')}
                  </p>
                  <p className="mt-0.5 flex items-center justify-end gap-1 text-xs font-semibold text-[#687386] tabular-nums">
                    <Clock className="h-3.5 w-3.5 text-[#13866B]" />
                    Est. {selectedOrder.etaMinutes} min
                  </p>
                </div>
              </div>

              {/* Visual Progress Timeline */}
              {selectedOrder.status === 'CANCELLED' ? (
                <div className="mt-7 flex items-center gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
                  <XCircle className="h-5 w-5 shrink-0 text-red-600" />
                  <div>
                    <p className="font-bold">This order was cancelled</p>
                    <p className="text-xs text-red-700/90">
                      No further kitchen simulation steps will run for this order.
                    </p>
                  </div>
                </div>
              ) : (
                <div className="mt-8">
                  <div className="grid grid-cols-5 gap-2">
                    {LIFECYCLE_STEPS.map(({ key, label, icon: Icon }, idx) => {
                      const currentIdx = LIFECYCLE_STEPS.findIndex(
                        (s) => s.key === selectedOrder.status
                      );
                      const completed = idx < currentIdx;
                      const isCurrent = idx === currentIdx;

                      return (
                        <div key={key} className="flex flex-col items-center text-center">
                          <div className="relative flex w-full items-center justify-center">
                            {idx > 0 && (
                              <span
                                className={`absolute right-1/2 top-1/2 h-1 w-full -translate-y-1/2 rounded-full transition-colors duration-500 ${
                                  idx <= currentIdx ? 'bg-[#13866B]' : 'bg-[#EAE5DE]'
                                }`}
                              />
                            )}
                            <span
                              className={`relative z-10 flex h-10 w-10 items-center justify-center rounded-full border-2 transition-all duration-300 ${
                                completed
                                  ? 'border-[#13866B] bg-[#13866B] text-white'
                                  : isCurrent
                                    ? 'border-[#F26722] bg-[#FFE7D5] text-[#F26722] shadow-[0_0_0_4px_rgba(234,88,12,0.12)]'
                                    : 'border-[#EAE5DE] bg-white text-[#94A3B8]'
                              }`}
                            >
                              <Icon className="h-4 w-4" />
                            </span>
                          </div>
                          <span
                            className={`mt-2.5 text-[11px] leading-tight ${
                              isCurrent
                                ? 'font-extrabold text-[#F26722]'
                                : completed
                                  ? 'font-semibold text-[#17233B]'
                                  : 'font-medium text-[#94A3B8]'
                            }`}
                          >
                            {label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Receipt Summary */}
              <div className="mt-8 border-t border-[#EAE5DE] pt-6">
                <h3 className="text-sm font-bold text-[#17233B]">Order items</h3>
                <div className="mt-3 divide-y divide-[#F5EFE6] text-sm">
                  {selectedOrder.items.map((item) => (
                    <div
                      key={item.dishId}
                      className="flex items-center justify-between py-2.5 tabular-nums"
                    >
                      <span className="text-[#334155]">
                        <span className="font-bold text-[#17233B]">{item.quantity}×</span>{' '}
                        {item.name}
                      </span>
                      <span className="font-semibold text-[#17233B]">₹{item.lineTotal}</span>
                    </div>
                  ))}
                </div>
                <div className="mt-3 space-y-1.5 rounded-xl bg-[#FFF9F2] p-4 text-xs text-[#687386] tabular-nums">
                  <div className="flex justify-between">
                    <span>Subtotal</span>
                    <span>₹{selectedOrder.subtotal}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Delivery fee</span>
                    <span>₹{selectedOrder.deliveryFee}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Taxes (5% GST)</span>
                    <span>₹{selectedOrder.taxes}</span>
                  </div>
                  <div className="flex justify-between border-t border-[#EAE5DE] pt-2 text-sm font-extrabold text-[#17233B]">
                    <span>Total paid (simulated)</span>
                    <span>₹{selectedOrder.totalAmount}</span>
                  </div>
                </div>
              </div>

              {/* Chronological History */}
              {selectedOrder.history && selectedOrder.history.length > 0 && (
                <div className="mt-7 border-t border-[#EAE5DE] pt-5">
                  <h3 className="text-sm font-bold text-[#17233B]">Status timeline</h3>
                  <div className="mt-3 space-y-3 border-l-2 border-[#EAE5DE] pl-4">
                    {selectedOrder.history.map((h, i) => (
                      <div key={i} className="relative flex items-start justify-between gap-4 text-xs">
                        <span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full border-2 border-white bg-[#13866B]" />
                        <div>
                          <span className="font-bold text-[#17233B]">
                            {h.status.replaceAll('_', ' ')}
                          </span>
                          <span className="ml-2 text-[#687386]">{h.note}</span>
                        </div>
                        <span className="shrink-0 font-mono text-[11px] text-[#94A3B8] tabular-nums">
                          {new Date(h.timestamp).toLocaleTimeString()}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Footer Actions */}
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-[#EAE5DE] pt-5">
                <p className="text-xs text-[#687386]">
                  Simulated competition order — no real restaurant received this order.
                </p>
                {selectedOrder.canCancel && (
                  <div className="flex items-center gap-2">
                    {confirmCancelId === selectedOrder.id ? (
                      <>
                        <button
                          onClick={() => setConfirmCancelId(null)}
                          className="rounded-xl border border-[#D6D3CD] px-3 py-2 text-xs font-semibold text-[#687386] hover:bg-[#FFF9F2]"
                        >
                          Keep order
                        </button>
                        <button
                          onClick={() => void handleCancel(selectedOrder.id)}
                          disabled={cancellingId === selectedOrder.id}
                          className="inline-flex items-center gap-1.5 rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                        >
                          {cancellingId === selectedOrder.id && (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          )}
                          Confirm cancel
                        </button>
                      </>
                    ) : (
                      <button
                        onClick={() => setConfirmCancelId(selectedOrder.id)}
                        className="rounded-xl border border-red-200 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100"
                      >
                        Cancel order
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
