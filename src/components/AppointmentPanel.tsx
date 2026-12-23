"use client";

// لوحة مواعيد الطلب (2026-12-23): حجز وإلغاء وإعادة جدولة من تفاصيل الطلب،
// والخادم يفرض السعة ومنع التعارض ومن يحجز.
import { useCallback, useEffect, useState } from "react";

interface Appt { id: string; slotStart: string; slotEnd: string; status: string; bookedBy: string; stageCode: string }
interface Slot { start: string; end: string; booked: number; capacity: number; available: boolean }

export function AppointmentPanel({ requestId, serviceId }: { requestId: string; serviceId: string }) {
  const [appointments, setAppointments] = useState<Appt[]>([]);
  const [enabled, setEnabled] = useState(false);
  const [allowBeneficiary, setAllowBeneficiary] = useState(false);
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [slots, setSlots] = useState<Slot[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [rescheduleId, setRescheduleId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await fetch(`/api/appointments?requestId=${requestId}`).then((x) => x.json()).catch(() => null);
    if (r) {
      setAppointments(r.appointments || []);
      setEnabled(Boolean(r.scheduling?.enabled));
      setAllowBeneficiary(Boolean(r.scheduling?.allowBeneficiaryChoice));
    }
  }, [requestId]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!enabled) return;
    fetch(`/api/appointments?serviceId=${serviceId}&date=${date}`).then((x) => x.json())
      .then((r) => setSlots(r.slots || [])).catch(() => setSlots([]));
  }, [enabled, serviceId, date, appointments.length]);

  if (!enabled) return null;
  const act = async (body: Record<string, unknown>) => {
    const r = await fetch("/api/appointments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await r.json().catch(() => ({}));
    setMsg(r.ok ? data.message || "تم" : data.error || "تعذر التنفيذ");
    if (r.ok) { setRescheduleId(null); load(); }
  };
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
      <h3 className="font-bold text-slate-900 text-sm">مواعيد الحجز</h3>
      <p className="text-[11px] text-slate-500">{allowBeneficiary ? "يمكن للمستفيد اختيار موعده في هذه الخدمة." : "الحجز بيد الموظف في هذه الخدمة."}</p>
      {appointments.filter((a) => a.status === "BOOKED").map((a) => (
        <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm">
          <span className="font-bold text-emerald-900">{new Date(a.slotStart).toLocaleString("ar-SA")} — حجز بواسطة {a.bookedBy}</span>
          <span className="flex gap-2">
            <button onClick={() => setRescheduleId(a.id)} className="rounded-lg border border-emerald-300 px-3 py-1 text-xs font-bold text-emerald-800">إعادة جدولة</button>
            <button onClick={() => act({ appointmentId: a.id, action: "CANCEL" })} className="rounded-lg border border-red-200 px-3 py-1 text-xs font-bold text-red-700">إلغاء الموعد</button>
          </span>
        </div>
      ))}
      <div className="flex items-center gap-2">
        <label className="text-sm font-semibold text-slate-700">اليوم</label>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        {rescheduleId && <span className="text-xs font-bold text-amber-700">اختر فترة جديدة لإعادة الجدولة</span>}
      </div>
      <div className="flex flex-wrap gap-2">
        {slots.length === 0 && <span className="text-sm text-slate-500">لا فترات متاحة في هذا اليوم.</span>}
        {slots.map((s) => (
          <button key={s.start} disabled={!s.available}
            onClick={() => rescheduleId ? act({ appointmentId: rescheduleId, action: "RESCHEDULE", slotStart: s.start }) : act({ requestId, slotStart: s.start })}
            className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold disabled:opacity-40">
            {new Date(s.start).toLocaleTimeString("ar-SA", { hour: "2-digit", minute: "2-digit" })} ({s.booked}/{s.capacity})
          </button>
        ))}
      </div>
      {msg && <p className="text-sm font-semibold text-slate-700">{msg}</p>}
    </section>
  );
}
