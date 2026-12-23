import type { T } from "./index";

// El nombre en español es el identificador interno del módulo; aquí solo se traduce para mostrarlo.
const KEYS = {
  "Investigación": "module.research",
  "Producto y Oferta": "module.product",
  "Suministro": "module.supply",
  "Estudio Creativo": "module.creative",
  "Marketing": "module.marketing",
  "Comercio / CRO": "module.commerce",
  "Clientes": "module.customers",
  "Operaciones": "module.operations",
  "Finanzas": "module.finance",
  "Inteligencia": "module.intelligence",
  "Riesgo": "module.risk",
  "Datos": "module.data",
  "Aprobaciones": "module.approvals",
  "Cerebro": "module.brain",
  "Atención al cliente": "module.service",
  "Producto": "module.productShort",
  "Integraciones": "module.integrations",
  "Equipo": "module.team",
} as const;

export function moduleName(t: T, id: string): string {
  return id in KEYS ? t(KEYS[id as keyof typeof KEYS]) : id;
}
