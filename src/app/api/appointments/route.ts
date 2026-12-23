import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { identityFromRequest, isBeneficiaryOwner } from "@/lib/demo-identity";
import { normalizeScheduling, slotsForDay, validSlotEnd } from "@/lib/scheduling";

// جدولة مواعيد وحجز (2026-12-23): فترات وسعة ومنع تعارض خادميًا،
// الحجز بيد الموظف افتراضيًا ولا يختار المستفيد إلا إن فعّل المصمم ذلك.

async function sendReminders(serviceId: string) {
  const service = await prisma.service.findUnique({ where: { id: serviceId }, select: { scheduling: true, name: true } });
  if (!service) return;
  const cfg = normalizeScheduling((service as { scheduling?: string }).scheduling);
  if (!cfg.enabled || cfg.reminderHours <= 0) return;
  const until = new Date(Date.now() + cfg.reminderHours * 3600000);
  const due = await prisma.appointment.findMany({
    where: { serviceId, status: "BOOKED", reminderSentAt: null, slotStart: { gte: new Date(), lte: until } },
    include: { request: { select: { requestNumber: true, applicantName: true, applicantUserId: true, environment: true } } },
  });
  for (const a of due) {
    await prisma.notificationLog.create({
      data: {
        requestId: a.requestId, requestNumber: a.request?.requestNumber || null,
        audience: "BENEFICIARY", recipientUserId: a.request?.applicantUserId || "",
        environment: a.request?.environment || "PRODUCTION",
        recipientName: a.request?.applicantName || "", recipientTarget: a.request?.applicantUserId || "",
        channel: "IN_APP", title: `تذكير بموعد ${service.name}`,
        message: `موعدك ${a.slotStart.toLocaleString("ar-SA")} لطلبك رقم ${a.request?.requestNumber || ""}.`,
        stageCode: a.stageCode || null,
      },
    }).catch(() => {});
    await prisma.appointment.update({ where: { id: a.id }, data: { reminderSentAt: new Date() } });
  }
}

// GET ?serviceId=&date=YYYY-MM-DD فترات اليوم وسعتها | ?requestId= مواعيد طلب
export async function GET(request: NextRequest) {
  const user = identityFromRequest(request);
  const sp = new URL(request.url).searchParams;
  const requestId = sp.get("requestId");
  if (requestId) {
    const req = await prisma.serviceRequest.findUnique({ where: { id: requestId } });
    if (!req) return NextResponse.json({ error: "الطلب غير موجود" }, { status: 404 });
    if (user.role === "BENEFICIARY" && !isBeneficiaryOwner(user, req))
      return NextResponse.json({ error: "لا صلاحية" }, { status: 403 });
    await sendReminders(req.serviceId).catch(() => {});
    const items = await prisma.appointment.findMany({ where: { requestId }, orderBy: { slotStart: "asc" } });
    const service = await prisma.service.findUnique({ where: { id: req.serviceId }, select: { scheduling: true } });
    return NextResponse.json({ appointments: items, scheduling: normalizeScheduling((service as { scheduling?: string })?.scheduling) });
  }
  const serviceId = sp.get("serviceId") || "";
  const date = sp.get("date") || new Date().toISOString().slice(0, 10);
  const service = await prisma.service.findUnique({ where: { id: serviceId } });
  if (!service) return NextResponse.json({ error: "الخدمة غير موجودة" }, { status: 404 });
  const cfg = normalizeScheduling((service as { scheduling?: string }).scheduling);
  if (!cfg.enabled) return NextResponse.json({ enabled: false, slots: [], scheduling: cfg });
  const dayStart = new Date(`${date}T00:00:00`);
  const dayEnd = new Date(dayStart.getTime() + 86400000);
  const booked = await prisma.appointment.findMany({
    where: { serviceId, stageCode: cfg.stageCode, status: "BOOKED", slotStart: { gte: dayStart, lt: dayEnd } },
    select: { slotStart: true },
  });
  return NextResponse.json({ enabled: true, scheduling: cfg, slots: slotsForDay(cfg, date, booked.map((b) => b.slotStart)) });
}

