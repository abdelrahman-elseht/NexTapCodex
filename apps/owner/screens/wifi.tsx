// Owner route screen; route behavior and markup are kept local to this module.
// Owns owner workspace navigation and route composition; feature APIs and screens live in this module.
import { useEffect, useState } from "react";
import { EmptyState, LoadingState, ErrorState } from "@/apps/shared/data-state";
import { Button } from "@/apps/shared/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/apps/shared/components/ui/alert";
import { ownerGet, ownerPut } from "../api";
import { labels, asError, PageHeader, Frame } from "../ui";
import type { ContextProps } from "../types";
import { Input } from "@/apps/shared/components/ui/input";

export default function WifiSettings({ businessId, pageId, locale }: ContextProps) {
  const [form, setForm] = useState<{
    revision: number;
    assigned: boolean;
    enabled: boolean;
    retentionDays: number;
    fields: Array<{
      name: string;
      type: string;
      required: boolean;
      label: string;
    }>;
  } | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  async function load() {
    setLoading(true);
    setError(null);
    try {
      setForm(await ownerGet(businessId, pageId, "/wifi-form"));
    } catch (e) {
      setError(asError(e));
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void load();
  }, [businessId, pageId]);
  async function save() {
    if (!form) return;
    setSaving(true);
    setNotice("");
    try {
      const result = await ownerPut<{ revision: number }>(
        businessId,
        pageId,
        "/wifi-form",
        form,
      );
      setForm({ ...form, revision: result.revision });
      setNotice(
        locale === "en"
          ? "Wi-Fi form settings saved."
          : "تم حفظ إعدادات نموذج Wi-Fi.",
      );
    } catch (e) {
      setNotice(asError(e).message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <div data-testid="owner-main" data-page="owner-wifi">
      <PageHeader
        title={labels[locale].wifi}
        description={
          locale === "en"
            ? "Configure the visitor Wi-Fi form and the fields it collects."
            : "اضبط نموذج Wi-Fi للزوار والحقول التي يجمعها."
        }
      />
      {notice && (
        <p role="status" className="mb-3 text-sm">
          {notice}
        </p>
      )}
      {loading ? (
        <LoadingState label="Loading Wi-Fi form" />
      ) : error ? (
        <ErrorState
          error={{ code: "wifi_form_unavailable", message: error.message }}
          onRetry={() => void load()}
        />
      ) : form ? (
        <div className="grid gap-4">
          <Frame title={locale === "en" ? "Form access" : "الوصول إلى النموذج"}>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={form.enabled}
                  disabled={!form.assigned}
                  onChange={(e) =>
                    setForm({ ...form, enabled: e.target.checked })
                  }
                />
                {locale === "en" ? "Enable Wi-Fi form" : "تفعيل نموذج Wi-Fi"}
              </label>
              <label className="grid gap-1 text-sm">
                {locale === "en"
                  ? "Lead retention (days)"
                  : "مدة الاحتفاظ (أيام)"}
                <Input
                  type="number"
                  min={1}
                  max={7}
                  value={form.retentionDays}
                  onChange={(e) =>
                    setForm({ ...form, retentionDays: Number(e.target.value) })
                  }
                />
              </label>
            </div>
            {!form.assigned && (
              <Alert className="mt-4">
                <AlertTitle>
                  {locale === "en"
                    ? "Page is not assigned"
                    : "الصفحة غير معينة"}
                </AlertTitle>
                <AlertDescription>
                  {locale === "en"
                    ? "This page is not assigned to the Wi-Fi form service. No settings can be saved."
                    : "هذه الصفحة غير معينة لخدمة نموذج Wi-Fi. لا يمكن حفظ الإعدادات."}
                </AlertDescription>
              </Alert>
            )}
          </Frame>
          <Frame title={locale === "en" ? "Visitor fields" : "حقول الزائر"}>
            <div className="grid gap-3">
              {form.fields.map((field, index) => (
                <div
                  key={field.name}
                  className="grid gap-2 border-b pb-3 sm:grid-cols-[1fr_9rem_auto]"
                >
                  <label className="grid gap-1 text-xs text-muted-foreground">
                    {field.name}
                    <Input
                      value={field.label}
                      aria-label={`${field.name} label`}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          fields: form.fields.map((item, i) =>
                            i === index
                              ? { ...item, label: e.target.value }
                              : item,
                          ),
                        })
                      }
                    />
                  </label>
                  <p className="self-center text-sm">{field.type}</p>
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={field.required}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          fields: form.fields.map((item, i) =>
                            i === index
                              ? { ...item, required: e.target.checked }
                              : item,
                          ),
                        })
                      }
                    />
                    {locale === "en" ? "Required" : "مطلوب"}
                  </label>
                </div>
              ))}
              {!form.fields.length && (
                <EmptyState
                  title={
                    locale === "en"
                      ? "No visitor fields"
                      : "لا توجد حقول للزائر"
                  }
                  description={
                    locale === "en"
                      ? "Field creation is not included in the current editor."
                      : "إنشاء الحقول غير متاح في المحرر الحالي."
                  }
                />
              )}
              <Button
                type="button"
                onClick={() => void save()}
                disabled={saving || !form.assigned}
              >
                {saving
                  ? locale === "en"
                    ? "Saving…"
                    : "جار الحفظ…"
                  : locale === "en"
                    ? "Save Wi-Fi form"
                    : "حفظ نموذج Wi-Fi"}
              </Button>
            </div>
          </Frame>
          <Alert>
            <AlertTitle>
              {locale === "en" ? "Visitor request boundary" : "حدود طلب الزائر"}
            </AlertTitle>
            <AlertDescription>
              {locale === "en"
                ? "Skipping the visitor form makes zero Worker calls. Submitting makes one authorized, idempotent request; profile taps never send leads."
                : "تخطي نموذج الزائر لا يرسل أي طلب. الإرسال ينفذ طلباً واحداً مصرحاً ومحمياً من التكرار؛ نقرات الملف لا ترسل بيانات العملاء."}
            </AlertDescription>
          </Alert>
        </div>
      ) : null}
    </div>
  );
}

