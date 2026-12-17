import { prisma } from "@/lib/db";
import { Notification, NotificationType } from "./types";
import { emailLayout, sendEmail } from "@/lib/email";

/** Título y mensaje son texto plano (pueden traer nombres de productos o tiendas): se escapan. */
const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export class NotificationService {
  static async notify(
    storeId: string,
    userId: string,
    type: NotificationType,
    title: string,
    message: string,
    /** Ruta dentro de la app (p. ej. /dashboard/brief); se guarda y va como botón en el correo. */
    link?: string
  ): Promise<Notification | null> {
    try {
      // Check user preferences
      const prefs = await prisma.notificationPreferences.findFirst({
        where: { userId, storeId },
      });

      // Skip if user has this notification type disabled. Un tipo sin columna en las preferencias
      // (p. ej. daily_brief) queda activado: solo un false explícito lo apaga.
      if (prefs && prefs[type as keyof typeof prefs] === false) {
        return null;
      }

      // Create in-app notification if enabled (default: true)
      if (!prefs || prefs.inAppNotifications) {
        const notification = await prisma.notification.create({
          data: {
            storeId,
            userId,
            type: type as string,
            title,
            message,
            link: link ?? null,
            read: false,
          },
        });

        // Send email if enabled
        if (!prefs || prefs.emailNotifications) {
          this.sendEmail(userId, type, title, message, link).catch(
            (err) => console.error("Email send failed:", err)
          );
        }

        return notification as Notification;
      }

      return null;
    } catch (error) {
      console.error("Notification creation failed:", error);
      return null;
    }
  }

  static async markAsRead(
    notificationId: string
  ): Promise<Notification | null> {
    try {
      return (await prisma.notification.update({
        where: { id: notificationId },
        data: { read: true },
      })) as Notification;
    } catch (error) {
      console.error("Mark as read failed:", error);
      return null;
    }
  }

  static async getUserNotifications(
    userId: string,
    storeId: string,
    limit: number = 20
  ): Promise<Notification[]> {
    try {
      return (await prisma.notification.findMany({
        where: { userId, storeId },
        orderBy: { createdAt: "desc" },
        take: limit,
      })) as Notification[];
    } catch (error) {
      console.error("Get notifications failed:", error);
      return [];
    }
  }

  static async getUnreadCount(
    userId: string,
    storeId: string
  ): Promise<number> {
    try {
      return await prisma.notification.count({
        where: {
          userId,
          storeId,
          read: false,
        },
      });
    } catch (error) {
      console.error("Get unread count failed:", error);
      return 0;
    }
  }

  private static async sendEmail(
    userId: string,
    type: NotificationType,
    title: string,
    message: string,
    link?: string
  ): Promise<void> {
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true },
    });
    if (!user?.email) {
      console.warn(`No email found for user ${userId}`);
      return;
    }

    await sendEmail({
      to: user.email,
      subject: title,
      html: this.buildEmailTemplate(type, title, message, link),
    });
  }

  private static buildEmailTemplate(type: NotificationType, title: string, message: string, link?: string): string {
    const base = (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
    const button =
      link && base
        ? `<p style="margin-top: 20px;"><a href="${esc(base + link)}" style="background: #d9f65c; color: #0a0a0a; padding: 10px 20px; text-decoration: none; border-radius: 999px; display: inline-block; font-weight: 600;">Abrir en EcomOS</a></p>`
        : "";
    return emailLayout(`
      <h2 style="font-size: 18px; margin: 0 0 8px;">${esc(title)}</h2>
      <p style="font-size: 14px; color: #333; line-height: 1.5; white-space: pre-line;">${esc(message)}</p>
      ${button}
      <p style="font-size: 11px; color: #999; text-transform: uppercase; letter-spacing: 0.04em; margin-top: 16px;">${type}</p>
    `);
  }
}
