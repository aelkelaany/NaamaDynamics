"use client";

// مبدّل هوية تجريبية: تسجيل دخول محاكى يختار الدور، والخادم ينفذ صلاحياته فعليًا.
import React, { useEffect, useState } from "react";
import { DEMO_USERS, type DemoUser } from "@/lib/demo-identity";

export function DemoIdentitySwitcher() {
  const [user, setUser] = useState<DemoUser | null>(null);
  useEffect(() => {
    fetch("/api/identity", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setUser(d.user))
      .catch(() => {});
  }, []);
  async function switchTo(id: string) {
    const res = await fetch("/api/identity", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: id }),
    });
    if (res.ok) {
      const d = await res.json();
      setUser(d.user);
      window.location.reload();
    }
  }
  return (
    <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-slate-600">
      <span className="hidden xl:inline">هوية تجريبية:</span>
      <select
        value={user?.id || ""}
        onChange={(e) => switchTo(e.target.value)}
        className="max-w-[190px] rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-bold text-amber-900 cursor-pointer"
        title="تسجيل دخول محاكى للبيئة التجريبية — الصلاحيات تُنفذ فعليًا بحسب الدور"
      >
        {DEMO_USERS.map((u) => (
          <option key={u.id} value={u.id}>
            {u.name} — {u.roleLabel}
          </option>
        ))}
      </select>
    </label>
  );
}
