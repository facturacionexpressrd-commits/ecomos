// Herramientas de propuesta del Operator. Ninguna cambia la tienda: solo crean una ApprovalAction
// pendiente. El cambio ocurre únicamente si una persona con `approvals:decide` la aprueba
// (`lib/approval/decide.ts`). El título y la descripción los arma el servidor con datos de la base,
// para que quien aprueba vea los valores reales y no lo que redactó el modelo.
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { CAPABILITIES } from "@/lib/auth/capabilities";
import { notifyApprovers } from "@/lib/approval/recommender";
import { increaseBreaksCap } from "@/lib/risk/spend-cap";
import { reportError } from "@/lib/alerts";
import { ToolInputError } from "./errors";
import type { AgentTool, ToolContext, ToolRun } from "./tools";

type Proposal = {
  actionType: string;
  title: string;
  description: string;
  data: Record<string, string | number>;
  /** Campo de `data` que identifica el objetivo, para no duplicar pendientes. */
  target: string;
  reason: string;
};

const usd = (n: number) => `US$${n.toFixed(2)}`;

const asRecord = (raw: unknown): Record<string, unknown> => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new ToolInputError("Los argumentos deben ser un objeto.");
  }
  return raw as Record<string, unknown>;
};

const text = (input: Record<string, unknown>, key: string, max: number) => {
  const value = typeof input[key] === "string" ? (input[key] as string).trim() : "";
  if (!value) throw new ToolInputError(`Falta "${key}".`);
  if (value.length > max) throw new ToolInputError(`"${key}" es demasiado largo.`);
  return value;
};

const oneOf = <T extends string>(input: Record<string, unknown>, key: string, allowed: readonly T[]) => {
  if (!allowed.includes(input[key] as T)) {
    throw new ToolInputError(`"${key}" debe ser uno de: ${allowed.join(", ")}.`);
  }
  return input[key] as T;
};

const amount = (input: Record<string, unknown>, key: string, min: number, max: number) => {
  const value = Number(input[key]);
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new ToolInputError(`"${key}" debe estar entre ${min} y ${max}.`);
  }
  return Math.round(value * 100) / 100;
};

async function propose(ctx: ToolContext, p: Proposal): Promise<ToolRun> {
  const source = { labelKey: "source.approvals" as const };
  const pending = await prisma.approvalAction.findFirst({
    where: {
      storeId: ctx.storeId,
      actionType: p.actionType,
      status: "pending",
      data: { path: [p.target], equals: p.data[p.target] },
    },
    select: { title: true },
  });
  if (pending) {
    return {
      data: { creada: false, motivo: "Ya hay una solicitud pendiente para esto.", titulo: pending.title },
      source,
    };
  }

  const store = await prisma.store.findUniqueOrThrow({
    where: { id: ctx.storeId },
    select: { organizationId: true },
  });
  const approval = await prisma.approvalAction.create({
    data: {
      storeId: ctx.storeId,
      actionType: p.actionType,
      title: p.title,
      description: p.description,
      data: p.data as Prisma.InputJsonValue,
      priority: "medium",
      // No es un pronóstico: 0 hace que la UI no muestre porcentaje de confianza.
      confidenceScore: 0,
      reasoning: `Pedido en el chat del Operator. Motivo indicado: ${p.reason}`,
      executiveExplanation: p.description,
      createdBy: `agent:${ctx.userId}`,
    },
  });
  await prisma.auditLog.create({
    data: {
      organizationId: store.organizationId,
      userId: ctx.userId,
      storeId: ctx.storeId,
      action: "approval.requested",
      metadata: { approvalId: approval.id, actionType: p.actionType },
    },
  });
  try {
    await notifyApprovers(ctx.storeId, p.title);
  } catch (error) {
    // La solicitud ya quedó en la cola; el aviso es secundario.
    await reportError(error, { where: "agent.notifyApprovers", storeId: ctx.storeId });
  }
  return {
    data: {
      creada: true,
      titulo: p.title,
      descripcion: p.description,
      estado: "pendiente: todavía no se ha cambiado nada; se decide en Aprobaciones",
    },
    source,
  };
}

