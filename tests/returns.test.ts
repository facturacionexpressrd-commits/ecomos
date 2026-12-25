import { describe, expect, it } from "vitest";
import { summarizeReturns, type ReturnsOrder } from "@/lib/returns/summary";

const line = (variant: string, sold: number, returned: number, product: string | null = "crew") => ({
  productId: product,
  product,
  variantId: product && `${product}-${variant}`,
  variant,
  sold,
  returned,
  refunded: returned * 50,
});

describe("summarizeReturns", () => {
  it("suma por producto y por talla, y pone primero lo que más vuelve", () => {
    const orders: ReturnsOrder[] = [
      { refundedAmount: 108, lines: [line("M", 2, 2)] },
      { refundedAmount: 50, lines: [line("L", 4, 1), line("U", 3, 0, "tee")] },
      { refundedAmount: 0, lines: [line("M", 2, 0)] },
    ];
    const r = summarizeReturns(orders);
    expect(r).toMatchObject({ orders: 3, ordersWithRefund: 2, sold: 11, returned: 3, pct: 27.3, refundedAmount: 158 });
    expect(r.products).toEqual([{ id: "crew", title: "crew", variant: null, sold: 8, returned: 3, refunded: 150, pct: 37.5 }]);
    expect(r.variants.map((v) => [v.variant, v.returned, v.pct])).toEqual([["M", 2, 50], ["L", 1, 25]]);
  });

  it("cuenta un reembolso sin líneas y un producto borrado sin inventar filas", () => {
    const r = summarizeReturns([
      { refundedAmount: 10, lines: [line("M", 1, 0)] },
      { refundedAmount: 50, lines: [line("M", 1, 1, null)] },
    ]);
    expect(r).toMatchObject({ ordersWithRefund: 2, returned: 1, refundedAmount: 60, products: [], variants: [] });
  });

  it("sin ventas no hay porcentaje", () => {
    expect(summarizeReturns([]).pct).toBeNull();
  });
});
