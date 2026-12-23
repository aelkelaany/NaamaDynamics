import { NextRequest, NextResponse } from "next/server";
import {
  DEMO_COOKIE,
  DEMO_USERS,
  demoUserById,
  identityFromRequest,
} from "@/lib/demo-identity";

// تسجيل دخول محاكى للبيئة التجريبية: اختيار هوية تجريبية بدورها،
// والخادم ينفذ صلاحياتها فعليًا. الربط الخارجي الحقيقي (نفاذ) عقد تكامل لاحق.
export async function GET(request: NextRequest) {
  return NextResponse.json({ user: identityFromRequest(request), users: DEMO_USERS });
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  const user = demoUserById(body.userId);
  if (!user) return NextResponse.json({ error: "هوية تجريبية غير معروفة" }, { status: 400 });
  const res = NextResponse.json({ user });
  res.cookies.set(DEMO_COOKIE, user.id, { path: "/", httpOnly: false, sameSite: "lax" });
  return res;
}