/** Variante por SKU exacto dentro de la tienda. Sin SKU único no se adivina. */
async function findVariant(storeId: string, sku: string) {
  const matches = await prisma.productVariant.findMany({
    where: { storeId, sku },
    take: 2,
    select: { id: true, sku: true, price: true, cost: true, product: { select: { title: true } } },
  });
  if (matches.length === 0) throw new ToolInputError(`No hay ninguna variante con el SKU "${sku}".`);
  if (matches.length > 1) {
    throw new ToolInputError(`Hay varias variantes con el SKU "${sku}". Hazlo a mano desde Productos.`);
  }
  return matches[0];
}

const CAMPAIGN_ACTIONS = ["pausar", "activar", "presupuesto"] as const;
const CATALOG_FIELDS = ["precio", "costo"] as const;
const reasonProp = { type: "string", description: "Motivo del cambio, en una o dos frases." };

const proponerCambioCampana: AgentTool = {
  name: "proponer_cambio_campana",
  skillKey: "campaign_changes",
  description:
    "Crea una solicitud de aprobación para pausar, activar o cambiar el presupuesto diario de una campaña " +
    "de Meta. NO la modifica. Úsala solo si el usuario lo pide en este mensaje.",
  requiredCapability: CAPABILITIES.campaignsManage,
  inputSchema: {
    type: "object",
    properties: {
      campana: { type: "string", description: "Nombre exacto de la campaña (ver campanas_meta)." },
      accion: { type: "string", enum: [...CAMPAIGN_ACTIONS] },
      presupuestoDiarioUsd: { type: "number", description: "Solo para accion=presupuesto." },
      motivo: reasonProp,
    },
    required: ["campana", "accion", "motivo"],
    additionalProperties: false,
  },
  parseInput: (raw) => {
    const input = asRecord(raw);
    const accion = oneOf(input, "accion", CAMPAIGN_ACTIONS);
    return {
      campana: text(input, "campana", 200),
      accion,
      presupuestoDiarioUsd:
        accion === "presupuesto" ? amount(input, "presupuestoDiarioUsd", 1, 10_000) : undefined,
      motivo: text(input, "motivo", 300),
    };
  },
  run: async (ctx, input) => {
    const name = input.campana as string;
    const matches = await prisma.metaCampaign.findMany({
      where: { storeId: ctx.storeId, name },
      take: 2,
      include: { adSets: true },
    });
    if (matches.length === 0) throw new ToolInputError(`No hay ninguna campaña llamada "${name}".`);
    if (matches.length > 1) {
      throw new ToolInputError(`Hay varias campañas llamadas "${name}". Hazlo a mano desde Campañas.`);
    }
    const campaign = matches[0];
    const reason = input.motivo as string;
    const data: Record<string, string | number> = { campaignId: campaign.id };

    if (input.accion !== "presupuesto") {
      const pause = input.accion === "pausar";
      return propose(ctx, {
        actionType: pause ? "campaign_pause" : "campaign_launch",
        title: `${pause ? "Pausar" : "Activar"} la campaña "${campaign.name}"`,
        description:
          `Al aprobar, la campaña "${campaign.name}" (estado actual: ${campaign.status}) se ` +
          `${pause ? "pausa" : "activa y empieza a gastar"} en Meta.`,
        data,
        target: "campaignId",
        reason,
      });
    }

    if (campaign.adSets.length !== 1) {
      throw new ToolInputError("El presupuesto solo se puede proponer en campañas con un único conjunto de anuncios.");
    }
    const adSet = campaign.adSets[0];
    const next = Math.round((input.presupuestoDiarioUsd as number) * 100);
    const current = adSet.dailyBudget === null ? null : Number(adSet.dailyBudget);

    const [active, store] = await Promise.all([
      prisma.metaAdSet.aggregate({
        where: { campaign: { storeId: ctx.storeId, status: "ACTIVE" } },
        _sum: { dailyBudget: true },
      }),
      prisma.store.findUnique({ where: { id: ctx.storeId }, select: { dailyAdSpendCap: true } }),
    ]);
    const cap = store?.dailyAdSpendCap ? Number(store.dailyAdSpendCap) : null;
    const counted = campaign.status === "ACTIVE" ? (current ?? 0) : 0;
    const overCap = increaseBreaksCap(cap, Number(active._sum.dailyBudget ?? 0), counted, next);

    return propose(ctx, {
      actionType: "budget_update",
      title: `Cambiar el presupuesto diario de "${campaign.name}" a ${usd(next / 100)}`,
      description:
        `Presupuesto diario actual: ${current === null ? "sin dato" : usd(current / 100)}. ` +
        `Nuevo: ${usd(next / 100)}.` +
        (overCap ? ` Atención: supera el límite diario de gasto de la tienda (${usd(cap!)}).` : ""),
      data: { ...data, adSetId: adSet.id, dailyBudgetCents: next },
      target: "campaignId",
      reason,
    });
  },
};

