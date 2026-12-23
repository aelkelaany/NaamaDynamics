import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { identityFromRequest } from "@/lib/demo-identity";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const audience = searchParams.get("audience"); // BENEFICIARY | EMPLOYEE
  const channel = searchParams.get("channel"); // IN_APP | SMS | EMAIL
  const q = searchParams.get("q")?.trim().toLowerCase();
  const limit = Math.min(Number(searchParams.get("limit") || 40), 100);

  const user = identityFromRequest(request);
  // صندوق المستخدم: إشعاراته هو فقط؛ المسؤول يرى الكل عند طلب جمهور محدد (صفحة الإدارة)
  const ownOnly = !(user.role === "ADMIN" && audience);
  const whereClause = {
    ...(ownOnly ? { recipientUserId: user.id, channel: "IN_APP" } : {}),
    ...(audience && audience !== "ALL" && !ownOnly ? { audience } : {}),
    ...(channel && channel !== "ALL" && !ownOnly ? { channel } : {}),
  };

  const [items, unreadCount] = await Promise.all([
    prisma.notificationLog.findMany({
      where: whereClause,
      orderBy: { createdAt: "desc" },
      take: limit,
    }),
    prisma.notificationLog.count({
      where: {
        ...whereClause,
        isRead: false,
      },
    }),
  ]);

  const filtered = q
    ? items.filter(
        (n) =>
          n.title.toLowerCase().includes(q) ||
          n.message.toLowerCase().includes(q) ||
          (n.requestNumber || "").toLowerCase().includes(q) ||
          n.recipientName.toLowerCase().includes(q)
      )
    : items;

  return NextResponse.json({
    items: filtered.map((n) => ({
      ...n,
      createdAt: n.createdAt.toISOString(),
    })),
    unreadCount,
  });
}

export async function PATCH(request: NextRequest) {
  const user = identityFromRequest(request);
  const body = await request.json();
  const { id, markAllRead, audience } = body as {
    id?: string;
    markAllRead?: boolean;
    audience?: string;
  };

  if (markAllRead) {
    await prisma.notificationLog.updateMany({
      where: {
        ...(user.role === "ADMIN" && audience && audience !== "ALL" ? { audience } : { recipientUserId: user.id }),
        isRead: false,
      },
      data: { isRead: true },
    });
    return NextResponse.json({ ok: true });
  }

  if (id) {
    await prisma.notificationLog.updateMany({
      where: { id, ...(user.role === "ADMIN" ? {} : { recipientUserId: user.id }) },
      data: { isRead: true },
    });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "id or markAllRead required" }, { status: 400 });
}