// POST {requestId, slotStart} حجز | {appointmentId, action:"CANCEL"|"RESCHEDULE", slotStart?}
export async function POST(request: NextRequest) {
  const user = identityFromRequest(request);
  const body = await request.json().catch(() => ({}));
  const isStaff = user.role === "EMPLOYEE" || user.role === "ADMIN";

  if (body.appointmentId) {
    const appt = await prisma.appointment.findUnique({ where: { id: body.appointmentId }, include: { request: true } });
    if (!appt) return NextResponse.json({ error: "الموعد غير موجود" }, { status: 404 });
    const service = await prisma.service.findUnique({ where: { id: appt.serviceId } });
    const cfg = normalizeScheduling((service as { scheduling?: string })?.scheduling);
    const owner = appt.request ? isBeneficiaryOwner(user, appt.request) : false;
    if (!isStaff && !(owner && cfg.allowBeneficiaryChoice))
      return NextResponse.json({ error: "الحجز بيد الموظف في هذه الخدمة" }, { status: 403 });
    if (body.action === "CANCEL") {
      const updated = await prisma.appointment.update({ where: { id: appt.id }, data: { status: "CANCELLED" } });
      return NextResponse.json({ appointment: updated, message: "أُلغي الموعد" });
    }
    if (body.action === "RESCHEDULE") {
      const start = new Date(body.slotStart);
      const end = validSlotEnd(cfg, start);
      if (!end) return NextResponse.json({ error: "الفترة المطلوبة ليست من فترات الإعداد" }, { status: 400 });
      const clash = await prisma.appointment.count({
        where: { serviceId: appt.serviceId, stageCode: cfg.stageCode, status: "BOOKED", slotStart: start, id: { not: appt.id } },
      });
      if (clash >= cfg.capacity) return NextResponse.json({ error: "الفترة ممتلئة بسعتها" }, { status: 409 });
      const updated = await prisma.appointment.update({
        where: { id: appt.id }, data: { slotStart: start, slotEnd: end, status: "BOOKED", reminderSentAt: null },
      });
      return NextResponse.json({ appointment: updated, message: "أُعيدت جدولة الموعد" });
    }
    return NextResponse.json({ error: "إجراء غير معروف" }, { status: 400 });
  }

  const req = await prisma.serviceRequest.findUnique({ where: { id: String(body.requestId || "") } });
  if (!req) return NextResponse.json({ error: "الطلب غير موجود" }, { status: 404 });
  const service = await prisma.service.findUnique({ where: { id: req.serviceId } });
  const cfg = normalizeScheduling((service as { scheduling?: string })?.scheduling);
  if (!cfg.enabled) return NextResponse.json({ error: "الجدولة غير مفعلة لهذه الخدمة" }, { status: 400 });
  const owner = isBeneficiaryOwner(user, req);
  if (!isStaff && !(owner && cfg.allowBeneficiaryChoice))
    return NextResponse.json({ error: "الحجز بيد الموظف في هذه الخدمة" }, { status: 403 });
  if (cfg.stageCode && req.currentStageCode !== cfg.stageCode)
    return NextResponse.json({ error: `الحجز مرتبط بمرحلة «${cfg.stageCode}» والطلب ليس فيها` }, { status: 409 });
  const start = new Date(body.slotStart);
  if (Number.isNaN(start.getTime()) || start.getTime() < Date.now() - 60000)
    return NextResponse.json({ error: "موعد غير صالح أو مضى" }, { status: 400 });
  const end = validSlotEnd(cfg, start);
  if (!end) return NextResponse.json({ error: "الفترة المطلوبة ليست من فترات الإعداد" }, { status: 400 });
  // منع التعارض والسعة داخل معاملة حتى لا يتجاوز حجزان متزامنان السعة
  const created = await prisma.$transaction(async (tx) => {
    const count = await tx.appointment.count({
      where: { serviceId: req.serviceId, stageCode: cfg.stageCode, status: "BOOKED", slotStart: start },
    });
    if (count >= cfg.capacity) return null;
    return tx.appointment.create({
      data: {
        serviceId: req.serviceId, requestId: req.id, stageCode: cfg.stageCode,
        slotStart: start, slotEnd: end, bookedBy: user.name,
        bookedByRole: isStaff ? "EMPLOYEE" : "BENEFICIARY",
      },
    });
  });
  if (!created) return NextResponse.json({ error: "الفترة ممتلئة بسعتها" }, { status: 409 });
  await prisma.notificationLog.create({
    data: {
      requestId: req.id, requestNumber: req.requestNumber, audience: "BENEFICIARY",
      recipientUserId: req.applicantUserId || "", environment: req.environment,
      recipientName: req.applicantName, recipientTarget: req.applicantUserId || "",
      channel: "IN_APP", title: `حُجز موعد لطلبك رقم ${req.requestNumber}`,
      message: `موعدك ${start.toLocaleString("ar-SA")}.`, stageCode: cfg.stageCode || null,
    },
  }).catch(() => {});
  return NextResponse.json({ appointment: created, message: "حُجز الموعد" }, { status: 201 });
}
