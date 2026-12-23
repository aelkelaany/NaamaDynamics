// جدولة مواعيد وحجز (اعتماد أحمد 2026-12-23): فترات متاحة وسعة ومنع تعارض
// وتذكير وإلغاء وإعادة جدولة، مرتبطة بمرحلة. الحجز بيد الموظف افتراضيًا،
// ولا يختار المستفيد إلا إن فعّل المصمم ذلك في الإعداد.
export interface SchedulingConfig {
  enabled: boolean;
  stageCode: string;
  workingDays: number[]; // 0=الأحد .. 6=السبت
  startTime: string; // "08:00"
  endTime: string; // "14:00"
  slotMinutes: number;
  capacity: number; // سعة الفترة الواحدة
  allowBeneficiaryChoice: boolean;
  reminderHours: number;
}

export const DEFAULT_SCHEDULING: SchedulingConfig = {
  enabled: false,
  stageCode: "",
  workingDays: [0, 1, 2, 3, 4],
  startTime: "08:00",
  endTime: "14:00",
  slotMinutes: 60,
  capacity: 1,
  allowBeneficiaryChoice: false,
  reminderHours: 24,
};

export function normalizeScheduling(raw: unknown): SchedulingConfig {
  let obj: Record<string, unknown> = {};
  if (typeof raw === "string") { try { obj = JSON.parse(raw || "{}"); } catch { obj = {}; } }
  else if (raw && typeof raw === "object") obj = raw as Record<string, unknown>;
  const days = Array.isArray(obj.workingDays)
    ? obj.workingDays.map(Number).filter((d) => d >= 0 && d <= 6)
    : DEFAULT_SCHEDULING.workingDays;
  const time = (v: unknown, d: string) => (/^\d{2}:\d{2}$/.test(String(v || "")) ? String(v) : d);
  return {
    enabled: obj.enabled === true,
    stageCode: String(obj.stageCode || ""),
    workingDays: days.length ? [...new Set(days)] : DEFAULT_SCHEDULING.workingDays,
    startTime: time(obj.startTime, DEFAULT_SCHEDULING.startTime),
    endTime: time(obj.endTime, DEFAULT_SCHEDULING.endTime),
    slotMinutes: Math.min(480, Math.max(5, Number(obj.slotMinutes) || 60)),
    capacity: Math.min(100, Math.max(1, Number(obj.capacity) || 1)),
    allowBeneficiaryChoice: obj.allowBeneficiaryChoice === true,
    reminderHours: Math.min(720, Math.max(0, Number(obj.reminderHours ?? 24))),
  };
}

export interface Slot { start: string; end: string; booked: number; capacity: number; available: boolean }

/** فترات يوم معين (YYYY-MM-DD) بحسب الإعداد، مع عدد المحجوز لكل فترة. */
export function slotsForDay(cfg: SchedulingConfig, dateStr: string, bookedStarts: Date[]): Slot[] {
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return [];
  const day = new Date(y, m - 1, d);
  if (!cfg.workingDays.includes(day.getDay())) return [];
  const [sh, sm] = cfg.startTime.split(":").map(Number);
  const [eh, em] = cfg.endTime.split(":").map(Number);
  const slots: Slot[] = [];
  let cur = new Date(y, m - 1, d, sh, sm);
  const end = new Date(y, m - 1, d, eh, em);
  while (cur.getTime() + cfg.slotMinutes * 60000 <= end.getTime()) {
    const slotEnd = new Date(cur.getTime() + cfg.slotMinutes * 60000);
    const booked = bookedStarts.filter((b) => b.getTime() === cur.getTime()).length;
    slots.push({
      start: cur.toISOString(), end: slotEnd.toISOString(),
      booked, capacity: cfg.capacity, available: booked < cfg.capacity,
    });
    cur = slotEnd;
  }
  return slots;
}

/** هل البدء المطلوب فترة صحيحة في الإعداد؟ يعيد نهاية الفترة أو null. */
export function validSlotEnd(cfg: SchedulingConfig, start: Date): Date | null {
  const dateStr = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, "0")}-${String(start.getDate()).padStart(2, "0")}`;
  const slot = slotsForDay(cfg, dateStr, []).find((s) => new Date(s.start).getTime() === start.getTime());
  return slot ? new Date(slot.end) : null;
}
