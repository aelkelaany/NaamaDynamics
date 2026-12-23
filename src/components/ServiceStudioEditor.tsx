"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Save,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  FileText,
  Layers,
  GitBranch,
  Cpu,
  UserCheck,
  CheckCircle2,
  ExternalLink,
  Copy,
  Database,
  Plug,
  Sparkles,
  History,
} from "lucide-react";
import type {
  BeneficiaryType,
  BusinessRule,
  FieldType,
  FormField,
  FormSection,
  FormStep,
  ParsedService,
  ServiceAttachmentItem,
  ServiceEligibilityConfig,
  ServiceFaqItem,
  ServiceStepItem,
  ServiceTermItem,
  WorkflowStepDef,
} from "@/lib/types";
import { ALL_BENEFICIARY_TYPES, BENEFICIARY_LABELS } from "@/lib/types";
import { TEXT_VALIDATION_PRESETS } from "@/lib/validation-presets";
import { isForwardWorkflowStage } from "@/lib/workflow-utils";
import { isBuiltInWizardStepTitle } from "@/lib/procedure-link";
import { CopyFormModal } from "./CopyFormModal";
import { AdvancedRulesEditor } from "./AdvancedRulesEditor";
import { ServiceEligibilityEditor } from "./ServiceEligibilityEditor";
import { readAdminSession } from "./AdminAuthGate";
import EndorsementLetter from "./EndorsementLetter";
import { DEFAULT_LETTER_TEMPLATE, LETTER_VARIABLES, normalizeLetterTemplate, type LetterTemplateSettings } from "@/lib/letter-template";
import { ServicePreviewModal } from "./ServicePreviewModal";
import { DEFAULT_SCHEDULING, normalizeScheduling, type SchedulingConfig } from "@/lib/scheduling";

interface OutputConfigItem { id: string; name: string; type: string; stageCode: string; numberPrefix: string; serialDigits: number; validityDays: number; notifyBeforeDays: number; title: string; body: string; signatoryTitle: string; }

interface ConnectorOption {
  id: string;
  name: string;
  endpointPath: string;
  httpMethod: string;
  requestTemplate: string;
  responseMapping: Array<{ sourcePath: string; targetKey: string; label: string }>;
}

const LOOKUP_OPTIONS = [
  { value: "regions", label: "المناطق الإدارية (Regions)" },
  { value: "governorates", label: "المحافظات (مرتبطة بالمنطقة)" },
  { value: "branches", label: "فروع ومواقع الوزارة" },
  { value: "activities", label: "الأنشطة الزراعية والمائية" },
];

