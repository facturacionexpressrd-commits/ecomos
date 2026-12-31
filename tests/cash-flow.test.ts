import { expect, it } from "vitest";
import { parseCash, projectCash, readCash } from "@/lib/finance/cash-flow";

it("proyecta con la utilidad diaria menos los gastos fijos", () => {
  expect(projectCash({ balance: 1000, monthlyFixed: 300, avgDailyNet: 30 })).toEqual({
    points: [{ days: 30, cash: 1600 }, { days: 60, cash: 2200 }, { days: 90, cash: 2800 }],
    dailyChange: 20,
    runwayDays: null,
  });
  expect(projectCash({ balance: 1000, monthlyFixed: 1500, avgDailyNet: 30 }).runwayDays).toBe(50);
  expect(projectCash({ balance: -5, monthlyFixed: 0, avgDailyNet: 30 }).runwayDays).toBe(0);
});

it("un campo vacío o inválido no se toma como cero", () => {
  expect(parseCash({ balance: "", monthlyFixed: "0" })).toBeNull();
  expect(parseCash({ balance: "abc", monthlyFixed: 0 })).toBeNull();
  expect(parseCash({ balance: 10, monthlyFixed: -1 })).toBeNull();
  expect(parseCash({ balance: "-20.555", monthlyFixed: "0" })).toEqual({ balance: -20.55, monthlyFixed: 0 });
  expect(readCash(null)).toBeNull();
});
