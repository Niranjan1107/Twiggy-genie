import { EventEmitter } from 'node:events';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { orders, orderStatusHistory } from '../db/schema.ts';

export const ORDER_LIFECYCLE = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
] as const;

export type OrderStatus = (typeof ORDER_LIFECYCLE)[number] | 'CANCELLED';

export interface OrderUpdateEvent {
  orderId: string;
  userId: number;
  status: OrderStatus;
  note: string;
  updatedAt: string;
}

class OrderSimulator extends EventEmitter {
  private timers = new Map<string, NodeJS.Timeout[]>();

  private stepDelaysMs: Array<{ status: OrderStatus; delayMs: number; note: string }> = [
    { status: 'ACCEPTED', delayMs: 8000, note: 'Simulated restaurant accepted your order.' },
    { status: 'PREPARING', delayMs: 20000, note: 'Kitchen is preparing your dishes.' },
    { status: 'OUT_FOR_DELIVERY', delayMs: 36000, note: 'Simulated courier picked up your order.' },
    { status: 'DELIVERED', delayMs: 55000, note: 'Simulated order delivered. Enjoy your meal.' },
  ];

  start(orderId: string, userId: number) {
    this.stop(orderId);
    const scheduled: NodeJS.Timeout[] = [];

    for (const step of this.stepDelaysMs) {
      const timer = setTimeout(async () => {
        try {
          const existing = await db
            .select({ status: orders.status })
            .from(orders)
            .where(eq(orders.id, orderId))
            .limit(1);

          if (!existing.length) return;
          const currentStatus = existing[0].status;
          if (currentStatus === 'CANCELLED' || currentStatus === 'DELIVERED') {
            this.stop(orderId);
            return;
          }

          await db
            .update(orders)
            .set({ status: step.status, updatedAt: new Date() })
            .where(eq(orders.id, orderId));

          await db.insert(orderStatusHistory).values({
            orderId,
            status: step.status,
            note: step.note,
          });

          const payload: OrderUpdateEvent = {
            orderId,
            userId,
            status: step.status,
            note: step.note,
            updatedAt: new Date().toISOString(),
          };

          this.emit(`order:${orderId}`, payload);
          this.emit(`user:${userId}`, payload);

          if (step.status === 'DELIVERED') {
            this.stop(orderId);
          }
        } catch (err) {
          console.error(`Order simulator transition failed for ${orderId}:`, err);
        }
      }, step.delayMs);

      timer.unref();
      scheduled.push(timer);
    }

    this.timers.set(orderId, scheduled);
  }

  emitManual(event: OrderUpdateEvent) {
    this.emit(`order:${event.orderId}`, event);
    this.emit(`user:${event.userId}`, event);
  }

  stop(orderId: string) {
    const existing = this.timers.get(orderId);
    if (existing) {
      for (const t of existing) {
        clearTimeout(t);
      }
      this.timers.delete(orderId);
    }
  }
}

export const orderSimulator = new OrderSimulator();
