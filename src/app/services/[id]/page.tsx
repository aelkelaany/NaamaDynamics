"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  Users,
  Globe,
  Zap,
  Coins,
  Calendar,
  MonitorSmartphone,
  Phone,
  Mail,
  MessageCircle,
  AtSign,
  HelpCircle,
  CheckCircle2,
  FileText,
  ExternalLink,
  Star,
} from "lucide-react";
import type { GeneralRuleItem, ParsedService } from "@/lib/types";
import { BENEFICIARY_LABELS } from "@/lib/types";
import { buildServiceConditionLines } from "@/lib/general-rules-helper";
import { useNafath } from "@/components/NafathContext";
import { ENVIRONMENT_BADGE, ENVIRONMENT_LABELS } from "@/lib/environments";
import { TermsDisplay } from "@/components/TermsDisplay";

// عناصر ثابتة للمنصة كما تظهر في بطاقة نما (ليست حقول إعداد لكل خدمة):
const PLATFORM_CONTACT = {
  phone: "939",
  whatsapp: "0112038886",
  xAccount: "@MEWA_KSA",
  email: "E-services@mewa.gov.sa",
  faqLabel: "Ministry-FAQ's-page",
};

type TabKey = "overview" | "steps" | "terms" | "docs" | "faqs";

export default function ServiceCardDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { session, openNafathModal } = useNafath();
  const [service, setService] = useState<ParsedService | null>(null);
  const [generalRules, setGeneralRules] = useState<GeneralRuleItem[]>([]);
  const [allServices, setAllServices] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<TabKey>("overview");
  // «هل كانت الصفحة مفيدة؟» — لا يوجد حقل/نموذج تقييم في الإعدادات بعد؛
  // يُسجل الاختيار محليًا في الجلسة فقط دون اختراع نسبة رضا.
  const [helpful, setHelpful] = useState<boolean | null>(null);

  useEffect(() => {
    async function load() {
      try {
        const [srvRes, rulesRes, listRes] = await Promise.all([
          fetch(`/api/services/${params.id}`),
          fetch("/api/general-rules"),
          fetch("/api/services"),
        ]);
        if (srvRes.ok) setService((await srvRes.json()) as ParsedService);
        if (rulesRes.ok) {
          const rules = await rulesRes.json();
          if (Array.isArray(rules)) setGeneralRules(rules);
        }
        if (listRes.ok) {
          const list = await listRes.json();
          if (Array.isArray(list)) {
            setAllServices(list.map((s: { id: string; name: string }) => ({ id: s.id, name: s.name })));
          }
        }
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [params.id]);

  const handleRequestService = () => {
    if (!service) return;
    if (session && service.beneficiaryTypes.includes(session.accountType)) {
      router.push(`/services/${service.id}/apply`);
      return;
    }
    openNafathModal({
      allowedTypes: service.beneficiaryTypes,
      onAuthenticated: () => router.push(`/services/${service.id}/apply`),
    });
  };

  if (loading) {
    return (
      <div className="max-w-[1360px] mx-auto px-6 py-16">
        <div className="h-48 bg-slate-100 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (!service) {
    return (
      <div className="max-w-[1360px] mx-auto px-6 py-20 text-center space-y-4">
        <h2 className="text-xl font-bold text-slate-800">الخدمة غير موجودة</h2>
        <Link href="/" className="inline-block px-5 py-2 bg-[#1B8354] text-white rounded-lg text-sm">
          العودة لدليل الخدمات
        </Link>
      </div>
    );
  }

  const tags = service.tags.length > 0
    ? service.tags
    : [service.classification, service.sectorName].filter(Boolean) as string[];
  const steps = (service.serviceSteps ?? [])
    .filter((s) => s.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const terms = (service.termsDetails ?? [])
    .filter((t) => t.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const attachments = (service.attachments ?? [])
    .filter((a) => a.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const faqs = (service.faqs ?? [])
    .filter((f) => f.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder);
  const channels = [
    "منصة نما",
    service.isNaamaApp ? "تطبيق نما" : "",
    service.isTawakkalna ? "توكلنا" : "",
    service.isWhatsapp ? "واتساب" : "",
    service.isSeparateApp ? "تطبيق منفصل" : "",
    service.isMobileOnly ? "الجوال فقط" : "",
  ].filter(Boolean);
  const targetCustomers = [
    service.beneficiaryTypes.map((b) => BENEFICIARY_LABELS[b]).join(" ، "),
    service.beneficiarySubTypes,
  ].filter(Boolean).join(" — ");
  const updatedAt = new Date(service.updatedAt);
  const updatedLabel = Number.isNaN(updatedAt.getTime())
    ? ""
    : `${updatedAt.toLocaleDateString("en-GB")} - ${updatedAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })} بتوقيت المملكة العربية السعودية`;

  const tabs: Array<{ key: TabKey; label: string }> = [
    { key: "overview", label: "نظرة عامة" },
    { key: "steps", label: "الخطوات" },
    { key: "terms", label: "الشروط" },
    { key: "docs", label: "المستندات المطلوبة" },
    { key: "faqs", label: "الأسئلة الشائعة" },
  ];

  return (
    <div>
      {/* رأس البطاقة: مسار التنقل + الاسم + الوسوم + الوصف + زر الطلب */}
      <section className="bg-[#F0F7F4] border-b border-emerald-100">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-8 space-y-4">
              <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                <Link href="/" className="hover:text-[#1B8354]">الرئيسية</Link>
                <span>›</span>
                <Link href="/" className="hover:text-[#1B8354]">دليل الخدمات الإلكترونية</Link>
                <span>›</span>
                <span className="text-slate-700 font-medium">{service.name}</span>
              </div>

              {service.status === "DRAFT" && (
                <div className="px-4 py-2.5 rounded-lg bg-amber-100 border border-amber-300 text-amber-900 text-sm font-extrabold">
                  {ENVIRONMENT_LABELS[service.environment || "TEST"]} — غير مطلقة: كل شيء يعمل هنا بمحاكاة خارجية (هوية وإشعارات ودفع)، والطلبات موسومة بيئتها ولا تختلط بالإنتاج، والخدمة لا تظهر في الدليل العام حتى تُنقل للجودة ثم تُطلق.
                </div>
              )}
              <span className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${ENVIRONMENT_BADGE[service.environment || "TEST"]}`}>
                {ENVIRONMENT_LABELS[service.environment || "TEST"]}
              </span>
              <div className="flex flex-wrap items-start justify-between gap-4">
                <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 leading-snug">
                  {service.name}
                </h1>
                <button
                  onClick={handleRequestService}
                  className="px-6 py-2.5 rounded-md bg-[#1B8354] hover:bg-[#146C43] text-white text-sm font-bold shadow-xs transition shrink-0 cursor-pointer"
                >
                  {service.status === "DRAFT" ? "تجربة الخدمة" : "طلب الخدمة"}
                </button>
              </div>

              {tags.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  {tags.map((tag, idx) => (
                    <span key={idx} className="px-3 py-1 rounded bg-white/90 border border-emerald-200 text-slate-600 text-xs font-medium">
                      {tag}
                    </span>
                  ))}
                </div>
              )}

              <p className="text-sm text-slate-700 leading-relaxed pt-1">{service.description}</p>

              <div className="pt-1">
                {service.slaAgreementUrl ? (
                  <a href={service.slaAgreementUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs text-[#1B8354] font-semibold hover:underline">
                    <span>اتفاقية مستوى الخدمة</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-xs text-[#1B8354] font-semibold">
                    <span>اتفاقية مستوى الخدمة</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </span>
                )}
                {(() => {
                  const envUrl = service.environment === "PRODUCTION" ? service.prodRequestUrlAr : service.testRequestUrlAr;
                  return envUrl ? (
                    <a href={envUrl} target="_blank" rel="noreferrer" className="mr-4 inline-flex items-center gap-1.5 text-xs text-[#1B8354] font-semibold hover:underline">
                      <span>رابط طلب الخدمة — {ENVIRONMENT_LABELS[service.environment || "TEST"]}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  ) : null;
                })()}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* المحتوى الرئيسي يمين + البطاقة الجانبية يسار (RTL) */}
      <section className="max-w-[1360px] mx-auto px-4 sm:px-6 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-8">
            <div className="border-b border-slate-200 flex items-center gap-6 overflow-x-auto">
              {tabs.map((tab) => {
                const active = activeTab === tab.key;
                return (
                  <button
                    key={tab.key}
                    onClick={() => setActiveTab(tab.key)}
                    className={`pb-3.5 text-sm font-semibold whitespace-nowrap border-b-2 transition cursor-pointer ${
                      active ? "border-[#1B8354] text-slate-900" : "border-transparent text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="py-6 text-sm text-slate-700 leading-relaxed">
              {activeTab === "overview" && (
                <div className="space-y-4">
                  <p className="whitespace-pre-line">{service.overview || service.description}</p>
                  {service.processingMechanism && (
                    <div className="p-4 rounded-lg bg-[#F0F7F4] border border-emerald-100">
                      <h3 className="font-bold text-[#1B8354] mb-1.5">آلية معالجة الطلب بعد التقديم</h3>
                      <p className="text-slate-700 text-xs leading-relaxed">{service.processingMechanism}</p>
                    </div>
                  )}
                  {(service.videoUrls?.length || service.userGuideUrlAr || service.userGuideUrlEn) ? (
                    <div className="flex flex-wrap gap-3 text-xs">
                      {service.videoUrls?.map((url, i) => (
                        <a key={i} href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#1B8354] font-semibold">
                          فيديو شرح الخدمة <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      ))}
                      {service.userGuideUrlAr && (
                        <a href={service.userGuideUrlAr} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#1B8354] font-semibold">
                          دليل المستخدم <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                      {service.userGuideUrlEn && (
                        <a href={service.userGuideUrlEn} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[#1B8354] font-semibold">
                          User Guide <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  ) : null}
                </div>
              )}

              {activeTab === "steps" && (
                steps.length === 0 ? (
                  <p className="text-slate-500">لا توجد خطوات معدة لهذه الخدمة.</p>
                ) : (
                  <div className="space-y-3">
                    {steps.map((step, index) => (
                      <div key={index} className="flex items-start gap-3.5 p-4 rounded-lg border border-slate-200 bg-white">
                        <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold shrink-0 bg-[#E6F4EC] text-[#1B8354] border border-emerald-200">
                          {index + 1}
                        </div>
                        <p className="flex-1 text-slate-800">{step.descriptionAr}</p>
                      </div>
                    ))}
                  </div>
                )
              )}

              {activeTab === "terms" && (() => {
                const targetTypes = session?.accountType ? [session.accountType] : service.beneficiaryTypes;
                return (
                  <div className="space-y-5">
                    {targetTypes.map((bType) => {
                      const dynamicLines = buildServiceConditionLines(service.eligibilityRules, generalRules, bType, allServices);
                      if (dynamicLines.length === 0) return null;
                      return (
                        <div key={bType} className="p-4 rounded-xl bg-[#F0F7F4]/80 border border-emerald-200 space-y-2.5">
                          <div className="text-xs font-extrabold text-[#146C43]">
                            شروط الأهلية والتحقق ({BENEFICIARY_LABELS[bType]}):
                          </div>
                          <ul className="space-y-2">
                            {dynamicLines.map((line, i) => (
                              <li key={i} className="flex items-start gap-2 text-sm text-slate-800">
                                <CheckCircle2 className="w-4 h-4 text-[#1B8354] mt-0.5 shrink-0" />
                                <span>{line}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      );
                    })}
                    <TermsDisplay terms={terms} termsFile={service.termsFile} serviceId={service.id} />
                  </div>
                );
              })()}

              {activeTab === "docs" && (
                attachments.length === 0 ? (
                  <p className="text-slate-500">لا توجد مستندات إضافية مطلوبة لهذه الخدمة.</p>
                ) : (
                  <div className="space-y-3">
                    {attachments.map((doc, idx) => (
                      <div key={idx} className="flex items-center gap-2.5 p-3 rounded-lg bg-slate-50 border border-slate-200">
                        <FileText className="w-4 h-4 text-[#1B8354] shrink-0" />
                        <span className="flex-1">{doc.descriptionAr}</span>
                        <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${doc.isRequired ? "bg-[#E6F4EC] text-[#146C43]" : "bg-slate-100 text-slate-500"}`}>
                          {doc.isRequired ? "إلزامي" : "اختياري"}
                        </span>
                      </div>
                    ))}
                  </div>
                )
              )}

              {activeTab === "faqs" && (
                faqs.length === 0 ? (
                  <p className="text-slate-500">لا توجد أسئلة شائعة معدة لهذه الخدمة.</p>
                ) : (
                  <div className="space-y-3">
                    {faqs.map((faq, idx) => (
                      <details key={idx} className="p-4 rounded-lg border border-slate-200 bg-white">
                        <summary className="font-bold text-slate-900 cursor-pointer">{faq.questionAr}</summary>
                        <p className="mt-2 text-slate-700 whitespace-pre-line">{faq.answerAr}</p>
                      </details>
                    ))}
                  </div>
                )
              )}
            </div>
          </div>

          {/* البطاقة الجانبية */}
          <aside className="lg:col-span-4 lg:-mt-28">
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-6 space-y-5">
              <div className="space-y-4">
                <InfoRow icon={<Users className="w-4 h-4 text-[#1B8354]" />} value={targetCustomers} label="العملاء المستهدفون" />
                {service.serviceLanguage && (
                  <InfoRow icon={<Globe className="w-4 h-4 text-[#1B8354]" />} value={service.serviceLanguage} label="لغة الخدمة" />
                )}
                {service.responseTime && (
                  <InfoRow icon={<Zap className="w-4 h-4 text-[#1B8354]" />} value={service.responseTime} label="مدة التجاوب" />
                )}
                {service.fees && (
                  <InfoRow icon={<Coins className="w-4 h-4 text-[#1B8354]" />} value={service.fees} label="رسوم الخدمة" />
                )}
                {service.launchDate && (
                  <InfoRow icon={<Calendar className="w-4 h-4 text-[#1B8354]" />} value={service.launchDate} label="تاريخ إطلاق الخدمة" />
                )}
                <InfoRow icon={<MonitorSmartphone className="w-4 h-4 text-[#1B8354]" />} value={channels.join(" ، ")} label="قنوات تقديم الخدمة" />
              </div>

              <div className="border-t border-slate-100 pt-4 space-y-3 text-xs">
                <ContactRow icon={<HelpCircle className="w-4 h-4 text-[#1B8354]" />} label="الأسئلة الشائعة">
                  <button onClick={() => setActiveTab("faqs")} className="inline-flex items-center gap-1 text-[#1B8354] font-semibold cursor-pointer">
                    {PLATFORM_CONTACT.faqLabel} <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </ContactRow>
                <ContactRow icon={<Phone className="w-4 h-4 text-[#1B8354]" />} label="الهاتف">
                  <a href={`tel:${PLATFORM_CONTACT.phone}`} className="text-[#1B8354] font-semibold">{PLATFORM_CONTACT.phone}</a>
                </ContactRow>
                <ContactRow icon={<MessageCircle className="w-4 h-4 text-[#1B8354]" />} label="واتساب">
                  <span dir="ltr" className="text-[#1B8354] font-semibold">{PLATFORM_CONTACT.whatsapp}</span>
                </ContactRow>
                <ContactRow icon={<AtSign className="w-4 h-4 text-[#1B8354]" />} label="منصة X">
                  <span dir="ltr" className="text-[#1B8354] font-semibold">{PLATFORM_CONTACT.xAccount}</span>
                </ContactRow>
                <ContactRow icon={<Mail className="w-4 h-4 text-[#1B8354]" />} label="البريد الإلكتروني">
                  <a href={`mailto:${PLATFORM_CONTACT.email}`} dir="ltr" className="text-[#1B8354] font-semibold">{PLATFORM_CONTACT.email}</a>
                </ContactRow>
              </div>

              <div className="border-t border-slate-100 pt-4">
                <div className="text-xs font-bold text-slate-900 mb-2.5">تطبيقات الجوال</div>
                <div className="flex flex-wrap gap-2" dir="ltr">
                  <span className="px-3 py-1.5 rounded-md bg-slate-900 text-white text-[11px] font-semibold">GET IT ON Google Play</span>
                  <span className="px-3 py-1.5 rounded-md bg-slate-900 text-white text-[11px] font-semibold">Download on the App Store</span>
                  <span className="px-3 py-1.5 rounded-md bg-slate-900 text-white text-[11px] font-semibold">EXPLORE IT ON AppGallery</span>
                </div>
              </div>
            </div>
          </aside>
        </div>
      </section>

      {/* التقييمات + آخر تحديث + هل كانت الصفحة مفيدة؟ */}
      <section className="border-t border-slate-200">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-6 space-y-4">
          <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
            <Star className="w-4 h-4 text-[#1B8354]" />
            <span>لا يوجد تقييمات على الخدمة</span>
          </div>
          {updatedLabel && (
            <p className="text-xs text-slate-500">تاريخ آخر تحديث: {updatedLabel}</p>
          )}
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm font-semibold text-slate-800">هل كانت الصفحة مفيدة؟</span>
            <button
              onClick={() => setHelpful(true)}
              className={`px-5 py-1.5 rounded-md text-sm font-bold transition cursor-pointer ${helpful === true ? "bg-[#146C43] text-white" : "bg-[#1B8354] hover:bg-[#146C43] text-white"}`}
            >
              نعم
            </button>
            <button
              onClick={() => setHelpful(false)}
              className={`px-5 py-1.5 rounded-md text-sm font-bold transition cursor-pointer ${helpful === false ? "bg-[#146C43] text-white" : "bg-[#1B8354] hover:bg-[#146C43] text-white"}`}
            >
              لا
            </button>
            {helpful !== null && (
              <span className="text-xs text-slate-500">شكرًا، تم تسجيل رأيك.</span>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

function InfoRow({ icon, value, label }: { icon: React.ReactNode; value: string; label: string }) {
  return (
    <div className="flex items-start gap-3">
      <div className="w-8 h-8 rounded-lg bg-[#F0F7F4] flex items-center justify-center shrink-0 mt-0.5">{icon}</div>
      <div className="leading-snug">
        <div className="text-sm font-bold text-slate-900">{value}</div>
        <div className="text-xs text-slate-500">{label}</div>
      </div>
    </div>
  );
}

function ContactRow({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <div className="w-8 h-8 rounded-lg bg-[#F0F7F4] flex items-center justify-center shrink-0 mt-0.5">{icon}</div>
      <div className="leading-snug">
        <div className="text-sm font-bold text-slate-900">{label}</div>
        <div>{children}</div>
      </div>
    </div>
  );
}