const proponerCambioCatalogo: AgentTool = {
  name: "proponer_cambio_catalogo",
  skillKey: "catalog_management",
  description:
    "Crea una solicitud de aprobación para cambiar el costo (se aplica en EcomOS al aprobar) o el precio " +
    "de venta (queda aprobado, pero hay que aplicarlo a mano en Shopify) de una variante. NO la modifica. " +
    "Úsala solo si el usuario lo pide en este mensaje.",
  requiredCapability: CAPABILITIES.productsManage,
  inputSchema: {
    type: "object",
    properties: {
      sku: { type: "string", description: "SKU exacto de la variante (ver listar_productos)." },
      campo: { type: "string", enum: [...CATALOG_FIELDS] },
      valorUsd: { type: "number", description: "Nuevo valor en USD." },
      motivo: reasonProp,
    },
    required: ["sku", "campo", "valorUsd", "motivo"],
    additionalProperties: false,
  },
  parseInput: (raw) => {
    const input = asRecord(raw);
    return {
      sku: text(input, "sku", 100),
      campo: oneOf(input, "campo", CATALOG_FIELDS),
      valorUsd: amount(input, "valorUsd", 0.01, 1_000_000),
      motivo: text(input, "motivo", 300),
    };
  },
  run: async (ctx, input) => {
    const variant = await findVariant(ctx.storeId, input.sku as string);
    const value = input.valorUsd as number;
    const isCost = input.campo === "costo";
    const previous = isCost ? variant.cost : variant.price;
    const label = `"${variant.product.title}" (SKU ${variant.sku})`;
    return propose(ctx, {
      actionType: isCost ? "cost_update" : "price_adjustment",
      title: `Cambiar el ${input.campo} de ${label} a ${usd(value)}`,
      description:
        `${isCost ? "Costo" : "Precio"} actual: ${previous === null ? "sin dato" : usd(Number(previous))}. ` +
        `Nuevo: ${usd(value)}. ` +
        (isCost
          ? "Al aprobar se guarda en EcomOS."
          : "EcomOS no escribe precios en Shopify: al aprobar, cámbialo a mano en Shopify."),
      data: { variantId: variant.id, ...(isCost ? { cost: value } : { price: value }) },
      target: "variantId",
      reason: input.motivo as string,
    });
  },
};

const proponerProveedor: AgentTool = {
  name: "proponer_proveedor_cj",
  skillKey: "inventory_and_suppliers",
  description:
    "Crea una solicitud de aprobación para vincular una variante con una variante de CJ Dropshipping. Al " +
    "aprobarla, el costo de la variante pasa a ser el de CJ (producto + envío). NO envía órdenes ni ajusta " +
    "inventario. Úsala solo si el usuario lo pide en este mensaje.",
  requiredCapability: CAPABILITIES.productsManage,
  inputSchema: {
    type: "object",
    properties: {
      sku: { type: "string", description: "SKU exacto de la variante de la tienda." },
      referenciaCj: { type: "string", description: "SKU o ID de la variante en CJ, dado por el usuario." },
      motivo: reasonProp,
    },
    required: ["sku", "referenciaCj", "motivo"],
    additionalProperties: false,
  },
  parseInput: (raw) => {
    const input = asRecord(raw);
    return {
      sku: text(input, "sku", 100),
      referenciaCj: text(input, "referenciaCj", 100),
      motivo: text(input, "motivo", 300),
    };
  },
  run: async (ctx, input) => {
    const variant = await findVariant(ctx.storeId, input.sku as string);
    const ref = input.referenciaCj as string;
    return propose(ctx, {
      actionType: "supplier_add",
      title: `Vincular "${variant.product.title}" (SKU ${variant.sku}) con CJ ${ref}`,
      description:
        `Al aprobar, se vincula con la variante "${ref}" de CJ y el costo ` +
        `(actual: ${variant.cost === null ? "sin dato" : usd(Number(variant.cost))}) se reemplaza por el de CJ.`,
      data: { variantId: variant.id, ref },
      target: "variantId",
      reason: input.motivo as string,
    });
  },
};

export const WRITE_TOOLS: AgentTool[] = [proponerCambioCampana, proponerCambioCatalogo, proponerProveedor];
