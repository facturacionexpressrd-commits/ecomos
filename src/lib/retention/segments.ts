// Retention Agent: a quién conviene volver a escribir, según sus órdenes. No envía nada.
// Puro; probado en tests/agents-growth.test.ts.

export type RetentionCustomer = { id: string; name: string | null; email: string | null; orderDates: Date[] };
export type Segment = "at_risk" | "lapsed" | "new";
export type RetentionRow = { id: string; name: string | null; email: string; segment: Segment; orders: number; daysSince: number };

const DAY = 86_400_000;

export function segmentCustomers(customers: RetentionCustomer[], now: Date): RetentionRow[] {
  const rank: Record<Segment, number> = { at_risk: 0, new: 1, lapsed: 2 };
  return customers
    .flatMap((c): RetentionRow[] => {
      if (!c.email || c.orderDates.length === 0) return [];
      const orders = c.orderDates.length;
      const daysSince = Math.floor((now.getTime() - Math.max(...c.orderDates.map((d) => d.getTime()))) / DAY);
      // Recurrente que dejó de venir; primera compra reciente; compró una vez hace tiempo.
      const segment: Segment | null =
        orders >= 2 && daysSince > 60 ? "at_risk" : orders === 1 && daysSince >= 7 && daysSince <= 30 ? "new" : orders === 1 && daysSince > 90 ? "lapsed" : null;
      return segment ? [{ id: c.id, name: c.name, email: c.email, segment, orders, daysSince }] : [];
    })
    .sort((a, b) => rank[a.segment] - rank[b.segment] || b.orders - a.orders);
}