const uid = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 8)}`;

const DEFAULT_FORM_SCHEMA: FormStep[] = [
  {
    id: uid("step"),
    title: "بيانات الطلب",
    sections: [
      {
        id: uid("sec"),
        title: "البيانات الأساسية",
        description: "أدخل البيانات الأساسية المطلوبة لتنفيذ الخدمة.",
        fields: [
          {
            id: uid("fld"),
            key: "region",
            label: "المنطقة",
            type: "dynamic_select",
            dynamicSourceType: "LOOKUP",
            lookupCategory: "regions",
            required: true,
            colSpan: 1,
          },
          {
            id: uid("fld"),
            key: "governorate",
            label: "المحافظة",
            type: "dynamic_select",
            dynamicSourceType: "LOOKUP",
            lookupCategory: "governorates",
            dependsOnFieldKey: "region",
            required: true,
            colSpan: 1,
          },
        ],
      },
    ],
  },
];

const DEFAULT_WORKFLOW: WorkflowStepDef[] = [
  {
    id: uid("wf"),
    name: "مراجعة وتدقيق الطلب",
    type: "HUMAN",
    assignedRole: "مدقق الطلبات",
    description: "مراجعة بيانات الطلب والمرفقات المدخلة من المستفيد.",
    allowReturn: true,
  },
];


// حقول إعداد بطاقة الخدمة (وثيقة إضافة خدمة جديدة)
interface ServiceSetupState {
  nameEn: string;
  parentServiceId: string;
  sectorName: string;
  classification: string;
  descriptionEn: string;
  overviewEn: string;
  responseTime: string;
  slaAgreementUrl: string;
  launchDate: string;
  tagsEnText: string;
  serviceLanguage: string;
  beneficiarySubTypes: string;
  videoUrlsText: string;
  userGuideUrlAr: string;
  userGuideUrlEn: string;
  prodRequestUrlAr: string;
  prodRequestUrlEn: string;
  prodPublished: boolean;
  testRequestUrlAr: string;
  testRequestUrlEn: string;
  testPublishDate: string;
  testPublished: boolean;
  isActive: boolean;
  isBeta: boolean;
  isCustom: boolean;
  isLicensing: boolean;
  isSeasonal: boolean;
  isExternal: boolean;
  isNaamaApp: boolean;
  isMobileOnly: boolean;
  isSeparateApp: boolean;
  isTawakkalna: boolean;
  isWhatsapp: boolean;
}

const DEFAULT_SETUP: ServiceSetupState = {
  nameEn: "",
  parentServiceId: "",
  sectorName: "",
  classification: "",
  descriptionEn: "",
  overviewEn: "",
  responseTime: "فوري",
  slaAgreementUrl: "",
  launchDate: "",
  tagsEnText: "",
  serviceLanguage: "",
  beneficiarySubTypes: "",
  videoUrlsText: "",
  userGuideUrlAr: "",
  userGuideUrlEn: "",
  prodRequestUrlAr: "",
  prodRequestUrlEn: "",
  prodPublished: false,
  testRequestUrlAr: "",
  testRequestUrlEn: "",
  testPublishDate: "",
  testPublished: false,
  isActive: true,
  isBeta: false,
  isCustom: false,
  isLicensing: false,
  isSeasonal: false,
  isExternal: false,
  isNaamaApp: false,
  isMobileOnly: false,
  isSeparateApp: false,
  isTawakkalna: false,
  isWhatsapp: false,
};

const SERVICE_PROPERTY_FIELDS: Array<{ key: keyof ServiceSetupState; label: string }> = [
  { key: "isBeta", label: "نسخة تجريبية" },
  { key: "isCustom", label: "مخصصة" },
  { key: "isLicensing", label: "تراخيص" },
  { key: "isSeasonal", label: "موسمية" },
  { key: "isExternal", label: "خارجي" },
  { key: "isNaamaApp", label: "تطبيق نما" },
  { key: "isMobileOnly", label: "جوال فقط" },
  { key: "isSeparateApp", label: "تطبيق منفصل" },
  { key: "isTawakkalna", label: "توكلنا" },
  { key: "isWhatsapp", label: "واتساب" },
];

export function ServiceStudioEditor({ serviceId }: { serviceId?: string }) {
  const router = useRouter();
  const [activeServiceId, setActiveServiceId] = useState<string | undefined>(serviceId);
  const isEdit = Boolean(activeServiceId);

  const [activeTab, setActiveTab] = useState<"card" | "form" | "rules" | "workflow">("card");
  useEffect(() => {
    const tab = new URLSearchParams(window.location.search).get("tab");
    if (tab === "form" || tab === "rules" || tab === "workflow" || tab === "card") setActiveTab(tab);
  }, []);
  const [connectors, setConnectors] = useState<ConnectorOption[]>([]);
  const [systems, setSystems] = useState<
    Array<{
      id: string;
      code: string;
      nameAr: string;
      subGroups: Array<{ id: string; code: string; nameAr: string }>;
    }>
  >([]);
  const [stateWorkflows, setStateWorkflows] = useState<
    Array<{
      id: string;
      code: string;
      nameAr: string;
      description?: string;
      isDefault: boolean;
      stages: Array<{
        id: string;
        order: number;
        code: string;
        nameAr: string;
        actorType: string;
        isStart: boolean;
        isEnd: boolean;
        transitions: Array<{
          id: string;
          actionCode: string;
          actionNameAr: string;
          actionColor: string;
          toStageNameAr: string;
          toStageCode: string;
          requiresComment: boolean;
        }>;
        actors: Array<{ id: string; group: { id: string; nameAr: string } }>;
      }>;
    }>
  >([]);
  const [lookupTables, setLookupTables] = useState<
    Array<{ code: string; name: string; parentTableCode?: string | null }>
  >(LOOKUP_OPTIONS.map((o) => ({ code: o.value, name: o.label })));
  const [loading, setLoading] = useState(Boolean(serviceId));
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [copyModalOpen, setCopyModalOpen] = useState(false);

  // Service Card State
  const [name, setName] = useState("");
  const [code, setCode] = useState(`SRV-${Math.floor(1000 + Math.random() * 9000)}`);
  const [systemId, setSystemId] = useState<string>("");
  const [subGroupId, setSubGroupId] = useState<string>("");
  const [workflowId, setWorkflowId] = useState<string>("");
  const [description, setDescription] = useState("");
  const [overview, setOverview] = useState("");
  const [processingMechanism, setProcessingMechanism] = useState(
    "بعد تقديم الطلب عبر منصة نما، يتم مراجعته آلياً وإدارياً وفق مسار العمل المعتمد وإشعار المستفيد."
  );
  const [beneficiaryTypes, setBeneficiaryTypes] = useState<BeneficiaryType[]>([
    "INDIVIDUAL",
    "BUSINESS",
  ]);
  const [tagsText, setTagsText] = useState("خدمات إلكترونية, قطاع الزراعة");
  const [slaDuration, setSlaDuration] = useState("3-5 أيام");
  const [fees, setFees] = useState("مجاناً");
  const [issueCertificate, setIssueCertificate] = useState(true);
  const [letterTemplate, setLetterTemplate] = useState<LetterTemplateSettings>(DEFAULT_LETTER_TEMPLATE);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [outputs, setOutputs] = useState<OutputConfigItem[]>([]);
  const [scheduling, setScheduling] = useState<SchedulingConfig>(DEFAULT_SCHEDULING);
  const [status, setStatus] = useState<"PUBLISHED" | "DRAFT">("DRAFT");
  const [setup, setSetup] = useState<ServiceSetupState>(DEFAULT_SETUP);
  const setSetupField = <K extends keyof ServiceSetupState>(key: K, value: ServiceSetupState[K]) =>
    setSetup((prev) => ({ ...prev, [key]: value }));
  const [parentServices, setParentServices] = useState<Array<{ id: string; name: string; code: string }>>([]);
  const [termsDetails, setTermsDetails] = useState<ServiceTermItem[]>([
    { descriptionAr: "أتعهد بصحة جميع البيانات والمستندات المدخلة في هذا الطلب.", descriptionEn: "", sortOrder: 1, link: "", isActive: true },
    { descriptionAr: "الالتزام بكافة الأنظمة واللوائح المعمول بها في الوزارة.", descriptionEn: "", sortOrder: 2, link: "", isActive: true },
  ]);
  const [attachments, setAttachments] = useState<ServiceAttachmentItem[]>([
    { descriptionAr: "صورة الهوية الوطنية أو السجل التجاري ساري المفعول", descriptionEn: "", sortOrder: 1, isActive: true, isRequired: true },
  ]);
  const [termsFile, setTermsFile] = useState<{ fileName: string; mimeType: string; size: number } | null>(null);
  const [pendingTermsFile, setPendingTermsFile] = useState<File | null>(null);
  const [removeTermsFile, setRemoveTermsFile] = useState(false);
  const [serviceSteps, setServiceSteps] = useState<ServiceStepItem[]>([]);
  const [faqs, setFaqs] = useState<ServiceFaqItem[]>([]);

  // Dynamic Form Schema & Advanced Business Rules State
  const [formSchema, setFormSchema] = useState<FormStep[]>(DEFAULT_FORM_SCHEMA);
  const [businessRules, setBusinessRules] = useState<BusinessRule[]>([]);
  const [eligibilityRules, setEligibilityRules] = useState<ServiceEligibilityConfig>({
    generalRules: [],
  });
  const [formUsage, setFormUsage] = useState<{
    totalRequests: number;
    fieldCounts: Record<string, number>;
    sectionCounts: Record<string, number>;
  }>({ totalRequests: 0, fieldCounts: {}, sectionCounts: {} });
  const [deleteBlockedNotice, setDeleteBlockedNotice] = useState<string | null>(null);

  // Dynamic Sequential Workflow State
  const [workflowSteps, setWorkflowSteps] = useState<WorkflowStepDef[]>(DEFAULT_WORKFLOW);

  useEffect(() => {
    fetch("/api/connectors")
      .then((r) => r.json())
      .then((data) => setConnectors(data as ConnectorOption[]))
      .catch(() => {});

    fetch("/api/services")
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setParentServices(data.map((x: ParsedService) => ({ id: x.id, name: x.name, code: x.code })));
        }
      })
      .catch(() => {});

    fetch("/api/systems")
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data)) setSystems(data);
      })
      .catch(() => {});

    fetch("/api/workflows")
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data?.workflows)) {
          setStateWorkflows(data.workflows);
          if (!serviceId) {
            const def =
              data.workflows.find((w: { isDefault: boolean }) => w.isDefault) ||
              data.workflows[0];
            if (def) setWorkflowId(def.id);
          }
        }
      })
      .catch(() => {});

    if (!serviceId && typeof window !== "undefined") {
      const qs = new URLSearchParams(window.location.search);
      if (qs.get("systemId")) setSystemId(qs.get("systemId") || "");
      if (qs.get("subGroupId")) setSubGroupId(qs.get("subGroupId") || "");
    }

    if (serviceId) {
      fetch(`/api/services/${serviceId}/form-usage`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((usage) => {
          if (usage && usage.fieldCounts) {
            setFormUsage(usage);
          }
        })
        .catch(() => {});

      fetch(`/api/services/${serviceId}`)
        .then((r) => r.json())
        .then((s: ParsedService) => {
          setName(s.name);
          setCode(s.code);
          setSystemId(s.systemId || "");
          setSubGroupId(s.subGroupId || "");
          setWorkflowId(s.workflowId || "");
          setDescription(s.description);
          setOverview(s.overview);
          setProcessingMechanism(s.processingMechanism);
          setBeneficiaryTypes(s.beneficiaryTypes);
          setTagsText(s.tags.join(", "));
          setSlaDuration(s.slaDuration);
          setFees(s.fees);
          setIssueCertificate(s.issueCertificate ?? true);
          setLetterTemplate(normalizeLetterTemplate(s.letterTemplate));
          setOutputs(Array.isArray((s as unknown as { outputs?: OutputConfigItem[] }).outputs) ? (s as unknown as { outputs: OutputConfigItem[] }).outputs : []);
          setScheduling(normalizeScheduling((s as unknown as { scheduling?: unknown }).scheduling));
          setStatus(s.status);
          setTermsDetails(
            s.termsDetails && s.termsDetails.length > 0
              ? s.termsDetails
              : s.terms.map((t, i) => ({ descriptionAr: t, descriptionEn: "", sortOrder: i + 1, link: "", isActive: true }))
          );
          setAttachments(
            s.attachments && s.attachments.length > 0
              ? s.attachments
              : s.requiredDocs.map((d, i) => ({ descriptionAr: d, descriptionEn: "", sortOrder: i + 1, isActive: true, isRequired: true }))
          );
          setTermsFile(s.termsFile ?? null);
          setServiceSteps(s.serviceSteps || []);
          setFaqs(s.faqs || []);
          setSetup({
            nameEn: s.nameEn || "",
            parentServiceId: s.parentServiceId || "",
            sectorName: s.sectorName || "",
            classification: s.classification || "",
            descriptionEn: s.descriptionEn || "",
            overviewEn: s.overviewEn || "",
            responseTime: s.responseTime || "",
            slaAgreementUrl: s.slaAgreementUrl || "",
            launchDate: s.launchDate || "",
            tagsEnText: (s.tagsEn || []).join(", "),
            serviceLanguage: s.serviceLanguage || "",
            beneficiarySubTypes: s.beneficiarySubTypes || "",
            videoUrlsText: (s.videoUrls || []).join("\n"),
            userGuideUrlAr: s.userGuideUrlAr || "",
            userGuideUrlEn: s.userGuideUrlEn || "",
            prodRequestUrlAr: s.prodRequestUrlAr || "",
            prodRequestUrlEn: s.prodRequestUrlEn || "",
            prodPublished: s.prodPublished ?? false,
            testRequestUrlAr: s.testRequestUrlAr || "",
            testRequestUrlEn: s.testRequestUrlEn || "",
            testPublishDate: s.testPublishDate || "",
            testPublished: s.testPublished ?? false,
            isActive: s.isActive ?? true,
            isBeta: s.isBeta ?? false,
            isCustom: s.isCustom ?? false,
            isLicensing: s.isLicensing ?? false,
            isSeasonal: s.isSeasonal ?? false,
            isExternal: s.isExternal ?? false,
            isNaamaApp: s.isNaamaApp ?? false,
            isMobileOnly: s.isMobileOnly ?? false,
            isSeparateApp: s.isSeparateApp ?? false,
            isTawakkalna: s.isTawakkalna ?? false,
            isWhatsapp: s.isWhatsapp ?? false,
          });
          setFormSchema(s.formSchema.length > 0 ? s.formSchema : DEFAULT_FORM_SCHEMA);
          setBusinessRules(Array.isArray(s.businessRules) ? s.businessRules : []);
          setEligibilityRules(s.eligibilityRules || { generalRules: [] });
          setWorkflowSteps(s.workflowSteps.length > 0 ? s.workflowSteps : DEFAULT_WORKFLOW);
        })
        .finally(() => setLoading(false));
    }
  }, [serviceId]);

  useEffect(() => {
    const url = systemId
      ? `/api/lookups?systemId=${encodeURIComponent(systemId)}&includeGeneral=true`
      : "/api/lookups";
    fetch(url)
      .then((r) => r.json())
      .then((data: { tables?: Array<{ code: string; name: string; parentTableCode?: string | null }> }) => {
        if (data.tables && data.tables.length > 0) {
          setLookupTables(data.tables);
        }
      })
      .catch(() => {});
  }, [systemId]);

  const toggleBeneficiary = (type: BeneficiaryType) => {
    setBeneficiaryTypes((prev) =>
      prev.includes(type) ? prev.filter((x) => x !== type) : [...prev, type]
    );
  };

  // Collect all dynamic field keys for cascading dependencies & WSO2 templates
  const allFieldKeys = formSchema.flatMap((st) =>
    st.sections.flatMap((sec) => sec.fields.map((f) => ({ key: f.key, label: f.label })))
  );

  // ---- Form Builder Helpers ----
  const addFormStep = () => {
    setFormSchema((prev) => [
      ...prev,
      {
        id: uid("step"),
        title: `خطوة ${prev.length + 1}`,
        sections: [
          {
            id: uid("sec"),
            title: "قسم جديد",
            description: "وصف مختصر لهذا القسم",
            fields: [],
          },
        ],
      },
    ]);
  };

  const moveFormStep = (stepIdx: number, dir: -1 | 1) => {
    const target = stepIdx + dir;
    if (target < 0 || target >= formSchema.length) return;
    setFormSchema((prev) => {
      const copy = [...prev];
      const [item] = copy.splice(stepIdx, 1);
      copy.splice(target, 0, item);
      return copy;
    });
  };

  const getFieldUsageCount = (key: string): number =>
    formUsage.fieldCounts[key] || 0;

  const getSectionUsageCount = (sec: FormSection): number => {
    const secCnt = formUsage.sectionCounts[sec.id] || 0;
    const maxField = sec.fields.reduce(
      (max, f) => Math.max(max, getFieldUsageCount(f.key)),
      0
    );
    return Math.max(secCnt, maxField);
  };

  const getStepUsageCount = (step: FormStep): number =>
    step.sections.reduce(
      (max, sec) => Math.max(max, getSectionUsageCount(sec)),
      0
    );

  const toggleStepActive = (stepIdx: number) => {
    setFormSchema((prev) =>
      prev.map((st, i) =>
        i === stepIdx ? { ...st, isActive: st.isActive === false } : st
      )
    );
  };

  const removeFormStep = (stepIdx: number) => {
    const step = formSchema[stepIdx];
    if (!step) return;
    const usedCount = getStepUsageCount(step);
    if (usedCount > 0) {
      setDeleteBlockedNotice(
        `لا يمكن حذف خطوة الـ Wizard «${step.title}» لوجود بيانات مدخلة عليها في ${usedCount} طلب سابق. يمكنك فقط تحويل حالتها إلى «غير نشط» (Inactive).`
      );
      return;
    }
    setDeleteBlockedNotice(null);
    setFormSchema((prev) => prev.filter((_, i) => i !== stepIdx));
  };

  const updateStepTitle = (stepIdx: number, title: string) => {
    if (isBuiltInWizardStepTitle(title)) {
      setDeleteBlockedNotice(
        `الخطوة «${title.trim()}» خطوة جاهزة تضيفها المنصة تلقائيًا في معالج التقديم، فلا تُنشأ هنا حتى لا تتكرر.`
      );
      return;
    }
    setFormSchema((prev) => prev.map((st, i) => (i === stepIdx ? { ...st, title } : st)));
  };

  const addSection = (stepIdx: number) => {
    const newSec: FormSection = {
      id: uid("sec"),
      title: "قسم بيانات جديد",
      description: "",
      isActive: true,
      fields: [],
    };
    setFormSchema((prev) =>
      prev.map((st, i) => (i === stepIdx ? { ...st, sections: [...st.sections, newSec] } : st))
    );
  };

  const updateSection = (stepIdx: number, secIdx: number, patch: Partial<FormSection>) => {
    setFormSchema((prev) =>
      prev.map((st, i) =>
        i === stepIdx
          ? {
              ...st,
              sections: st.sections.map((sec, j) => (j === secIdx ? { ...sec, ...patch } : sec)),
            }
          : st
      )
    );
  };

  const removeSection = (stepIdx: number, secIdx: number) => {
    const sec = formSchema[stepIdx]?.sections[secIdx];
    if (!sec) return;
    const usedCount = getSectionUsageCount(sec);
    if (usedCount > 0) {
      setDeleteBlockedNotice(
        `لا يمكن حذف القسم «${sec.title}» لوجود بيانات مدخلة عليه في ${usedCount} طلب سابق. يمكنك فقط تحويل حالته إلى «غير نشط» (Inactive).`
      );
      return;
    }
    setDeleteBlockedNotice(null);
    setFormSchema((prev) =>
      prev.map((st, i) =>
        i === stepIdx ? { ...st, sections: st.sections.filter((_, j) => j !== secIdx) } : st
      )
    );
  };

  const addField = (stepIdx: number, secIdx: number) => {
    const newField: FormField = {
      id: uid("fld"),
      key: `field_${Math.floor(100 + Math.random() * 899)}`,
      label: "حقل جديد",
      type: "text",
      required: true,
      isActive: true,
      placeholder: "",
      colSpan: 1,
    };
    setFormSchema((prev) =>
      prev.map((st, i) =>
        i === stepIdx
          ? {
              ...st,
              sections: st.sections.map((sec, j) =>
                j === secIdx ? { ...sec, fields: [...sec.fields, newField] } : sec
              ),
            }
          : st
      )
    );
  };

  const updateField = (
    stepIdx: number,
    secIdx: number,
    fldIdx: number,
    patch: Partial<FormField>
  ) => {
    setFormSchema((prev) =>
      prev.map((st, i) =>
        i === stepIdx
          ? {
              ...st,
              sections: st.sections.map((sec, j) =>
                j === secIdx
                  ? {
                      ...sec,
                      fields: sec.fields.map((f, k) => (k === fldIdx ? { ...f, ...patch } : f)),
                    }
                  : sec
              ),
            }
          : st
      )
    );
  };

  const moveField = (stepIdx: number, secIdx: number, fldIdx: number, dir: -1 | 1) => {
    setFormSchema((prev) =>
      prev.map((st, i) => {
        if (i !== stepIdx) return st;
        return {
          ...st,
          sections: st.sections.map((sec, j) => {
            if (j !== secIdx) return sec;
            const target = fldIdx + dir;
            if (target < 0 || target >= sec.fields.length) return sec;
            const copy = [...sec.fields];
            const [item] = copy.splice(fldIdx, 1);
            copy.splice(target, 0, item);
            return { ...sec, fields: copy };
          }),
        };
      })
    );
  };

  const removeField = (stepIdx: number, secIdx: number, fldIdx: number) => {
    const fld = formSchema[stepIdx]?.sections[secIdx]?.fields[fldIdx];
    if (!fld) return;
    const usedCount = getFieldUsageCount(fld.key);
    if (usedCount > 0) {
      setDeleteBlockedNotice(
        `لا يمكن حذف الحقل «${fld.label}» لوجود بيانات مدخلة عليه في ${usedCount} طلب سابق. يمكنك فقط تحويل حالته إلى «غير نشط» (Inactive).`
      );
      return;
    }
    setDeleteBlockedNotice(null);
    setFormSchema((prev) =>
      prev.map((st, i) =>
        i === stepIdx
          ? {
              ...st,
              sections: st.sections.map((sec, j) =>
                j === secIdx ? { ...sec, fields: sec.fields.filter((_, k) => k !== fldIdx) } : sec
              ),
            }
          : st
      )
    );
  };

  const handleCopyFormApply = (copiedSteps: FormStep[], mode: "REPLACE" | "APPEND") => {
    setFormSchema((prev) => (mode === "REPLACE" ? copiedSteps : [...prev, ...copiedSteps]));
  };

  // ---- Workflow Builder Helpers ----
  const addHumanStep = () => {
    setWorkflowSteps((prev) => [
      ...prev,
      {
        id: uid("wf"),
        name: `خطوة مراجعة ${prev.length + 1}`,
        type: "HUMAN",
        assignedRole: "مدير الإدارة المختصة",
        description: "مراجعة الطلب واتخاذ قرار (موافقة / رفض / إرجاع للتعديل).",
        allowReturn: true,
      },
    ]);
  };

  const addWso2Step = () => {
    const first = connectors[0];
    setWorkflowSteps((prev) => [
      ...prev,
      {
        id: uid("wf"),
        name: first ? first.name : "تكامل خارجي عبر WSO2",
        type: "WSO2",
        connectorId: first?.id,
        connectorName: first?.name,
        endpointPath: first?.endpointPath || "/api/mock-wso2/cr-verify",
        httpMethod: first?.httpMethod || "POST",
        requestTemplate:
          first?.requestTemplate ||
          '{\n  "nationalId": "{{applicant.nationalId}}",\n  "requestNumber": "{{request.requestNumber}}"\n}',
        responseMapping: first?.responseMapping || [],
      },
    ]);
  };

  const moveWorkflowStep = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= workflowSteps.length) return;
    const copy = [...workflowSteps];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    setWorkflowSteps(copy);
  };

  const updateWorkflowStep = (idx: number, patch: Partial<WorkflowStepDef>) => {
    setWorkflowSteps((prev) => prev.map((w, i) => (i === idx ? { ...w, ...patch } : w)));
  };

  const removeWorkflowStep = (idx: number) => {
    setWorkflowSteps((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSave = async (nextTab?: "card" | "form" | "rules" | "workflow") => {
    if (!name.trim()) {
      alert("يرجى إدخال اسم الخدمة أولاً.");
      setActiveTab("card");
      return;
    }
    if (beneficiaryTypes.length === 0) {
      alert("يرجى اختيار فئة مستفيد واحدة على الأقل.");
      setActiveTab("card");
      return;
    }

    setSaving(true);
    setSavedNotice(null);
    try {
      const payload = {
        name: name.trim(),
        code: code.trim(),
        description: description.trim() || name.trim(),
        overview: overview.trim() || description.trim() || name.trim(),
        processingMechanism,
        beneficiaryTypes,
        tags: tagsText
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        slaDuration,
        fees,
        issueCertificate,
        letterTemplate,
        outputs,
        scheduling,
        status,
        nameEn: setup.nameEn.trim(),
        parentServiceId: setup.parentServiceId,
        sectorName: setup.sectorName.trim(),
        classification: setup.classification.trim(),
        descriptionEn: setup.descriptionEn.trim(),
        overviewEn: setup.overviewEn.trim(),
        responseTime: setup.responseTime.trim(),
        slaAgreementUrl: setup.slaAgreementUrl.trim(),
        launchDate: setup.launchDate.trim(),
        tagsEn: setup.tagsEnText.split(",").map((t) => t.trim()).filter(Boolean),
        serviceLanguage: setup.serviceLanguage.trim(),
        beneficiarySubTypes: setup.beneficiarySubTypes.trim(),
        videoUrls: setup.videoUrlsText.split("\n").map((t) => t.trim()).filter(Boolean),
        userGuideUrlAr: setup.userGuideUrlAr.trim(),
        userGuideUrlEn: setup.userGuideUrlEn.trim(),
        prodRequestUrlAr: setup.prodRequestUrlAr.trim(),
        prodRequestUrlEn: setup.prodRequestUrlEn.trim(),
        prodPublished: setup.prodPublished,
        testRequestUrlAr: setup.testRequestUrlAr.trim(),
        testRequestUrlEn: setup.testRequestUrlEn.trim(),
        testPublishDate: setup.testPublishDate.trim(),
        testPublished: setup.testPublished,
        isActive: setup.isActive,
        isBeta: setup.isBeta,
        isCustom: setup.isCustom,
        isLicensing: setup.isLicensing,
        isSeasonal: setup.isSeasonal,
        isExternal: setup.isExternal,
        isNaamaApp: setup.isNaamaApp,
        isMobileOnly: setup.isMobileOnly,
        isSeparateApp: setup.isSeparateApp,
        isTawakkalna: setup.isTawakkalna,
        isWhatsapp: setup.isWhatsapp,
        termsDetails: termsDetails.filter((t) => t.descriptionAr.trim() || t.descriptionEn.trim()),
        attachments: attachments.filter((a) => a.descriptionAr.trim() || a.descriptionEn.trim()),
        serviceSteps: serviceSteps.filter((x) => x.descriptionAr.trim() || x.descriptionEn.trim()),
        faqs: faqs.filter((f) => f.questionAr.trim() || f.questionEn.trim()),
        formSchema,
        businessRules,
        eligibilityRules,
        workflowSteps,
        systemId: systemId || null,
        subGroupId: subGroupId || null,
        workflowId: workflowId || null,
        actorName: readAdminSession()?.displayName || "محمد عبدالرحيم علوان",
        actorEmail: "melwan@mewa.gov.sa",
      };

      const res = await fetch(
        isEdit ? `/api/services/${activeServiceId}` : "/api/services",
        {
          method: isEdit ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );

      if (!res.ok) {
        const err = await res.json();
        alert(err.error || "تعذر حفظ الخدمة");
        return;
      }

      const saved = (await res.json()) as ParsedService;
      // ملف الشروط والأحكام: يُرفع/يُحذف بعد حفظ الخدمة ليُربط بمعرفها
      if (pendingTermsFile) {
        const fd = new FormData();
        fd.append("file", pendingTermsFile);
        const up = await fetch(`/api/services/${saved.id}/terms-file`, { method: "POST", body: fd });
        if (up.ok) {
          const data = await up.json();
          setTermsFile(data.termsFile);
          setPendingTermsFile(null);
          setRemoveTermsFile(false);
        } else {
          const err = await up.json().catch(() => ({}));
          alert(err.error || "حُفظت الخدمة لكن تعذر رفع ملف الشروط والأحكام");
        }
      } else if (removeTermsFile) {
        const del = await fetch(`/api/services/${saved.id}/terms-file`, { method: "DELETE" });
        if (del.ok) { setTermsFile(null); setRemoveTermsFile(false); }
      }
      setActiveServiceId(saved.id);
      setCode(saved.code);
      setSavedNotice(saved.id);

      if (!isEdit) {
        router.replace(`/admin/services/${saved.id}`);
      }

      if (nextTab) {
        setActiveTab(nextTab);
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-[1360px] mx-auto px-6 py-16">
        <div className="h-64 bg-slate-100 rounded-xl animate-pulse" />
      </div>
    );
  }

  return (
    <div>
      {previewOpen && (
        <ServicePreviewModal
          onClose={() => setPreviewOpen(false)}
          draft={{
            name, code, description, overview, processingMechanism, fees,
            responseTime: setup.responseTime, serviceLanguage: setup.serviceLanguage,
            tags: tagsText.split(",").map((t) => t.trim()).filter(Boolean),
            terms: termsDetails, serviceSteps, attachments, faqs, formSchema,
          }}
        />
      )}
      {/* Sticky Editor Top Bar */}
      <section className="bg-[#182A36] text-white border-b border-slate-700">
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="text-xs text-slate-300 flex items-center gap-1.5 mb-1">
              <Link href="/admin" className="hover:text-white">
                استوديو الأدمن
              </Link>
              <span>›</span>
              <span className="text-emerald-300">
                {isEdit ? "تعديل تصميم الخدمة" : "إنشاء خدمة ديناميكية جديدة"}
              </span>
            </div>
            <h1 className="text-xl font-extrabold">
              {name.trim() || "خدمة إلكترونية ديناميكية جديدة"}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {(savedNotice || activeServiceId) && (
              <>
                <Link
                  href={`/admin/audit-logs?entityId=${savedNotice || activeServiceId}`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-emerald-200 text-xs font-semibold transition"
                >
                  <History className="w-3.5 h-3.5" />
                  سجل التعديلات
                </Link>
                <Link
                  href={`/services/${savedNotice || activeServiceId}`}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  معاينة في بوابة نما
                </Link>
              </>
            )}
            {(savedNotice || activeServiceId) && status !== "PUBLISHED" && (
              <Link
                href={`/admin/services/${savedNotice || activeServiceId}/launch`}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-emerald-300 text-emerald-200 text-xs font-semibold hover:bg-white/10 transition"
              >
                الانتقال لشاشة الإطلاق
              </Link>
            )}
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-semibold transition"
            >
              معاينة كمستفيد قبل الحفظ
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSave()}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#1B8354] hover:bg-[#146C43] text-white text-xs font-bold shadow-xs transition cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {saving ? "جاري الحفظ..." : isEdit ? "حفظ التعديلات" : "حفظ كمسودة"}
            </button>
          </div>
        </div>

        {/* Builder Tabs */}
        <div className="max-w-[1360px] mx-auto px-4 sm:px-6 flex items-center gap-2 overflow-x-auto">
          {[
            { key: "card", label: "1. بطاقة الخدمة والشروط", icon: FileText },
            {
              key: "form",
              label: `2. مصمم النموذج والـ Wizard (${formSchema.length} خطوات)`,
              icon: Layers,
            },
            {
              key: "rules",
              label: `3. المحرر المتقدم - قواعد الأعمال (${businessRules.length})`,
              icon: Sparkles,
            },
            {
              key: "workflow",
              label: `4. مسار العمل وتكامل WSO2`,
              icon: GitBranch,
            },
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setActiveTab(t.key as typeof activeTab)}
                className={`px-4 py-3 text-xs font-bold flex items-center gap-2 border-b-2 whitespace-nowrap transition cursor-pointer ${
                  active
                    ? "border-[#4ADE80] text-white bg-white/5"
                    : "border-transparent text-slate-300 hover:text-white"
                }`}
              >
                <Icon className="w-4 h-4" />
                {t.label}
              </button>
            );
          })}
        </div>
      </section>

      <section className="max-w-[1360px] mx-auto px-4 sm:px-6 py-8">
        {savedNotice && (
          <div className="mb-6 p-4 rounded-xl bg-[#F0F7F4] border border-emerald-200 flex flex-wrap items-center justify-between gap-3 text-sm text-[#146C43]">
            <div className="flex items-center gap-2 font-bold">
              <CheckCircle2 className="w-5 h-5 text-[#1B8354]" />
              <span>تم حفظ التعديلات بنجاح!</span>
            </div>
            <Link
              href={`/services/${savedNotice}`}
              className="px-4 py-1.5 rounded-md bg-[#1B8354] text-white text-xs font-bold"
            >
              فتح بطاقة الخدمة الآن ←
            </Link>
          </div>
        )}

        {/* TAB 1: SERVICE CARD & TERMS */}
        {activeTab === "card" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 text-xs">
              <div className="lg:col-span-8 bg-white rounded-xl border border-slate-200 p-6 space-y-5">
                <h2 className="text-base font-bold text-[#1B8354]">البيانات الأساسية لكرت الخدمة</h2>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-slate-700 mb-1.5">الاسم بالعربية *</label>
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="مثال: إصدار ترخيص منحل تجاري"
                      className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 focus:outline-none focus:border-[#1B8354]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1.5">كود الخدمة *</label>
                    <input
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 font-mono"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1.5">الاسم بالإنجليزية *</label>
                  <input
                    value={setup.nameEn}
                    onChange={(e) => setSetupField("nameEn", e.target.value)}
                    placeholder="Service name in English"
                    dir="ltr"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 focus:outline-none focus:border-[#1B8354] text-left"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1.5">الوصف المختصر بالعربية</label>
                  <textarea
                    rows={2}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="وصف مختصر يظهر في كرت الخدمة ودليل الخدمات"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 focus:outline-none focus:border-[#1B8354]"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1.5">الوصف المختصر بالإنجليزية</label>
                  <textarea
                    rows={2}
                    value={setup.descriptionEn}
                    onChange={(e) => setSetupField("descriptionEn", e.target.value)}
                    placeholder="Short description in English"
                    dir="ltr"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 focus:outline-none focus:border-[#1B8354] text-left"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1.5">الوصف التفصيلي بالعربية *</label>
                  <textarea
                    rows={3}
                    value={overview}
                    onChange={(e) => setOverview(e.target.value)}
                    placeholder="وصف تفصيلي يظهر في صفحة تفاصيل الخدمة"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 focus:outline-none focus:border-[#1B8354]"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1.5">الوصف التفصيلي بالإنجليزية *</label>
                  <textarea
                    rows={3}
                    value={setup.overviewEn}
                    onChange={(e) => setSetupField("overviewEn", e.target.value)}
                    placeholder="Detailed description in English"
                    dir="ltr"
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 focus:outline-none focus:border-[#1B8354] text-left"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1.5">
                    آلية معالجة الطلب بعد تقديمه
                  </label>
                  <textarea
                    rows={2}
                    value={processingMechanism}
                    onChange={(e) => setProcessingMechanism(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 focus:outline-none focus:border-[#1B8354]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1.5">المدة الزمنية (SLA)</label>
                    <input
                      value={slaDuration}
                      onChange={(e) => setSlaDuration(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1.5">رسوم الخدمة</label>
                    <input
                      value={fees}
                      onChange={(e) => setFees(e.target.value)}
                      placeholder="مجاناً أو 250 ريال أو حسب نوع الطلب"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300"
                    />
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setFees("مجاناً")}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                          fees.trim() === "مجاناً" || fees.trim() === ""
                            ? "bg-[#1B8354] text-white border-[#1B8354]"
                            : "bg-white text-slate-600 border-slate-200"
                        }`}
                      >
                        مجاناً
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (fees.trim() === "مجاناً" || fees.trim() === "") {
                            setFees("برسوم (تُحتسب حسب قواعد الخدمة)");
                          }
                          setEligibilityRules((prev) => ({
                            ...prev,
                            serviceFee: prev.serviceFee || {
                              enabled: true,
                              mode: "FIXED",
                              paymentTiming: "PAY_AFTER_SUBMIT",
                              currency: "SAR",
                              fixedAmount: 250,
                              fieldInputMode: "MAP",
                              unitRate: 50,
                              fieldValueMap: [],
                              defaultAmount: 0,
                              lookupAmountMap: {},
                              apiEndpointPath: "/api/mock-wso2/calculate-fee",
                              apiHttpMethod: "POST",
                              apiResponseAmountPath: "data.feeAmount",
                            },
                          }));
                        }}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                          fees.trim() !== "مجاناً" && fees.trim() !== ""
                            ? "bg-violet-700 text-white border-violet-700"
                            : "bg-white text-slate-600 border-slate-200"
                        }`}
                      >
                        برسوم
                      </button>
                      {fees.trim() !== "مجاناً" && fees.trim() !== "" && (
                        <button
                          type="button"
                          onClick={() => setActiveTab("rules")}
                          className="text-[10px] font-bold text-violet-700 hover:underline cursor-pointer"
                        >
                          ضبط مبلغ الرسوم في القواعد العامة ←
                        </button>
                      )}
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1.5">الوسوم (مفصولة بفاصلة)</label>
                    <input
                      value={tagsText}
                      onChange={(e) => setTagsText(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1.5">وقت الاستجابة</label>
                    <input
                      value={setup.responseTime}
                      onChange={(e) => setSetupField("responseTime", e.target.value)}
                      placeholder="مثال: فوري أو يوم عمل"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1.5">علامات الخدمة بالإنجليزية (مفصولة بفاصلة)</label>
                    <input
                      value={setup.tagsEnText}
                      onChange={(e) => setSetupField("tagsEnText", e.target.value)}
                      dir="ltr"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-left"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1.5">رابط اتفاقية مستوى الخدمة</label>
                    <input
                      value={setup.slaAgreementUrl}
                      onChange={(e) => setSetupField("slaAgreementUrl", e.target.value)}
                      placeholder="https://..."
                      dir="ltr"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 text-left"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1.5">لغة الخدمة</label>
                    <input
                      value={setup.serviceLanguage}
                      onChange={(e) => setSetupField("serviceLanguage", e.target.value)}
                      placeholder="مثال: العربية والإنجليزية"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300"
                    />
                  </div>
                </div>

                {/* Terms & Conditions List */}
                <div className="pt-4 border-t border-slate-100 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-slate-900 text-sm">
                      الشروط والأحكام (تظهر للمستفيد بعد دخول نفاذ للموافقة عليها)
                    </h3>
                    <button
                      type="button"
                      onClick={() => setTermsDetails((prev) => [...prev, { descriptionAr: "", descriptionEn: "", sortOrder: prev.length + 1, link: "", isActive: true }])}
                      className="inline-flex items-center gap-1 px-3 py-1 rounded bg-[#F0F7F4] text-[#1B8354] font-bold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      إضافة شرط
                    </button>
                  </div>
                  {termsDetails.map((t, i) => (
                    <div key={i} className="p-3 rounded-lg border border-slate-200 space-y-2">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">بند الشروط بالعربية</label>
                          <textarea
                            value={t.descriptionAr}
                            onChange={(e) =>
                              setTermsDetails((prev) => prev.map((x, idx) => (idx === i ? { ...x, descriptionAr: e.target.value } : x)))
                            }
                            placeholder="وصف بند الشروط والأحكام بالعربية..."
                            rows={3}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 leading-relaxed"
                          />
                        </div>
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">Terms clause in English</label>
                          <textarea
                            value={t.descriptionEn}
                            onChange={(e) =>
                              setTermsDetails((prev) => prev.map((x, idx) => (idx === i ? { ...x, descriptionEn: e.target.value } : x)))
                            }
                            placeholder="Terms and conditions clause in English..."
                            dir="ltr"
                            rows={3}
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-left leading-relaxed"
                          />
                        </div>
                      </div>
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => setTermsDetails((prev) => prev.filter((_, idx) => idx !== i))}
                          className="inline-flex items-center gap-1 px-2 py-1 text-rose-500 hover:bg-rose-50 rounded cursor-pointer font-semibold"
                        >
                          <Trash2 className="w-4 h-4" /> حذف البند
                        </button>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <div>
                          <label className="block font-semibold text-slate-700 mb-1">ترتيب شرط الخدمة</label>
                          <input
                            type="number"
                            value={t.sortOrder}
                            onChange={(e) =>
                              setTermsDetails((prev) => prev.map((x, idx) => (idx === i ? { ...x, sortOrder: Number(e.target.value) || 0 } : x)))
                            }
                            className="w-full px-3 py-2 rounded-lg border border-slate-300"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block font-semibold text-slate-700 mb-1">رابط شرط الخدمة</label>
                          <input
                            value={t.link}
                            onChange={(e) =>
                              setTermsDetails((prev) => prev.map((x, idx) => (idx === i ? { ...x, link: e.target.value } : x)))
                            }
                            placeholder="https://"
                            dir="ltr"
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-left"
                          />
                        </div>
                      </div>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={t.isActive}
                          onChange={(e) =>
                            setTermsDetails((prev) => prev.map((x, idx) => (idx === i ? { ...x, isActive: e.target.checked } : x)))
                          }
                          className="w-4 h-4 accent-[#1B8354]"
                        />
                        <span className="font-semibold text-slate-800">فعال – شرط الخدمة</span>
                      </label>
                    </div>
                  ))}
                  <div className="p-4 rounded-lg border border-dashed border-emerald-300 bg-[#F7FAF8] space-y-2.5">
                    <div className="font-bold text-slate-900 text-sm">ملف الشروط والأحكام (PDF) — اختياري</div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      يمكن الاكتفاء ببنود الشروط أعلاه، أو رفع ملف PDF، أو الجمع بينهما؛ ويظهر الملف
                      للمستفيد في خطوة الشروط والأحكام وتبويب الشروط ببطاقة الخدمة. الصيغة المسموحة PDF
                      فقط ويُتحقق من محتوى الملف، والحد الأقصى 5 ميجابايت.
                    </p>
                    {(pendingTermsFile || (termsFile && !removeTermsFile)) && (
                      <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-800">
                        <FileText className="w-4 h-4 text-[#1B8354]" />
                        <span dir="ltr">{pendingTermsFile ? pendingTermsFile.name : termsFile?.fileName}</span>
                        <span className="text-slate-500">
                          {pendingTermsFile ? "سيُرفع عند حفظ الخدمة" : `${Math.max(1, Math.round((termsFile?.size || 0) / 1024))} KB`}
                        </span>
                        {termsFile && !pendingTermsFile && activeServiceId && (
                          <a href={`/api/services/${activeServiceId}/terms-file`} target="_blank" rel="noreferrer" className="text-[#1B8354] inline-flex items-center gap-1">
                            عرض الملف <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => { setPendingTermsFile(null); if (termsFile) setRemoveTermsFile(true); }}
                          className="text-rose-600 hover:bg-rose-50 px-2 py-1 rounded cursor-pointer"
                        >
                          حذف الملف
                        </button>
                      </div>
                    )}
                    <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-[#1B8354] text-white text-xs font-bold cursor-pointer hover:bg-[#146C43]">
                      {termsFile || pendingTermsFile ? "استبدال ملف الشروط" : "رفع ملف الشروط PDF"}
                      <input
                        type="file"
                        accept="application/pdf,.pdf"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) { setPendingTermsFile(file); setRemoveTermsFile(false); }
                          e.target.value = "";
                        }}
                      />
                    </label>
                  </div>
                </div>
              </div>

              {/* Side Card: System Binding, Beneficiaries & Status */}
              <div className="lg:col-span-4 space-y-5">
                <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
                  <h3 className="font-bold text-[#1B8354] text-sm">
                    ربط الخدمة بالنظام والمجموعة الفرعية
                  </h3>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      نظام الخدمة *
                    </label>
                    <select
                      value={systemId}
                      onChange={(e) => {
                        setSystemId(e.target.value);
                        setSubGroupId("");
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white font-semibold"
                    >
                      <option value="">-- اختر النظام (مثل أنعام / المياه) --</option>
                      {systems.map((sys) => (
                        <option key={sys.id} value={sys.id}>
                          {sys.nameAr} ({sys.code})
                        </option>
                      ))}
                    </select>
                  </div>

                  {systemId && (
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">
                        المجموعة الفرعية داخل النظام
                      </label>
                      <select
                        value={subGroupId}
                        onChange={(e) => setSubGroupId(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                      >
                        <option value="">-- اختر المجموعة الفرعية --</option>
                        {(systems.find((s) => s.id === systemId)?.subGroups || []).map((sg) => (
                          <option key={sg.id} value={sg.id}>
                            {sg.nameAr}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">الخدمة الرئيسية *</label>
                    <select
                      value={setup.parentServiceId}
                      onChange={(e) => setSetupField("parentServiceId", e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white"
                    >
                      <option value="">-- اختر الخدمة الرئيسية --</option>
                      {parentServices
                        .filter((x) => x.id !== activeServiceId)
                        .map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.name} ({x.code})
                          </option>
                        ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">اسم القطاع</label>
                    <input
                      value={setup.sectorName}
                      onChange={(e) => setSetupField("sectorName", e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">التصنيف *</label>
                    <input
                      value={setup.classification}
                      onChange={(e) => setSetupField("classification", e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300"
                    />
                  </div>
                </div>

                <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
                  <h3 className="font-bold text-slate-900 text-sm">الفئات المستفيدة *</h3>
                  <div className="space-y-2.5">
                    {ALL_BENEFICIARY_TYPES.map((b) => (
                      <label
                        key={b}
                        className="flex items-center gap-3 p-3 rounded-lg border border-slate-200 hover:border-[#1B8354] cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={beneficiaryTypes.includes(b)}
                          onChange={() => toggleBeneficiary(b)}
                          className="w-4 h-4 accent-[#1B8354]"
                        />
                        <span className="font-semibold text-slate-800">{BENEFICIARY_LABELS[b]}</span>
                      </label>
                    ))}
                  </div>
                                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      التفريعات الفرعية لأنواع المستفيدين (مفصولة بفواصل)
                    </label>
                    <input
                      value={setup.beneficiarySubTypes}
                      onChange={(e) => setSetupField("beneficiarySubTypes", e.target.value)}
                      placeholder="مثال: مربو ماشية, مزارعون"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300"
                    />
                  </div>
                </div>

                <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
                  <h3 className="font-bold text-slate-900 text-sm">مخرج الخدمة</h3>
                  <label className="flex items-start gap-3 p-3 rounded-lg border border-slate-200 hover:border-[#1B8354] bg-[#F8FAF9] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={issueCertificate}
                      onChange={(e) => setIssueCertificate(e.target.checked)}
                      className="w-4 h-4 accent-[#1B8354] mt-0.5"
                    />
                    <div className="space-y-0.5">
                      <span className="block font-bold text-slate-800 text-xs">
                        إصدار وثيقة / شهادة رسمية (PDF + QR)
                      </span>
                      <span className="block text-[11px] text-slate-500 leading-relaxed">
                        عند التفعيل: يولّد النظام شهادة موثقة قابلة للطباعة والتحقق عبر QR عند القبول
                        النهائي. عند الإلغاء: يُكتفى بإغلاق الطلب برسالة الاعتماد دون شهادة.
                      </span>
                    </div>
                  </label>
                </div>


                <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
                  <h3 className="font-bold text-slate-900 text-sm">إعدادات قالب الخطاب</h3>
                  <p className="text-[11px] text-slate-500">تُحفظ مع الخدمة وتنعكس في معاينة الخطاب وإصداره وطباعته. الخطاب الصادر يحتفظ بلقطة القالب وقت إصداره فلا يتغير بتعديل لاحق.</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">عنوان الخطاب</label>
                      <input value={letterTemplate.title} onChange={(e) => setLetterTemplate({ ...letterTemplate, title: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300" />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">اسم الجهة في الترويسة</label>
                      <input value={letterTemplate.headerOrg} onChange={(e) => setLetterTemplate({ ...letterTemplate, headerOrg: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300" />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">المسمى الوظيفي للموقّع</label>
                      <input value={letterTemplate.signerTitle} onChange={(e) => setLetterTemplate({ ...letterTemplate, signerTitle: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300" />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">بادئة الترقيم (اختيارية)</label>
                        <input value={letterTemplate.numberPrefix} onChange={(e) => setLetterTemplate({ ...letterTemplate, numberPrefix: e.target.value })} placeholder="مثال: MEWA-" dir="ltr" className="w-full px-3 py-2 rounded-lg border border-slate-300 text-left" />
                      </div>
                      <div>
                        <label className="block font-semibold text-slate-700 mb-1">أرقام التسلسل بعد السنة</label>
                        <input type="number" min={1} max={12} value={letterTemplate.sequenceDigits} onChange={(e) => setLetterTemplate({ ...letterTemplate, sequenceDigits: Number(e.target.value) || 6 })} className="w-full px-3 py-2 rounded-lg border border-slate-300" />
                      </div>
                    </div>
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">نص متن الخطاب (بمتغيرات)</label>
                    <textarea rows={5} value={letterTemplate.body} onChange={(e) => setLetterTemplate({ ...letterTemplate, body: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 leading-7" />
                    <div className="flex flex-wrap gap-1.5 mt-2">
                      <span className="text-[11px] text-slate-500 font-bold">المتغيرات المتاحة — اضغط لإدراجها:</span>
                      {LETTER_VARIABLES.map((v) => (
                        <button key={v.key} type="button" title={v.label}
                          onClick={() => setLetterTemplate({ ...letterTemplate, body: `${letterTemplate.body} {{${v.key}}}` })}
                          className="px-2 py-0.5 rounded-full bg-[#F0F7F4] border border-emerald-200 text-[#146C43] text-[11px] font-bold cursor-pointer">
                          {v.label} <span dir="ltr">{`{{${v.key}}}`}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-4">
                    {([["showSeal", "إظهار الختم"], ["showQr", "إظهار QR"], ["showCertText", "إظهار نص التصديق الرقمي"]] as const).map(([key, label]) => (
                      <label key={key} className="flex items-center gap-2 cursor-pointer">
                        <input type="checkbox" checked={letterTemplate[key]} onChange={(e) => setLetterTemplate({ ...letterTemplate, [key]: e.target.checked })} className="w-4 h-4 accent-[#1B8354]" />
                        <span className="font-semibold text-slate-800">{label}</span>
                      </label>
                    ))}
                  </div>
                  {letterTemplate.showCertText && (
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">نص التصديق الرقمي</label>
                      <textarea rows={2} value={letterTemplate.certText} onChange={(e) => setLetterTemplate({ ...letterTemplate, certText: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300" />
                    </div>
                  )}
                  <div className="space-y-2">
                    <div className="font-bold text-slate-800">معاينة حية — بيانات تجريبية للمعاينة فقط</div>
                    <EndorsementLetter d={{ preview: true, template: letterTemplate, addresseeTitle: "المسمى الوظيفي للمخاطب (تجريبي)", fundingEntity: "الجهة التمويلية (تجريبي)", coopName: "اسم التعاونية (تجريبي)", registrationNumber: "000000", requestNumber: "تجريبي", projectName: "اسم المشروع (تجريبي)", projectLocation: "موقع المشروع (تجريبي)", licenseNumber: "0000", licenseDate: "تاريخ الترخيص (تجريبي)", recommendation: "التوصية (تجريبي)", serviceName: name || "اسم الخدمة (تجريبي)" }} />
                  </div>
                </div>


                <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-slate-900 text-sm">المخرجات المتعددة وصلاحيتها</h3>
                    <button type="button" onClick={() => setOutputs([...outputs, { id: `out-${Date.now()}`, name: "", type: "خطاب", stageCode: "COMPLETED", numberPrefix: "", serialDigits: 6, validityDays: 365, notifyBeforeDays: 30, title: "", body: "", signatoryTitle: "" }])}
                      className="px-3 py-1.5 rounded-lg bg-[#1B8354] text-white text-xs font-bold">إضافة مخرج</button>
                  </div>
                  <p className="text-[11px] text-slate-500">كل مخرج يصدر حتميًا عند وصول الطلب لمرحلة إصداره (أو COMPLETED عند الاكتمال)، بترقيمه وصلاحيته وتنبيه انتهائه. بلا مخرجات هنا يبقى المخرج الواحد الحالي بقالب الخطاب.</p>
                  {outputs.map((o, i) => (
                    <div key={o.id} className="rounded-xl border border-slate-200 p-4 space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div><label className="block font-semibold text-slate-700 mb-1">اسم المخرج</label>
                          <input value={o.name} onChange={(e) => setOutputs(outputs.map((x, j) => j === i ? { ...x, name: e.target.value } : x))} className="w-full px-3 py-2 rounded-lg border border-slate-300" /></div>
                        <div><label className="block font-semibold text-slate-700 mb-1">نوع المخرج</label>
                          <input value={o.type} onChange={(e) => setOutputs(outputs.map((x, j) => j === i ? { ...x, type: e.target.value } : x))} placeholder="خطاب / شهادة / تصريح" className="w-full px-3 py-2 rounded-lg border border-slate-300" /></div>
                        <div><label className="block font-semibold text-slate-700 mb-1">مرحلة الإصدار (كود المرحلة أو COMPLETED)</label>
                          <input value={o.stageCode} dir="ltr" onChange={(e) => setOutputs(outputs.map((x, j) => j === i ? { ...x, stageCode: e.target.value } : x))} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-left" /></div>
                        <div><label className="block font-semibold text-slate-700 mb-1">بادئة الترقيم</label>
                          <input value={o.numberPrefix} dir="ltr" onChange={(e) => setOutputs(outputs.map((x, j) => j === i ? { ...x, numberPrefix: e.target.value } : x))} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-left" /></div>
                        <div><label className="block font-semibold text-slate-700 mb-1">أرقام التسلسل</label>
                          <input type="number" min={1} max={12} value={o.serialDigits} onChange={(e) => setOutputs(outputs.map((x, j) => j === i ? { ...x, serialDigits: Number(e.target.value) || 6 } : x))} className="w-full px-3 py-2 rounded-lg border border-slate-300" /></div>
                        <div><label className="block font-semibold text-slate-700 mb-1">مدة الصلاحية (يوم)</label>
                          <input type="number" min={0} value={o.validityDays} onChange={(e) => setOutputs(outputs.map((x, j) => j === i ? { ...x, validityDays: Number(e.target.value) || 0 } : x))} className="w-full px-3 py-2 rounded-lg border border-slate-300" /></div>
                        <div><label className="block font-semibold text-slate-700 mb-1">تنبيه قبل الانتهاء (يوم)</label>
                          <input type="number" min={0} value={o.notifyBeforeDays} onChange={(e) => setOutputs(outputs.map((x, j) => j === i ? { ...x, notifyBeforeDays: Number(e.target.value) || 0 } : x))} className="w-full px-3 py-2 rounded-lg border border-slate-300" /></div>
                        <div><label className="block font-semibold text-slate-700 mb-1">عنوان القالب (اختياري، وإلا قالب الخطاب)</label>
                          <input value={o.title} onChange={(e) => setOutputs(outputs.map((x, j) => j === i ? { ...x, title: e.target.value } : x))} className="w-full px-3 py-2 rounded-lg border border-slate-300" /></div>
                        <div><label className="block font-semibold text-slate-700 mb-1">الموقّع (اختياري)</label>
                          <input value={o.signatoryTitle} onChange={(e) => setOutputs(outputs.map((x, j) => j === i ? { ...x, signatoryTitle: e.target.value } : x))} className="w-full px-3 py-2 rounded-lg border border-slate-300" /></div>
                      </div>
                      <div><label className="block font-semibold text-slate-700 mb-1">متن القالب بمتغيرات (اختياري)</label>
                        <textarea rows={3} value={o.body} onChange={(e) => setOutputs(outputs.map((x, j) => j === i ? { ...x, body: e.target.value } : x))} className="w-full px-3 py-2 rounded-lg border border-slate-300 leading-7" /></div>
                      <button type="button" onClick={() => setOutputs(outputs.filter((_, j) => j !== i))} className="text-xs font-bold text-red-600">حذف المخرج</button>
                    </div>
                  ))}
                </div>

                <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
                  <h3 className="font-bold text-slate-900 text-sm">جدولة المواعيد والحجز</h3>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={scheduling.enabled} onChange={(e) => setScheduling({ ...scheduling, enabled: e.target.checked })} className="w-4 h-4 accent-[#1B8354]" />
                    <span className="font-semibold text-slate-800">تفعيل الجدولة لهذه الخدمة</span>
                  </label>
                  {scheduling.enabled && (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div><label className="block font-semibold text-slate-700 mb-1">كود مرحلة الحجز</label>
                          <input value={scheduling.stageCode} dir="ltr" onChange={(e) => setScheduling({ ...scheduling, stageCode: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 text-left" /></div>
                        <div><label className="block font-semibold text-slate-700 mb-1">من الساعة</label>
                          <input type="time" value={scheduling.startTime} onChange={(e) => setScheduling({ ...scheduling, startTime: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300" /></div>
                        <div><label className="block font-semibold text-slate-700 mb-1">إلى الساعة</label>
                          <input type="time" value={scheduling.endTime} onChange={(e) => setScheduling({ ...scheduling, endTime: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300" /></div>
                        <div><label className="block font-semibold text-slate-700 mb-1">مدة الفترة (دقيقة)</label>
                          <input type="number" min={5} value={scheduling.slotMinutes} onChange={(e) => setScheduling({ ...scheduling, slotMinutes: Number(e.target.value) || 60 })} className="w-full px-3 py-2 rounded-lg border border-slate-300" /></div>
                        <div><label className="block font-semibold text-slate-700 mb-1">سعة الفترة</label>
                          <input type="number" min={1} value={scheduling.capacity} onChange={(e) => setScheduling({ ...scheduling, capacity: Number(e.target.value) || 1 })} className="w-full px-3 py-2 rounded-lg border border-slate-300" /></div>
                        <div><label className="block font-semibold text-slate-700 mb-1">تذكير قبل الموعد (ساعة)</label>
                          <input type="number" min={0} value={scheduling.reminderHours} onChange={(e) => setScheduling({ ...scheduling, reminderHours: Number(e.target.value) || 0 })} className="w-full px-3 py-2 rounded-lg border border-slate-300" /></div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {["الأحد","الاثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت"].map((label, d) => (
                          <label key={d} className="flex items-center gap-1.5 cursor-pointer rounded-lg border border-slate-200 px-2.5 py-1.5">
                            <input type="checkbox" checked={scheduling.workingDays.includes(d)}
                              onChange={(e) => setScheduling({ ...scheduling, workingDays: e.target.checked ? [...scheduling.workingDays, d] : scheduling.workingDays.filter((x) => x !== d) })}
                              className="w-4 h-4 accent-[#1B8354]" />
                            <span className="font-semibold text-slate-800">{label}</span>
                          </label>
                        ))}
                      </div>
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input type="checkbox" checked={scheduling.allowBeneficiaryChoice} onChange={(e) => setScheduling({ ...scheduling, allowBeneficiaryChoice: e.target.checked })} className="w-4 h-4 accent-[#1B8354]" />
                        <span className="font-semibold text-slate-800">يتيح للمستفيد اختيار موعده (الافتراضي: الحجز بيد الموظف)</span>
                      </label>
                    </div>
                  )}
                </div>

                <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3">
                  <h3 className="font-bold text-slate-900 text-sm">حالة الخدمة والإطلاق</h3>
                  <div className={`px-3 py-2.5 rounded-lg font-bold ${status === "PUBLISHED" ? "bg-[#1B8354] text-white" : "bg-amber-100 text-amber-800"}`}>
                    {status === "PUBLISHED" ? "مطلقة (تظهر في دليل الخدمات)" : "مسودة — غير مطلقة (تُستعرض وتُجرَّب داخليًا فقط)"}
                  </div>
                  {activeServiceId ? (
                    <div className="flex flex-wrap gap-2">
                      <Link href={`/services/${activeServiceId}`} className="px-3 py-2 rounded-lg border border-[#1B8354] text-[#146C43] font-bold">استعراض البطاقة</Link>
                      <Link href={`/services/${activeServiceId}/apply`} className="px-3 py-2 rounded-lg border border-slate-300 font-bold">تجربة الخدمة</Link>
                      {status !== "PUBLISHED" && (
                        <Link href={`/admin/services/${activeServiceId}/launch`} className="px-3 py-2 rounded-lg bg-[#1B8354] text-white font-bold">شاشة الإطلاق</Link>
                      )}
                    </div>
                  ) : (
                    <p className="text-slate-500">تُحفظ الخدمة مسودة أولًا، ثم تُستعرض وتُجرَّب، ويتم الإطلاق من شاشة الإطلاق بعد اكتمال البطاقة وإجراءات الجودة.</p>
                  )}
                  <label className="flex items-center gap-3 p-3 rounded-lg border border-slate-200 hover:border-[#1B8354] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={setup.isActive}
                      onChange={(e) => setSetupField("isActive", e.target.checked)}
                      className="w-4 h-4 accent-[#1B8354]"
                    />
                    <span className="font-semibold text-slate-800">فعال</span>
                  </label>
                </div>
              </div>
            </div>

            {/* خصائص الخدمة وقنواتها */}
            <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4 text-xs">
              <h3 className="font-bold text-[#1B8354] text-sm">خصائص الخدمة وقنواتها</h3>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
                {SERVICE_PROPERTY_FIELDS.map((f) => (
                  <label
                    key={f.key}
                    className="flex items-center gap-2.5 p-3 rounded-lg border border-slate-200 hover:border-[#1B8354] cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(setup[f.key])}
                      onChange={(e) => setSetupField(f.key, e.target.checked)}
                      className="w-4 h-4 accent-[#1B8354]"
                    />
                    <span className="font-semibold text-slate-800">{f.label}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* روابط ونشر البيئات */}
            <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-5 text-xs">
              <h3 className="font-bold text-[#1B8354] text-sm">روابط طلب الخدمة والنشر</h3>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="space-y-3">
                  <h4 className="font-bold text-slate-900">البيئة الفعلية</h4>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1.5">رابط طلب الخدمة بالعربية – البيئة الفعلية</label>
                    <input value={setup.prodRequestUrlAr} onChange={(e) => setSetupField("prodRequestUrlAr", e.target.value)} placeholder="https://" dir="ltr" className="w-full px-3 py-2 rounded-lg border border-slate-300 text-left" />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1.5">رابط طلب الخدمة بالإنجليزية – البيئة الفعلية</label>
                    <input value={setup.prodRequestUrlEn} onChange={(e) => setSetupField("prodRequestUrlEn", e.target.value)} placeholder="https://" dir="ltr" className="w-full px-3 py-2 rounded-lg border border-slate-300 text-left" />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1.5">تاريخ النشر – البيئة الفعلية</label>
                    <input value={setup.launchDate} onChange={(e) => setSetupField("launchDate", e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300" />
                  </div>
                  <label className="flex items-center gap-3 p-3 rounded-lg border border-slate-200 hover:border-[#1B8354] cursor-pointer">
                    <input type="checkbox" checked={setup.prodPublished} onChange={(e) => setSetupField("prodPublished", e.target.checked)} className="w-4 h-4 accent-[#1B8354]" />
                    <span className="font-semibold text-slate-800">النشر – البيئة الفعلية</span>
                  </label>
                </div>
                <div className="space-y-3">
                  <h4 className="font-bold text-slate-900">البيئة الاختبارية</h4>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1.5">رابط طلب الخدمة بالعربية – البيئة الاختبارية</label>
                    <input value={setup.testRequestUrlAr} onChange={(e) => setSetupField("testRequestUrlAr", e.target.value)} placeholder="https://" dir="ltr" className="w-full px-3 py-2 rounded-lg border border-slate-300 text-left" />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1.5">رابط طلب الخدمة بالإنجليزية – البيئة الاختبارية</label>
                    <input value={setup.testRequestUrlEn} onChange={(e) => setSetupField("testRequestUrlEn", e.target.value)} placeholder="https://" dir="ltr" className="w-full px-3 py-2 rounded-lg border border-slate-300 text-left" />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1.5">تاريخ النشر – البيئة الاختبارية</label>
                    <input value={setup.testPublishDate} onChange={(e) => setSetupField("testPublishDate", e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300" />
                  </div>
                  <label className="flex items-center gap-3 p-3 rounded-lg border border-slate-200 hover:border-[#1B8354] cursor-pointer">
                    <input type="checkbox" checked={setup.testPublished} onChange={(e) => setSetupField("testPublished", e.target.checked)} className="w-4 h-4 accent-[#1B8354]" />
                    <span className="font-semibold text-slate-800">النشر – البيئة الاختبارية</span>
                  </label>
                </div>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-4 border-t border-slate-100">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1.5">روابط فيديو وصف الخدمة (رابط في كل سطر)</label>
                  <textarea rows={3} value={setup.videoUrlsText} onChange={(e) => setSetupField("videoUrlsText", e.target.value)} placeholder="https://" dir="ltr" className="w-full px-3 py-2 rounded-lg border border-slate-300 text-left" />
                </div>
                <div className="space-y-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1.5">دليل الاستخدام بالعربية</label>
                    <input value={setup.userGuideUrlAr} onChange={(e) => setSetupField("userGuideUrlAr", e.target.value)} placeholder="https://" dir="ltr" className="w-full px-3 py-2 rounded-lg border border-slate-300 text-left" />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1.5">دليل الاستخدام بالإنجليزية</label>
                    <input value={setup.userGuideUrlEn} onChange={(e) => setSetupField("userGuideUrlEn", e.target.value)} placeholder="https://" dir="ltr" className="w-full px-3 py-2 rounded-lg border border-slate-300 text-left" />
                  </div>
                </div>
              </div>
            </div>

            {/* خطوات الخدمة */}
            <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-[#1B8354] text-sm">خطوات الخدمة</h3>
                <button
                  type="button"
                  onClick={() => setServiceSteps((prev) => [...prev, { descriptionAr: "", descriptionEn: "", sortOrder: prev.length + 1, isActive: true }])}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded bg-[#F0F7F4] text-[#1B8354] font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  إضافة خطوة
                </button>
              </div>
              {serviceSteps.map((st, i) => (
                <div key={i} className="p-3 rounded-lg border border-slate-200 space-y-2">
                  <div className="flex items-center gap-2">
                    <input
                      value={st.descriptionAr}
                      onChange={(e) => setServiceSteps((prev) => prev.map((x, idx) => (idx === i ? { ...x, descriptionAr: e.target.value } : x)))}
                      placeholder="وصف خطوة الخدمة بالعربية..."
                      className="flex-1 px-3 py-2 rounded-lg border border-slate-300"
                    />
                    <button type="button" onClick={() => setServiceSteps((prev) => prev.filter((_, idx) => idx !== i))} className="p-2 text-rose-500 hover:bg-rose-50 rounded cursor-pointer">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <input
                    value={st.descriptionEn}
                    onChange={(e) => setServiceSteps((prev) => prev.map((x, idx) => (idx === i ? { ...x, descriptionEn: e.target.value } : x)))}
                    placeholder="وصف خطوة الخدمة بالإنجليزية..."
                    dir="ltr"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-left"
                  />
                  <div className="flex flex-wrap items-end gap-4">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">ترتيب خطوة الخدمة</label>
                      <input type="number" value={st.sortOrder} onChange={(e) => setServiceSteps((prev) => prev.map((x, idx) => (idx === i ? { ...x, sortOrder: Number(e.target.value) || 0 } : x)))} className="w-28 px-3 py-2 rounded-lg border border-slate-300" />
                    </div>
                    <label className="flex items-center gap-2 pb-2 cursor-pointer">
                      <input type="checkbox" checked={st.isActive} onChange={(e) => setServiceSteps((prev) => prev.map((x, idx) => (idx === i ? { ...x, isActive: e.target.checked } : x)))} className="w-4 h-4 accent-[#1B8354]" />
                      <span className="font-semibold text-slate-800">فعال – خطوة الخدمة</span>
                    </label>
                  </div>
                </div>
              ))}
            </div>

            {/* مرفقات الخدمة */}
            <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-[#1B8354] text-sm">مرفقات الخدمة</h3>
                <button
                  type="button"
                  onClick={() => setAttachments((prev) => [...prev, { descriptionAr: "", descriptionEn: "", sortOrder: prev.length + 1, isActive: true, isRequired: true }])}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded bg-[#F0F7F4] text-[#1B8354] font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  إضافة مرفق
                </button>
              </div>
              {attachments.map((a, i) => (
                <div key={i} className="p-3 rounded-lg border border-slate-200 space-y-2">
                  <div className="flex items-center gap-2">
                    <input
                      value={a.descriptionAr}
                      onChange={(e) => setAttachments((prev) => prev.map((x, idx) => (idx === i ? { ...x, descriptionAr: e.target.value } : x)))}
                      placeholder="وصف مرفق الخدمة بالعربية..."
                      className="flex-1 px-3 py-2 rounded-lg border border-slate-300"
                    />
                    <button type="button" onClick={() => setAttachments((prev) => prev.filter((_, idx) => idx !== i))} className="p-2 text-rose-500 hover:bg-rose-50 rounded cursor-pointer">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <input
                    value={a.descriptionEn}
                    onChange={(e) => setAttachments((prev) => prev.map((x, idx) => (idx === i ? { ...x, descriptionEn: e.target.value } : x)))}
                    placeholder="وصف مرفق الخدمة بالإنجليزية..."
                    dir="ltr"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-left"
                  />
                  <div className="flex flex-wrap items-end gap-4">
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">ترتيب مرفق الخدمة</label>
                      <input type="number" value={a.sortOrder} onChange={(e) => setAttachments((prev) => prev.map((x, idx) => (idx === i ? { ...x, sortOrder: Number(e.target.value) || 0 } : x)))} className="w-28 px-3 py-2 rounded-lg border border-slate-300" />
                    </div>
                    <label className="flex items-center gap-2 pb-2 cursor-pointer">
                      <input type="checkbox" checked={a.isActive} onChange={(e) => setAttachments((prev) => prev.map((x, idx) => (idx === i ? { ...x, isActive: e.target.checked } : x)))} className="w-4 h-4 accent-[#1B8354]" />
                      <span className="font-semibold text-slate-800">فعال – مرفق الخدمة</span>
                    </label>
                    <label className="flex items-center gap-2 pb-2 cursor-pointer">
                      <input type="checkbox" checked={a.isRequired} onChange={(e) => setAttachments((prev) => prev.map((x, idx) => (idx === i ? { ...x, isRequired: e.target.checked } : x)))} className="w-4 h-4 accent-[#1B8354]" />
                      <span className="font-semibold text-slate-800">إجباري – مرفق الخدمة</span>
                    </label>
                  </div>
                </div>
              ))}
            </div>

            {/* الأسئلة الشائعة */}
            <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="font-bold text-[#1B8354] text-sm">الأسئلة الشائعة</h3>
                <button
                  type="button"
                  onClick={() => setFaqs((prev) => [...prev, { questionAr: "", answerAr: "", questionEn: "", answerEn: "", target: "", sortOrder: prev.length + 1, isActive: true }])}
                  className="inline-flex items-center gap-1 px-3 py-1 rounded bg-[#F0F7F4] text-[#1B8354] font-bold cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  إضافة سؤال
                </button>
              </div>
              {faqs.map((f, i) => (
                <div key={i} className="p-3 rounded-lg border border-slate-200 space-y-2">
                  <div className="flex items-center gap-2">
                    <input
                      value={f.questionAr}
                      onChange={(e) => setFaqs((prev) => prev.map((x, idx) => (idx === i ? { ...x, questionAr: e.target.value } : x)))}
                      placeholder="السؤال الشائع بالعربية..."
                      className="flex-1 px-3 py-2 rounded-lg border border-slate-300"
                    />
                    <button type="button" onClick={() => setFaqs((prev) => prev.filter((_, idx) => idx !== i))} className="p-2 text-rose-500 hover:bg-rose-50 rounded cursor-pointer">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <textarea rows={2} value={f.answerAr} onChange={(e) => setFaqs((prev) => prev.map((x, idx) => (idx === i ? { ...x, answerAr: e.target.value } : x)))} placeholder="إجابة السؤال الشائع بالعربية..." className="w-full px-3 py-2 rounded-lg border border-slate-300" />
                  <input value={f.questionEn} onChange={(e) => setFaqs((prev) => prev.map((x, idx) => (idx === i ? { ...x, questionEn: e.target.value } : x)))} placeholder="السؤال الشائع بالإنجليزية..." dir="ltr" className="w-full px-3 py-2 rounded-lg border border-slate-300 text-left" />
                  <textarea rows={2} value={f.answerEn} onChange={(e) => setFaqs((prev) => prev.map((x, idx) => (idx === i ? { ...x, answerEn: e.target.value } : x)))} placeholder="إجابة السؤال الشائع بالإنجليزية..." dir="ltr" className="w-full px-3 py-2 rounded-lg border border-slate-300 text-left" />
                  <div className="flex flex-wrap items-end gap-4">
                    <div className="flex-1 min-w-48">
                      <label className="block font-semibold text-slate-700 mb-1">المستهدف من السؤال الشائع</label>
                      <input value={f.target} onChange={(e) => setFaqs((prev) => prev.map((x, idx) => (idx === i ? { ...x, target: e.target.value } : x)))} className="w-full px-3 py-2 rounded-lg border border-slate-300" />
                    </div>
                    <div>
                      <label className="block font-semibold text-slate-700 mb-1">ترتيب السؤال الشائع</label>
                      <input type="number" value={f.sortOrder} onChange={(e) => setFaqs((prev) => prev.map((x, idx) => (idx === i ? { ...x, sortOrder: Number(e.target.value) || 0 } : x)))} className="w-28 px-3 py-2 rounded-lg border border-slate-300" />
                    </div>
                    <label className="flex items-center gap-2 pb-2 cursor-pointer">
                      <input type="checkbox" checked={f.isActive} onChange={(e) => setFaqs((prev) => prev.map((x, idx) => (idx === i ? { ...x, isActive: e.target.checked } : x)))} className="w-4 h-4 accent-[#1B8354]" />
                      <span className="font-semibold text-slate-800">فعال – السؤال الشائع</span>
                    </label>
                  </div>
                </div>
              ))}
            </div>

            {/* Tab 1 Footer: Save & Next */}
            <div className="pt-5 border-t border-slate-200 flex items-center justify-end gap-3">
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave("form")}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-[#1B8354] hover:bg-[#146C43] text-white text-xs font-bold shadow-xs transition cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? "جاري الحفظ..." : "حفظ والانتقال للتالي (مصمم النموذج)"}</span>
                <ArrowLeft className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* TAB 2: DYNAMIC FORM & WIZARD BUILDER */}
        {activeTab === "form" && (
          <div className="space-y-6 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 bg-[#F0F7F4] p-4 rounded-xl border border-emerald-100">
              <div>
                <h2 className="font-bold text-slate-900 text-sm">
                  تصميم شاشات تقديم الطلب (خطوة واحدة أو Wizard متعدد الخطوات)
                </h2>
                <p className="text-slate-600 mt-0.5">
                  يدعم القوائم المترابطة (مثل المنطقة ➔ المحافظة)، التكاملات المباشرة (WSO2)، ترتيب
                  الحقول، ونسخ نموذج كامل أو جزئي من خدمة أخرى.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCopyModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-white border border-[#1B8354] text-[#1B8354] hover:bg-emerald-50 font-bold cursor-pointer"
                >
                  <Copy className="w-4 h-4" />
                  نسخ نموذج من خدمة أخرى
                </button>
                <button
                  type="button"
                  onClick={addFormStep}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#1B8354] hover:bg-[#146C43] text-white font-bold cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  إضافة خطوة Wizard جديدة
                </button>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-semibold leading-relaxed">
              تنبيه: خطوات «اتفاقية الاستخدام» و«البيانات المسترجعة» و«مراجعة الطلب» خطوات جاهزة
              تضيفها المنصة تلقائيًا في معالج التقديم، فلا تنشئها هنا حتى لا تتكرر. صمّم هنا
              خطوات بيانات الطلب فقط، واربط كل قسم إما بالطلب أو بإجراء من مسار المعالجة.
            </div>

            {deleteBlockedNotice && (
              <div className="p-4 rounded-xl bg-rose-50 border-2 border-rose-300 text-rose-900 flex items-center justify-between gap-3">
                <div className="font-bold text-xs">{deleteBlockedNotice}</div>
                <button
                  type="button"
                  onClick={() => setDeleteBlockedNotice(null)}
                  className="px-2.5 py-1 rounded-lg bg-white border border-rose-200 text-rose-700 font-bold text-[11px] cursor-pointer shrink-0"
                >
                  إغلاق
                </button>
              </div>
            )}

            {formSchema.map((step, stepIdx) => {
              const stepActive = step.isActive !== false;
              const stepUsed = getStepUsageCount(step);
              return (
              <div
                key={step.id}
                className={`bg-white rounded-xl border overflow-hidden shadow-2xs transition ${
                  stepActive ? "border-slate-200" : "border-amber-300 bg-amber-50/20 opacity-75"
                }`}
              >
                <div className="bg-slate-50 px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 flex-1 min-w-[240px]">
                    <span className="w-7 h-7 rounded-full bg-[#1B8354] text-white flex items-center justify-center font-bold">
                      {stepIdx + 1}
                    </span>
                    <input
                      value={step.title}
                      onChange={(e) => updateStepTitle(stepIdx, e.target.value)}
                      className="font-bold text-sm text-slate-900 bg-white border border-slate-300 rounded-md px-3 py-1.5 flex-1 max-w-md"
                      placeholder="اسم الخطوة في الـ Stepper"
                    />
                    {!stepActive && (
                      <span className="px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 text-[10px] font-bold">
                        غير نشط (Inactive)
                      </span>
                    )}
                    {stepUsed > 0 && (
                      <span className="px-2 py-0.5 rounded-full bg-sky-50 border border-sky-200 text-sky-800 text-[10px] font-bold">
                        مستخدم في {stepUsed} طلب
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => toggleStepActive(stepIdx)}
                      className={`px-2.5 py-1.5 rounded-md border text-[11px] font-bold cursor-pointer ${
                        stepActive
                          ? "bg-emerald-50 border-emerald-200 text-[#146C43] hover:bg-emerald-100"
                          : "bg-slate-100 border-slate-300 text-slate-600 hover:bg-slate-200"
                      }`}
                      title="تبديل حالة الخطوة بين نشط وغير نشط"
                    >
                      {stepActive ? "نشط" : "غير نشط"}
                    </button>
                    <button
                      type="button"
                      disabled={stepIdx === 0}
                      onClick={() => moveFormStep(stepIdx, -1)}
                      className="p-1.5 rounded border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-30 cursor-pointer"
                      title="تحريك الخطوة لأعلى"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={stepIdx === formSchema.length - 1}
                      onClick={() => moveFormStep(stepIdx, 1)}
                      className="p-1.5 rounded border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-30 cursor-pointer"
                      title="تحريك الخطوة لأسفل"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => addSection(stepIdx)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-white border border-slate-300 hover:border-[#1B8354] font-semibold cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 text-[#1B8354]" />
                      إضافة قسم
                    </button>
                    {formSchema.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeFormStep(stepIdx)}
                        className="p-1.5 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                        title={
                          stepUsed > 0
                            ? "مرتبط بطلبات سابقة — لا يمكن الحذف"
                            : "حذف الخطوة"
                        }
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="p-5 space-y-5">
                  {step.sections.map((sec, secIdx) => {
                    const secActive = sec.isActive !== false;
                    const secUsed = getSectionUsageCount(sec);
                    return (
                    <div
                      key={sec.id}
                      className={`border rounded-lg p-4 space-y-4 transition ${
                        secActive
                          ? "border-slate-200 bg-[#FAFCFB]"
                          : "border-dashed border-amber-300 bg-amber-50/30 opacity-75"
                      }`}
                    >
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                        <div className="sm:col-span-4">
                          <label className="flex items-center gap-2 text-[11px] text-slate-500 mb-1">
                            <span>عنوان القسم</span>
                            {!secActive && (
                              <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-700 text-[9px] font-bold">
                                غير نشط
                              </span>
                            )}
                            {secUsed > 0 && (
                              <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 text-[9px] font-bold">
                                {secUsed} طلب
                              </span>
                            )}
                          </label>
                          <input
                            value={sec.title}
                            onChange={(e) => updateSection(stepIdx, secIdx, { title: e.target.value })}
                            className="w-full px-3 py-1.5 rounded border border-slate-300 bg-white font-bold"
                          />
                        </div>
                        <div className="sm:col-span-5">
                          <label className="block text-[11px] text-slate-500 mb-1">
                            وصف القسم (يظهر يمين الشاشة بهوية نما)
                          </label>
                          <input
                            value={sec.description}
                            onChange={(e) =>
                              updateSection(stepIdx, secIdx, { description: e.target.value })
                            }
                            className="w-full px-3 py-1.5 rounded border border-slate-300 bg-white"
                          />
                        </div>
                        <div className="sm:col-span-3 flex justify-end items-center gap-1.5 pt-4">
                          <button
                            type="button"
                            onClick={() =>
                              updateSection(stepIdx, secIdx, { isActive: !secActive })
                            }
                            className={`px-2 py-1.5 rounded border text-[10px] font-bold cursor-pointer ${
                              secActive
                                ? "bg-emerald-50 border-emerald-200 text-[#146C43]"
                                : "bg-slate-100 border-slate-300 text-slate-600"
                            }`}
                          >
                            {secActive ? "نشط" : "غير نشط"}
                          </button>
                          <button
                            type="button"
                            onClick={() => addField(stepIdx, secIdx)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-[#1B8354] text-white font-bold cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            حقل
                          </button>
                          {step.sections.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeSection(stepIdx, secIdx)}
                              className="p-1.5 text-rose-500 hover:bg-rose-50 rounded cursor-pointer"
                              title={
                                secUsed > 0
                                  ? "مرتبط بطلبات سابقة — لا يمكن الحذف"
                                  : "حذف القسم"
                              }
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Procedure Link: نموذج مع الطلب / نموذج مرتبط بإجراء */}
                      {(() => {
                        const link = sec.procedureLink;
                        const isProcedure = link?.mode === "PROCEDURE";
                        const wfStages =
                          stateWorkflows.find((w) => w.id === workflowId)?.stages || [];
                        const linkedStage = wfStages.find((st) => st.code === link?.stageCode);
                        return (
                          <div className="flex flex-wrap items-center gap-3 px-3 py-2 rounded-md bg-white border border-slate-200">
                            <span className="font-bold text-slate-800">نوع نموذج القسم:</span><span className="text-[11px] text-slate-500">(نموذج مرحلة أو مرتبط بإجراء أو الاثنان معًا يضبط من شاشة المرحلة)</span>
                            <select
                              value={isProcedure ? "PROCEDURE" : "REQUEST"}
                              onChange={(e) =>
                                updateSection(stepIdx, secIdx, {
                                  procedureLink:
                                    e.target.value === "PROCEDURE"
                                      ? {
                                          mode: "PROCEDURE",
                                          stageCode: wfStages[0]?.code || "",
                                          stageNameAr: wfStages[0]?.nameAr || "",
                                        }
                                      : { mode: "REQUEST" },
                                })
                              }
                              className="px-2.5 py-1 rounded border border-slate-300 bg-white font-semibold"
                            >
                              <option value="REQUEST">نموذج مع الطلب (غير مرتبط بإجراء)</option>
                              <option value="PROCEDURE">نموذج مرتبط بإجراء</option>
                            </select>
                            <span className="text-[11px] text-slate-500">ظهور القسم:</span>
                            <select
                              value={sec.audience === "INTERNAL" ? "INTERNAL" : "APPLICANT"}
                              onChange={(e) =>
                                updateSection(stepIdx, secIdx, {
                                  audience: e.target.value as "APPLICANT" | "INTERNAL",
                                })
                              }
                              className="px-2.5 py-1 rounded border border-slate-300 bg-white font-semibold"
                            >
                              <option value="APPLICANT">يظهر لمقدم الطلب</option>
                              <option value="INTERNAL">إجراء داخلي (لا يظهر لمقدم الطلب)</option>
                            </select>
                            {isProcedure && (<>
                            <span className="text-[11px] text-slate-500">توقيت التعبئة:</span>
                            <select
                              value={sec.fillTiming === "AT_STAGE" ? "AT_STAGE" : "ON_SUBMIT"}
                              onChange={(e) => updateSection(stepIdx, secIdx, { fillTiming: e.target.value as "ON_SUBMIT" | "AT_STAGE" })}
                              className="px-2.5 py-1 rounded border border-slate-300 bg-white font-semibold"
                            >
                              <option value="ON_SUBMIT">يُعبَّأ عند التقديم</option>
                              <option value="AT_STAGE">يُعبَّأ عند مرحلته</option>
                            </select>
                            </>)}
                            {isProcedure && (
                              <>
                                <span className="text-[11px] text-slate-500">مرحلة الإجراء:</span>
                                <select
                                  value={link?.stageCode || ""}
                                  onChange={(e) => {
                                    const st = wfStages.find((x) => x.code === e.target.value);
                                    updateSection(stepIdx, secIdx, {
                                      procedureLink: {
                                        mode: "PROCEDURE",
                                        stageCode: st?.code || "",
                                        stageNameAr: st?.nameAr || "",
                                      },
                                    });
                                  }}
                                  className="px-2.5 py-1 rounded border border-emerald-300 bg-[#F0F7F4] font-semibold"
                                >
                                  {wfStages.length === 0 && (
                                    <option value="">لا توجد مراحل — اختر مسار الخدمة أولًا</option>
                                  )}
                                  {wfStages.map((st) => (
                                    <option key={st.id} value={st.code}>
                                      {st.nameAr}
                                    </option>
                                  ))}
                                </select>
                                <span className="text-[11px] text-slate-500">القرار (اختياري):</span>
                                <select
                                  value={link?.actionCode || ""}
                                  onChange={(e) => {
                                    const tr = linkedStage?.transitions.find(
                                      (t) => t.actionCode === e.target.value
                                    );
                                    updateSection(stepIdx, secIdx, {
                                      procedureLink: {
                                        mode: "PROCEDURE",
                                        stageCode: link?.stageCode || "",
                                        stageNameAr: link?.stageNameAr || "",
                                        actionCode: tr?.actionCode || undefined,
                                        actionNameAr: tr?.actionNameAr || undefined,
                                      },
                                    });
                                  }}
                                  className="px-2.5 py-1 rounded border border-slate-300 bg-white font-semibold"
                                >
                                  <option value="">بدون قرار محدد</option>
                                  {(linkedStage?.transitions || []).map((tr) => (
                                    <option key={tr.id} value={tr.actionCode}>
                                      {tr.actionNameAr}
                                    </option>
                                  ))}
                                </select>
                              </>
                            )}
                          </div>
                        );
                      })()}

                      {/* Repeatable Section Option (Multi-entry with Live Table) */}
                      <div className="flex flex-wrap items-center justify-between gap-3 px-3 py-2 rounded-md bg-white border border-slate-200">
                        <label className="inline-flex items-center gap-2 cursor-pointer font-bold text-slate-800">
                          <input
                            type="checkbox"
                            checked={Boolean(sec.isRepeatable)}
                            onChange={(e) =>
                              updateSection(stepIdx, secIdx, {
                                isRepeatable: e.target.checked,
                                ...(e.target.checked && !sec.addButtonLabel
                                  ? { addButtonLabel: `إضافة إلى ${sec.title || "القائمة"}` }
                                  : {}),
                              })
                            }
                            className="w-4 h-4 accent-[#1B8354] rounded"
                          />
                          <span>إدخال متعدد (يسمح للمستفيد بإضافة أكثر من سجل ويظهر جدول بالمضاف)</span>
                          {sec.isRepeatable && (
                            <span className="px-2 py-0.5 rounded-full bg-[#E6F4EC] text-[#1B8354] text-[10px] font-bold">
                              قسم متعدد + جدول
                            </span>
                          )}
                        </label>

                        {sec.isRepeatable && (
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] text-slate-500">نص زر الإضافة:</span>
                            <input
                              value={sec.addButtonLabel || ""}
                              onChange={(e) =>
                                updateSection(stepIdx, secIdx, { addButtonLabel: e.target.value })
                              }
                              placeholder="مثال: إضافة حيوان"
                              className="px-2.5 py-1 rounded border border-emerald-300 bg-[#F0F7F4] text-xs font-semibold w-48"
                            />
                          </div>
                        )}
                      </div>

                      {/* Fields List with Reordering & Extended Field Config */}
                      <div className="space-y-3">
                        {sec.fields.map((fld, fldIdx) => {
                          const fldActive = fld.isActive !== false;
                          const fldUsed = getFieldUsageCount(fld.key);
                          return (
                          <div
                            key={fld.id}
                            className={`rounded-lg p-3.5 space-y-3 border transition ${
                              fldActive
                                ? "bg-white border-slate-200"
                                : "bg-amber-50/30 border-dashed border-amber-300 opacity-75"
                            }`}
                          >
                            <div className="flex flex-wrap items-center gap-2 text-[11px]">
                              <span className="text-slate-500 font-bold">تجاوز الحقل (اختياري، يرث قسمه):</span>
                              <select value={fld.audienceOverride || ""} onChange={(e) => updateField(stepIdx, secIdx, fldIdx, { audienceOverride: (e.target.value || undefined) as never })} className="px-2 py-1 rounded border border-slate-300 bg-white font-semibold">
                                <option value="">الظهور: يرث القسم</option>
                                <option value="APPLICANT">الظهور: لمقدم الطلب</option>
                                <option value="INTERNAL">الظهور: داخلي</option>
                              </select>
                              <select value={fld.fillTimingOverride || ""} onChange={(e) => updateField(stepIdx, secIdx, fldIdx, { fillTimingOverride: (e.target.value || undefined) as never })} className="px-2 py-1 rounded border border-slate-300 bg-white font-semibold">
                                <option value="">التعبئة: يرث القسم</option>
                                <option value="ON_SUBMIT">التعبئة: عند التقديم</option>
                                <option value="AT_STAGE">التعبئة: عند مرحلته</option>
                              </select>
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                              {/* Order & Label */}
                              <div className="sm:col-span-3 flex items-center gap-2">
                                <div className="flex flex-col gap-0.5 shrink-0">
                                  <button
                                    type="button"
                                    disabled={fldIdx === 0}
                                    onClick={() => moveField(stepIdx, secIdx, fldIdx, -1)}
                                    className="p-0.5 rounded border border-slate-200 hover:bg-slate-100 disabled:opacity-25 cursor-pointer"
                                    title="ترتيب لأعلى"
                                  >
                                    <ArrowUp className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={fldIdx === sec.fields.length - 1}
                                    onClick={() => moveField(stepIdx, secIdx, fldIdx, 1)}
                                    className="p-0.5 rounded border border-slate-200 hover:bg-slate-100 disabled:opacity-25 cursor-pointer"
                                    title="ترتيب لأسفل"
                                  >
                                    <ArrowDown className="w-3 h-3" />
                                  </button>
                                </div>
                                <div className="flex-1">
                                  <label className="block text-[10px] text-slate-400">
                                    اسم الحقل #{fldIdx + 1}
                                  </label>
                                  <input
                                    value={fld.label}
                                    onChange={(e) =>
                                      updateField(stepIdx, secIdx, fldIdx, { label: e.target.value })
                                    }
                                    className="w-full px-2.5 py-1.5 rounded border border-slate-300 font-semibold"
                                  />
                                </div>
                              </div>

                              <div className="sm:col-span-2">
                                <label className="block text-[10px] text-slate-400">
                                  المفتاح (Key)
                                </label>
                                <input
                                  dir="ltr"
                                  value={fld.key}
                                  onChange={(e) =>
                                    updateField(stepIdx, secIdx, fldIdx, {
                                      key: e.target.value.replace(/\s+/g, "_"),
                                    })
                                  }
                                  className="w-full px-2.5 py-1.5 rounded border border-slate-300 font-mono text-[11px]"
                                />
                              </div>

                              <div className="sm:col-span-3">
                                <label className="block text-[10px] text-slate-400">نوع الحقل</label>
                                <select
                                  value={fld.type}
                                  onChange={(e) => {
                                    const nextType = e.target.value as FieldType;
                                    const defaults: Partial<FormField> = { type: nextType };
                                    if (nextType === "dynamic_select" && !fld.dynamicSourceType) {
                                      defaults.dynamicSourceType = "LOOKUP";
                                      defaults.lookupCategory = "regions";
                                    }
                                      if (nextType === "integration_display") {
                                        defaults.required = false;
                                        if (!fld.integrationEndpoint) {
                                          defaults.integrationEndpoint = "/api/mock-wso2/cr-verify";
                                          defaults.integrationResponsePath = "data.crStatus";
                                        }
                                      }
                                      if (nextType === "map") {
                                        defaults.colSpan = 3;
                                      }
                                      updateField(stepIdx, secIdx, fldIdx, defaults);
                                    }}
                                    className="w-full px-2 py-1.5 rounded border border-slate-300 bg-white font-semibold"
                                  >
                                    <option value="text">نص قصير</option>
                                    <option value="textarea">نص طويل</option>
                                    <option value="number">رقم</option>
                                    <option value="date">تاريخ فقط</option>
                                    <option value="time">وقت فقط</option>
                                    <option value="datetime">تاريخ ووقت</option>
                                    <option value="select">قائمة منسدلة ثابتة</option>
                                    <option value="dynamic_select">
                                      قائمة منسدلة متغيرة (Lookup / تكامل)
                                    </option>
                                    <option value="integration_display">
                                      حقل عرض فقط (تكامل WSO2 / نفاذ SSO)
                                    </option>
                                    <option value="map">خريطة وتحديد إحداثيات (Map)</option>
                                    <option value="checkbox">خيار (نعم/لا)</option>
                                    <option value="file">رفع مرفق</option>
                                  </select>
                              </div>

                              <div className="sm:col-span-2">
                                <label className="block text-[10px] text-slate-400">
                                  {fld.type === "select" ? "الخيارات الثابتة (بفاصلة)" : "العرض"}
                                </label>
                                {fld.type === "select" ? (
                                  <input
                                    value={(fld.options || []).join(", ")}
                                    onChange={(e) =>
                                      updateField(stepIdx, secIdx, fldIdx, {
                                        options: e.target.value
                                          .split(",")
                                          .map((x) => x.trim())
                                          .filter(Boolean),
                                      })
                                    }
                                    placeholder="خيار 1, خيار 2"
                                    className="w-full px-2.5 py-1.5 rounded border border-slate-300"
                                  />
                                ) : (
                                  <select
                                    value={fld.colSpan || 1}
                                    onChange={(e) =>
                                      updateField(stepIdx, secIdx, fldIdx, {
                                        colSpan: Number(e.target.value) as 1 | 2 | 3,
                                      })
                                    }
                                    className="w-full px-2 py-1.5 rounded border border-slate-300 bg-white"
                                  >
                                    <option value={1}>ثلث الصف (1/3)</option>
                                    <option value={2}>ثلثان (2/3)</option>
                                    <option value={3}>عرض كامل (3/3)</option>
                                  </select>
                                )}
                              </div>

                              <div className="sm:col-span-2 pt-3 flex items-center justify-between gap-1.5">
                                {fld.type !== "integration_display" ? (
                                  <label className="inline-flex items-center gap-1 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={fld.required}
                                      onChange={(e) =>
                                        updateField(stepIdx, secIdx, fldIdx, {
                                          required: e.target.checked,
                                        })
                                      }
                                      className="accent-[#1B8354]"
                                    />
                                    <span>إلزامي</span>
                                  </label>
                                ) : (
                                  <span className="text-[10px] px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-bold">
                                    للعرض فقط
                                  </span>
                                )}
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateField(stepIdx, secIdx, fldIdx, {
                                        isActive: !fldActive,
                                      })
                                    }
                                    className={`px-2 py-1 rounded border text-[10px] font-bold cursor-pointer ${
                                      fldActive
                                        ? "bg-emerald-50 border-emerald-200 text-[#146C43]"
                                        : "bg-slate-100 border-slate-300 text-slate-600"
                                    }`}
                                    title={
                                      fldUsed > 0
                                        ? `مستخدم في ${fldUsed} طلب`
                                        : "تبديل حالة الحقل"
                                    }
                                  >
                                    {fldActive ? "نشط" : "غير نشط"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => removeField(stepIdx, secIdx, fldIdx)}
                                    className="p-1.5 text-rose-500 hover:bg-rose-50 rounded cursor-pointer"
                                    title={
                                      fldUsed > 0
                                        ? `مستخدم في ${fldUsed} طلب — لا يمكن الحذف`
                                        : "حذف الحقل"
                                    }
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </div>
                              </div>
                            </div>

                            {fld.type === "file" && (
                              <div className="px-3 py-2 rounded-lg bg-[#F0F7F4] border border-emerald-200 flex flex-wrap items-center gap-2">
                                <span className="text-[11px] font-bold text-[#146C43]">إتاحة عرض وتحميل المرفق في بيانات الطلب:</span>
                                <select value={fld.attachmentAccess || "BOTH"} onChange={(e) => updateField(stepIdx, secIdx, fldIdx, { attachmentAccess: e.target.value as never })} className="px-2.5 py-1 rounded border border-emerald-300 bg-white font-semibold text-[11px]">
                                  <option value="BOTH">للموظف ومقدم الطلب</option>
                                  <option value="EMPLOYEE">للموظف فقط</option>
                                  <option value="APPLICANT">لمقدم الطلب فقط</option>
                                  <option value="NONE">لا أحد</option>
                                </select>
                              </div>
                            )}
                            {/* Duplicate Prevention Option (Only when parent section is Repeatable) */}
                            {sec.isRepeatable && fld.type !== "integration_display" && (
                              <div className="px-3 py-2 rounded-lg bg-amber-50/70 border border-amber-200/80 flex flex-wrap items-center justify-between gap-2">
                                <label className="inline-flex items-center gap-2 cursor-pointer text-[11px] font-bold text-amber-900">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(fld.preventDuplicate)}
                                    onChange={(e) =>
                                      updateField(stepIdx, secIdx, fldIdx, {
                                        preventDuplicate: e.target.checked,
                                      })
                                    }
                                    className="w-3.5 h-3.5 accent-[#1B8354] rounded"
                                  />
                                  <span>التحقق من عدم التكرار (منع إدخال نفس القيمة مرتين في هذا القسم)</span>
                                </label>
                                {fld.preventDuplicate && (
                                  <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-bold">
                                    قيمة فريدة
                                  </span>
                                )}
                              </div>
                            )}

                            {/* Extra Config Bar for TEXT (Regex Validation Presets + MaxLength <= 255) */}
                            {fld.type === "text" && (
                              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                                <div className="sm:col-span-5">
                                  <label className="block text-[10px] font-bold text-slate-600 mb-1">
                                    التحقق من الصيغة (Regular Expression)
                                  </label>
                                  <select
                                    value={fld.validationPreset || "NONE"}
                                    onChange={(e) =>
                                      updateField(stepIdx, secIdx, fldIdx, {
                                        validationPreset: e.target.value,
                                      })
                                    }
                                    className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white font-semibold"
                                  >
                                    {TEXT_VALIDATION_PRESETS.map((p) => (
                                      <option key={p.key} value={p.key}>
                                        {p.label}
                                      </option>
                                    ))}
                                  </select>
                                </div>

                                <div className="sm:col-span-3">
                                  <label className="block text-[10px] font-bold text-slate-600 mb-1">
                                    أقصى طول للحقل (1 - 255 حرف)
                                  </label>
                                  <input
                                    type="number"
                                    min={1}
                                    max={255}
                                    value={fld.maxLength ?? 255}
                                    onChange={(e) => {
                                      const raw = Number(e.target.value);
                                      const clamped = Number.isNaN(raw)
                                        ? 255
                                        : Math.min(Math.max(raw, 1), 255);
                                      updateField(stepIdx, secIdx, fldIdx, { maxLength: clamped });
                                    }}
                                    className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white font-mono"
                                  />
                                </div>

                                {fld.validationPreset === "CUSTOM" ? (
                                  <>
                                    <div className="sm:col-span-4">
                                      <label className="block text-[10px] font-bold text-slate-600 mb-1">
                                        التعبير النمطي المخصص (Custom Regex)
                                      </label>
                                      <input
                                        dir="ltr"
                                        value={fld.customRegex || ""}
                                        onChange={(e) =>
                                          updateField(stepIdx, secIdx, fldIdx, {
                                            customRegex: e.target.value,
                                          })
                                        }
                                        placeholder="مثال: ^[A-Z]{2}[0-9]{4}$"
                                        className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white font-mono text-[11px] text-left"
                                      />
                                    </div>
                                    <div className="sm:col-span-12">
                                      <label className="block text-[10px] font-bold text-slate-600 mb-1">
                                        رسالة الخطأ عند عدم المطابقة (اختياري)
                                      </label>
                                      <input
                                        value={fld.validationMessage || ""}
                                        onChange={(e) =>
                                          updateField(stepIdx, secIdx, fldIdx, {
                                            validationMessage: e.target.value,
                                          })
                                        }
                                        placeholder="مثال: يرجى إدخال الرمز بالصيغة الصحيحة (حرفين متبوعة بـ 4 أرقام)"
                                        className="w-full px-2.5 py-1.5 rounded border border-slate-300 bg-white"
                                      />
                                    </div>
                                  </>
                                ) : (
                                  <div className="sm:col-span-4">
                                    {(() => {
                                      const preset = TEXT_VALIDATION_PRESETS.find(
                                        (p) => p.key === (fld.validationPreset || "NONE")
                                      );
                                      if (!preset || preset.key === "NONE") {
                                        return (
                                          <div className="text-[11px] text-slate-400 pt-4">
                                            الحد الأقصى المسموح للنص القصير: 255 حرفاً.
                                          </div>
                                        );
                                      }
                                      return (
                                        <div className="pt-3">
                                          <div className="text-[10px] text-slate-500">
                                            مثال مقبول:{" "}
                                            <span className="font-mono font-bold text-[#1B8354]">
                                              {preset.example}
                                            </span>
                                          </div>
                                          <div
                                            dir="ltr"
                                            className="text-[10px] font-mono text-slate-400 truncate text-left"
                                          >
                                            {preset.pattern}
                                          </div>
                                        </div>
                                      );
                                    })()}
                                  </div>
                                )}
                              </div>
                            )}

                            {/* Extra Config Bar for MAP (Single or Multi-Coordinate Table) */}
                            {fld.type === "map" && (
                              <div className="p-3 rounded-lg bg-[#F0F7F4] border border-emerald-200 flex flex-wrap items-center justify-between gap-3">
                                <label className="inline-flex items-center gap-2 cursor-pointer font-bold text-[#146C43]">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(fld.allowMultipleCoords)}
                                    onChange={(e) =>
                                      updateField(stepIdx, secIdx, fldIdx, {
                                        allowMultipleCoords: e.target.checked,
                                      })
                                    }
                                    className="w-4 h-4 accent-[#1B8354] rounded"
                                  />
                                  <span>
                                    السماح بإدخال أكثر من إحداثية (تُعرض الإحداثيات في جدول أسفل الخريطة)
                                  </span>
                                </label>
                                <span className="text-[10px] text-slate-500">
                                  يحفظ النظام تلقائياً خط العرض (Lat) وخط الطول (Lng) عند النقر على الخريطة.
                                </span>
                              </div>
                            )}

                            {/* Extra Config Bar for DYNAMIC_SELECT */}
                            {fld.type === "dynamic_select" && (
                              <div className="p-3 rounded-lg bg-[#F0F7F4] border border-emerald-200 grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                                <div className="sm:col-span-3">
                                  <label className="block text-[10px] font-bold text-[#146C43] mb-1">
                                    <Database className="w-3 h-3 inline ml-1" />
                                    مصدر البيانات المتغيرة
                                  </label>
                                  <select
                                    value={fld.dynamicSourceType || "LOOKUP"}
                                    onChange={(e) =>
                                      updateField(stepIdx, secIdx, fldIdx, {
                                        dynamicSourceType: e.target.value as "LOOKUP" | "WSO2",
                                        ...(e.target.value === "WSO2" && !fld.integrationEndpoint
                                          ? {
                                              integrationEndpoint: "/api/mock-wso2/suppliers",
                                              integrationResponsePath: "data.items",
                                            }
                                          : {}),
                                      })
                                    }
                                    className="w-full px-2 py-1.5 rounded border border-emerald-300 bg-white font-semibold"
                                  >
                                    <option value="LOOKUP">جدول Lookups (قاعدة البيانات)</option>
                                    <option value="WSO2">تكامل خارجي (WSO2 API)</option>
                                  </select>
                                </div>

                                {(fld.dynamicSourceType || "LOOKUP") === "LOOKUP" ? (
                                  <div className="sm:col-span-5">
                                    <label className="block text-[10px] font-bold text-[#146C43] mb-1">
                                      جدول الـ Lookup
                                    </label>
                                    <select
                                      value={fld.lookupCategory || "regions"}
                                      onChange={(e) =>
                                        updateField(stepIdx, secIdx, fldIdx, {
                                          lookupCategory: e.target.value,
                                        })
                                      }
                                      className="w-full px-2 py-1.5 rounded border border-emerald-300 bg-white"
                                    >
                                      {lookupTables.map((tbl) => (
                                        <option key={tbl.code} value={tbl.code}>
                                          {tbl.name}
                                          {tbl.parentTableCode
                                            ? ` (مرتبط بـ ${tbl.parentTableCode})`
                                            : ""}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                ) : (
                                  <>
                                    <div className="sm:col-span-3">
                                      <label className="block text-[10px] font-bold text-[#146C43] mb-1">
                                        WSO2 Endpoint
                                      </label>
                                      <input
                                        dir="ltr"
                                        value={fld.integrationEndpoint || "/api/mock-wso2/suppliers"}
                                        onChange={(e) =>
                                          updateField(stepIdx, secIdx, fldIdx, {
                                            integrationEndpoint: e.target.value,
                                          })
                                        }
                                        className="w-full px-2 py-1.5 rounded border border-emerald-300 bg-white font-mono text-[11px]"
                                      />
                                    </div>
                                    <div className="sm:col-span-2">
                                      <label className="block text-[10px] font-bold text-[#146C43] mb-1">
                                        مسار القائمة (JSON)
                                      </label>
                                      <input
                                        dir="ltr"
                                        value={fld.integrationResponsePath || "data.items"}
                                        onChange={(e) =>
                                          updateField(stepIdx, secIdx, fldIdx, {
                                            integrationResponsePath: e.target.value,
                                          })
                                        }
                                        className="w-full px-2 py-1.5 rounded border border-emerald-300 bg-white font-mono text-[11px]"
                                      />
                                    </div>
                                  </>
                                )}

                                <div className="sm:col-span-4">
                                  <label className="block text-[10px] font-bold text-[#146C43] mb-1">
                                    معتمد على حقل آخر (تصفية مترابطة - اختياري)
                                  </label>
                                  <select
                                    value={fld.dependsOnFieldKey || ""}
                                    onChange={(e) =>
                                      updateField(stepIdx, secIdx, fldIdx, {
                                        dependsOnFieldKey: e.target.value || undefined,
                                      })
                                    }
                                    className="w-full px-2 py-1.5 rounded border border-emerald-300 bg-white"
                                  >
                                    <option value="">-- غير مرتبط بحقل آخر --</option>
                                    {allFieldKeys
                                      .filter((k) => k.key !== fld.key)
                                      .map((k) => (
                                        <option key={k.key} value={k.key}>
                                          {k.label} ({k.key})
                                        </option>
                                      ))}
                                  </select>
                                </div>
                              </div>
                            )}

                            {/* Extra Config Bar for INTEGRATION_DISPLAY (Read-only: WSO2 or SSO) */}
                            {fld.type === "integration_display" && (
                              <div className="p-3 rounded-lg bg-indigo-50 border border-indigo-200 grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                                <div className="sm:col-span-3">
                                  <label className="block text-[10px] font-bold text-indigo-800 mb-1">
                                    <Plug className="w-3 h-3 inline ml-1" />
                                    مصدر حقل العرض فقط
                                  </label>
                                  <select
                                    value={fld.readonlySourceType || "WSO2"}
                                    onChange={(e) => {
                                      const src = e.target.value as "WSO2" | "SSO";
                                      updateField(stepIdx, secIdx, fldIdx, {
                                        readonlySourceType: src,
                                        ...(src === "SSO" && !fld.ssoMapping
                                          ? { ssoMapping: "fullName" }
                                          : {}),
                                      });
                                    }}
                                    className="w-full px-2 py-1.5 rounded border border-indigo-300 bg-white font-semibold"
                                  >
                                    <option value="WSO2">تكامل خارجي (WSO2)</option>
                                    <option value="SSO">ربط بالدخول الموحد (SSO / نفاذ)</option>
                                  </select>
                                </div>

                                {(fld.readonlySourceType || "WSO2") === "SSO" ? (
                                  <div className="sm:col-span-9">
                                    <label className="block text-[10px] font-bold text-indigo-800 mb-1">
                                      الحقل المسترجع من الدخول الموحد (SSO / نفاذ)
                                    </label>
                                    <select
                                      value={fld.ssoMapping || "fullName"}
                                      onChange={(e) =>
                                        updateField(stepIdx, secIdx, fldIdx, {
                                          ssoMapping: e.target.value,
                                        })
                                      }
                                      className="w-full px-2.5 py-1.5 rounded border border-indigo-300 bg-white font-semibold"
                                    >
                                      <option value="fullName">اسم مقدم الطلب (fullName)</option>
                                      <option value="nationalId">رقم الهوية الوطنية (nationalId)</option>
                                      <option value="email">البريد الإلكتروني (email)</option>
                                      <option value="phone">رقم الجوال (phone)</option>
                                      <option value="orgName">اسم المنشأة / الجهة (orgName)</option>
                                      <option value="crNumber">الرقم الموحد للسجل التجاري (crNumber)</option>
                                      <option value="address">العنوان الوطني (address)</option>
                                      <option value="accountType">فئة الحساب (accountType)</option>
                                    </select>
                                  </div>
                                ) : (
                                  <>
                                    <div className="sm:col-span-3">
                                      <label className="block text-[10px] font-bold text-indigo-800 mb-1">
                                        موصل تكامل WSO2
                                      </label>
                                      <select
                                        value={fld.integrationConnectorId || ""}
                                        onChange={(e) => {
                                          const conn = connectors.find(
                                            (c) => c.id === e.target.value
                                          );
                                          updateField(stepIdx, secIdx, fldIdx, {
                                            integrationConnectorId: conn?.id || undefined,
                                            integrationEndpoint:
                                              conn?.endpointPath || fld.integrationEndpoint,
                                            integrationResponsePath:
                                              conn?.responseMapping?.[0]?.sourcePath ||
                                              fld.integrationResponsePath ||
                                              "data.crStatus",
                                          });
                                        }}
                                        className="w-full px-2 py-1.5 rounded border border-indigo-300 bg-white font-semibold"
                                      >
                                        <option value="">-- اختر موصل WSO2 --</option>
                                        {connectors.map((c) => (
                                          <option key={c.id} value={c.id}>
                                            {c.name}
                                          </option>
                                        ))}
                                      </select>
                                    </div>

                                    <div className="sm:col-span-2">
                                      <label className="block text-[10px] font-bold text-indigo-800 mb-1">
                                        Endpoint Path
                                      </label>
                                      <input
                                        dir="ltr"
                                        value={fld.integrationEndpoint || "/api/mock-wso2/cr-verify"}
                                        onChange={(e) =>
                                          updateField(stepIdx, secIdx, fldIdx, {
                                            integrationEndpoint: e.target.value,
                                          })
                                        }
                                        className="w-full px-2 py-1.5 rounded border border-indigo-300 bg-white font-mono text-[11px]"
                                      />
                                    </div>

                                    <div className="sm:col-span-2">
                                      <label className="block text-[10px] font-bold text-indigo-800 mb-1">
                                        مسار القيمة (JSON)
                                      </label>
                                      <input
                                        dir="ltr"
                                        value={fld.integrationResponsePath || "data.crStatus"}
                                        onChange={(e) =>
                                          updateField(stepIdx, secIdx, fldIdx, {
                                            integrationResponsePath: e.target.value,
                                          })
                                        }
                                        placeholder="data.crStatus"
                                        className="w-full px-2 py-1.5 rounded border border-indigo-300 bg-white font-mono text-[11px]"
                                      />
                                    </div>

                                    <div className="sm:col-span-2">
                                      <label className="block text-[10px] font-bold text-indigo-800 mb-1">
                                        يُحدّث عند تغيير حقل
                                      </label>
                                      <select
                                        value={fld.integrationTriggerFieldKey || ""}
                                        onChange={(e) =>
                                          updateField(stepIdx, secIdx, fldIdx, {
                                            integrationTriggerFieldKey:
                                              e.target.value || undefined,
                                          })
                                        }
                                        className="w-full px-2 py-1.5 rounded border border-indigo-300 bg-white"
                                      >
                                        <option value="">تلقائي عند الفتح</option>
                                        {allFieldKeys
                                          .filter((k) => k.key !== fld.key)
                                          .map((k) => (
                                            <option key={k.key} value={k.key}>
                                              {k.label}
                                            </option>
                                          ))}
                                      </select>
                                    </div>
                                  </>
                                )}
                              </div>
                            )}
                          </div>
                          );
                        })}
                      </div>
                    </div>
                    );
                  })}
                </div>
              </div>
              );
            })}

            {/* Tab 2 Footer: Prev + Save & Next */}
            <div className="pt-5 border-t border-slate-200 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setActiveTab("card")}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-bold hover:bg-slate-50 cursor-pointer"
              >
                <ArrowRight className="w-4 h-4" />
                <span>السابق (بطاقة الخدمة)</span>
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave("rules")}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-[#1B8354] hover:bg-[#146C43] text-white text-xs font-bold shadow-xs transition cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? "جاري الحفظ..." : "حفظ والانتقال للتالي (المحرر المتقدم)"}</span>
                <ArrowLeft className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* TAB 3: GENERAL ELIGIBILITY RULES & ADVANCED BUSINESS RULES EDITOR */}
        {activeTab === "rules" && (
          <div className="space-y-6">
            <ServiceEligibilityEditor
              currentServiceId={activeServiceId}
              beneficiaryTypes={beneficiaryTypes}
              value={eligibilityRules}
              onChange={setEligibilityRules}
              feesText={fees}
              formSchema={formSchema}
              lookupTables={lookupTables}
              connectors={connectors}
              onJumpToCardFees={() => setActiveTab("card")}
            />

            <AdvancedRulesEditor
              formSchema={formSchema}
              rules={businessRules}
              onChange={setBusinessRules}
            />

            {/* Tab 3 Footer: Prev + Save & Next */}
            <div className="pt-5 border-t border-slate-200 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => setActiveTab("form")}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-bold hover:bg-slate-50 cursor-pointer"
              >
                <ArrowRight className="w-4 h-4" />
                <span>السابق (مصمم النموذج)</span>
              </button>

              <button
                type="button"
                disabled={saving}
                onClick={() => handleSave("workflow")}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-[#1B8354] hover:bg-[#146C43] text-white text-xs font-bold shadow-xs transition cursor-pointer"
              >
                <Save className="w-4 h-4" />
                <span>{saving ? "جاري الحفظ..." : "حفظ والانتقال للتالي (مسار العمل)"}</span>
                <ArrowLeft className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        {/* TAB 4: SELECT & PREVIEW APPROVED WORKFLOW (READ-ONLY) */}
        {activeTab === "workflow" && (() => {
          const selectedWf = stateWorkflows.find((w) => w.id === workflowId);
          const colorCls: Record<string, string> = {
            green: "bg-[#1B8354] text-white",
            amber: "bg-[#F5B014] text-slate-900",
            slate: "bg-[#64748B] text-white",
            red: "bg-[#DC3545] text-white",
            indigo: "bg-indigo-600 text-white",
          };

          return (
            <div className="space-y-6 text-xs">
              {/* Workflow Selector Card */}
              <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-extrabold text-[#1B8354] flex items-center gap-2">
                      <GitBranch className="w-5 h-5" />
                      اختيار مسار العمل المعتمد للخدمة
                    </h2>
                    <p className="text-slate-500 mt-1">
                      اختر أحد مسارات العمل المعرّفة مركزياً، وسيظهر لك المسار الكامل بمراحله
                      وإجراءاته وصلاحياته للعرض فقط أدناه.
                    </p>
                  </div>
                  <Link
                    href="/admin/workflows"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-white hover:border-[#1B8354] text-slate-700 font-bold"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-[#1B8354]" />
                    إدارة وتعديل مسارات العمل
                  </Link>
                </div>

                <div className="max-w-xl">
                  <label className="block font-bold text-slate-700 mb-1.5">
                    مسار العمل المرتبط بالخدمة *
                  </label>
                  <select
                    value={workflowId}
                    onChange={(e) => setWorkflowId(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-sm font-bold text-slate-900 focus:outline-none focus:border-[#1B8354]"
                  >
                    <option value="">-- اختر مسار العمل من القائمة --</option>
                    {stateWorkflows.map((wf) => (
                      <option key={wf.id} value={wf.id}>
                        {wf.nameAr} ({wf.stages?.length || 0} مراحل)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Full Read-Only Preview of Selected Workflow */}
              {selectedWf ? (
                <div className="space-y-5">
                  {/* Horizontal Visual Flow Strip */}
                  <div className="bg-[#F0F7F4] rounded-xl border border-emerald-200 p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-[11px] font-bold text-[#146C43]">
                          معاينة مسار العمل المختار (للعرض فقط):
                        </span>
                        <h3 className="text-base font-extrabold text-slate-900 mt-0.5">
                          {selectedWf.nameAr}
                        </h3>
                      </div>
                      <span className="px-3 py-1 rounded-full bg-white border border-emerald-200 text-[#1B8354] font-bold">
                        {selectedWf.stages.length} مراحل
                      </span>
                    </div>

                    <div className="flex items-center gap-2 overflow-x-auto pb-1">
                      {selectedWf.stages.map((st, i) => {
                        const isBranch = !isForwardWorkflowStage(st);
                        return (
                          <React.Fragment key={st.id}>
                            <div
                              className={`shrink-0 px-3.5 py-2 rounded-lg border bg-white flex items-center gap-2 ${
                                isBranch
                                  ? "border-dashed border-amber-400 bg-amber-50"
                                  : st.isEnd
                                    ? "border-slate-400"
                                    : "border-emerald-200"
                              }`}
                            >
                              <span
                                className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                                  isBranch
                                    ? "bg-amber-500 text-white"
                                    : st.isEnd
                                      ? "bg-slate-800 text-white"
                                      : "bg-[#1B8354] text-white"
                                }`}
                              >
                                {i + 1}
                              </span>
                              <span className="font-bold text-slate-800 whitespace-nowrap">
                                {st.nameAr}
                              </span>
                              {isBranch && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold whitespace-nowrap">
                                  فرع
                                </span>
                              )}
                            </div>
                            {i < selectedWf.stages.length - 1 && (
                              <ArrowLeft className="w-4 h-4 text-emerald-500 shrink-0" />
                            )}
                          </React.Fragment>
                        );
                      })}
                    </div>
                  </div>

                  {/* Detailed Read-Only Stage Cards */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {selectedWf.stages.map((st, i) => {
                      const isBranch = !isForwardWorkflowStage(st);
                      return (
                      <div
                        key={st.id}
                        className={`rounded-xl border p-5 space-y-3 ${
                          isBranch
                            ? "bg-amber-50/60 border-dashed border-amber-400"
                            : "bg-white border-slate-200"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <span
                              className={`w-7 h-7 rounded-full flex items-center justify-center font-bold text-white shrink-0 ${
                                isBranch
                                  ? "bg-amber-500"
                                  : st.isEnd
                                    ? "bg-slate-800"
                                    : st.actorType === "WSO2"
                                      ? "bg-indigo-600"
                                      : "bg-[#1B8354]"
                              }`}
                            >
                              {i + 1}
                            </span>
                            <div>
                              <h4 className="font-bold text-slate-900 text-sm">{st.nameAr}</h4>
                              <div className="flex flex-wrap gap-1.5 mt-1">
                                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-bold">
                                  {st.actorType === "WSO2"
                                    ? "تكامل آلي WSO2"
                                    : st.actorType === "APPLICANT" ||
                                        st.actorType === "BENEFICIARY"
                                      ? "المستفيد"
                                      : st.actorType === "SYSTEM"
                                        ? "النظام"
                                        : "موظفو الإدارة"}
                                </span>
                                {st.isStart && (
                                  <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-700 text-[10px] font-bold">
                                    مرحلة بداية
                                  </span>
                                )}
                                {st.isEnd && (
                                  <span className="px-2 py-0.5 rounded bg-slate-800 text-white text-[10px] font-bold">
                                    مرحلة نهاية
                                  </span>
                                )}
                                {isBranch && (
                                  <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                                    فرع عن المسار الأمامي (إعادة / رفض / إلغاء)
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>

                        {/* Authorized Groups */}
                        {st.actors.length > 0 && (
                          <div className="pt-2 border-t border-slate-100">
                            <div className="text-[10px] text-slate-400 font-bold mb-1.5">
                              المجموعات المخوّلة:
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {st.actors.map((a) => (
                                <span
                                  key={a.id}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#F0F7F4] text-[#146C43] text-[11px] font-semibold"
                                >
                                  <UserCheck className="w-3 h-3" />
                                  {a.group.nameAr}
                                </span>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Transitions */}
                        {st.transitions.length > 0 && (
                          <div className="pt-2 border-t border-slate-100 space-y-1.5">
                            <div className="text-[10px] text-slate-400 font-bold">
                              الإجراءات والانتقالات:
                            </div>
                            {st.transitions.map((tr) => (
                              <div
                                key={tr.id}
                                className="flex items-center justify-between gap-2 text-[11px] bg-slate-50 px-2.5 py-1.5 rounded-lg"
                              >
                                <span
                                  className={`px-2.5 py-0.5 rounded font-bold ${
                                    colorCls[tr.actionColor] || colorCls.green
                                  }`}
                                >
                                  {tr.actionNameAr}
                                </span>
                                <span className="text-slate-500 flex items-center gap-1 font-semibold">
                                  <ArrowLeft className="w-3 h-3 text-slate-400" />
                                  {tr.toStageNameAr || tr.toStageCode}
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div className="bg-white rounded-xl border border-dashed border-slate-300 p-10 text-center text-slate-500">
                  يرجى اختيار مسار عمل من القائمة أعلاه لمعاينة مراحله الكاملة.
                </div>
              )}

              {/* Tab 3 Footer: Prev + Save draft/edits (launch is separate) */}
              <div className="pt-5 border-t border-slate-200 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setActiveTab("form")}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-bold hover:bg-slate-50 cursor-pointer"
                >
                  <ArrowRight className="w-4 h-4" />
                  <span>السابق (مصمم النموذج)</span>
                </button>

                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleSave()}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-[#1B8354] hover:bg-[#146C43] text-white text-xs font-bold shadow-xs transition cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>{saving ? "جاري الحفظ..." : isEdit ? "حفظ التعديلات" : "حفظ كمسودة"}</span>
                </button>
              </div>
            </div>
          );
        })()}
      </section>

      {/* Copy Form Modal (Full or Partial) */}
      <CopyFormModal
        open={copyModalOpen}
        currentServiceId={activeServiceId}
        onClose={() => setCopyModalOpen(false)}
        onApply={handleCopyFormApply}
      />
    </div>
  );
}
