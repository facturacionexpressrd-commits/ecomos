import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { getLocale, getT } from "@/lib/i18n/server";
import { I18nProvider } from "@/lib/i18n/client";
import { publicStoreName } from "@/lib/support/contact";
import { ContactForm } from "@/components/support/ContactForm";

// Página pública de contacto de una tienda. Solo muestra su nombre: ningún dato de pedidos.
export const metadata: Metadata = { title: "Contacto", robots: { index: false } };

export default async function ContactPage({ params }: { params: Promise<{ storeId: string }> }) {
  const { storeId } = await params;
  const store = await prisma.store.findFirst({ where: { id: storeId, status: { not: "pending" } }, select: { id: true, name: true } });
  if (!store) notFound();
  const t = await getT();
  const name = publicStoreName(store.name);

  return (
    <I18nProvider locale={await getLocale()}>
      <main className="mx-auto w-full max-w-lg px-5 py-12 sm:py-20">
        {name && <p className="mb-1 text-sm font-semibold text-neutral-500">{name}</p>}
        <h1 className="text-3xl font-semibold tracking-tight text-neutral-900">{t("contact.title")}</h1>
        <p className="mt-2 text-sm text-neutral-600">{t("contact.subtitle")}</p>
        <ContactForm storeId={store.id} />
      </main>
    </I18nProvider>
  );
}
