import { ownerRequest, ownerGet, ownerPost, ownerPut, ownerPath } from "../api";
// Owner route screen; route behavior and markup are kept local to this module.
// Owns owner workspace navigation and route composition; feature APIs and screens live in this module.
import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";
import { EmptyState, LoadingState, ErrorState } from "@/apps/shared/data-state";
import { Button } from "@/apps/shared/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/apps/shared/components/ui/alert";

import { Badge } from "@/apps/shared/components/ui/badge";

import { labels, asError, PageHeader, Frame } from "../ui";
import type { ContextProps, Draft } from "../types";
import { OwnerProfileSectionEditor, ownerProfileSectionValidation } from "@/apps/owner/profile-section-editor";

export default function PagesEditor({ businessId, pageId, locale }: ContextProps) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [selected, setSelected] = useState("");
  const [content, setContent] = useState<unknown>({});
  const validationMessage = selected ? ownerProfileSectionValidation(selected, content, locale) : null;
  async function load() {
    setLoading(true);
    setError(null);
    try {
      const next = await ownerGet<Draft>(businessId, pageId, "/draft");
      setDraft(next);
      setSelected((value) => value || next.sections[0]?.kind || "");
      setContent(next.sections.find(
        (section) => section.kind === (selected || next.sections[0]?.kind),
      )?.content ?? {});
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
    if (!draft || !selected) return;
    const validation = ownerProfileSectionValidation(selected, content, locale);
    if (validation) {
      setNotice(validation);
      return;
    }
    setSaving(true);
    setNotice("");
    try {
      const result = await ownerPut<{ revision: number }>(
        businessId,
        pageId,
        `/sections/${encodeURIComponent(selected)}`,
        { expectedRevision: draft.draftRevision, content },
      );
      setDraft({
        ...draft,
        draftRevision: result.revision,
        sections: draft.sections.map((section) =>
          section.kind === selected ? { ...section, content } : section,
        ),
      });
      setNotice(locale === "en" ? "Draft saved." : "تم حفظ المسودة.");
    } catch (e) {
      setNotice(asError(e).message);
    } finally {
      setSaving(false);
    }
  }
  async function publish() {
    if (!draft) return;
    setSaving(true);
    setNotice("");
    try {
      await ownerPost(businessId, pageId, "/publish", {
        expectedDraftRevision: draft.draftRevision,
        operationId: crypto.randomUUID(),
        idempotencyKey: crypto.randomUUID(),
      });
      setNotice(
        locale === "en"
          ? "Publication request accepted."
          : "تم قبول طلب النشر.",
      );
    } catch (e) {
      setNotice(asError(e).message);
    } finally {
      setSaving(false);
    }
  }
  return (
    <div data-testid="owner-main" data-page="owner-pages">
      <PageHeader
        title={labels[locale].pages}
        description={
          locale === "en"
            ? "Change what your page shows. Your changes stay hidden until you tap Publish."
            : "غيّر ما تعرضه صفحتك. تبقى تغييراتك مخفية حتى تضغط نشر."
        }
        actions={
          <>
            <Button type="button" variant="outline" onClick={() => void load()}>
              <ExternalLink aria-hidden="true" />
              {locale === "en" ? "Preview unavailable" : "المعاينة غير متاحة"}
            </Button>
            <Button
              type="button"
              onClick={() => void publish()}
              disabled={!draft || saving}
            >
              {locale === "en" ? "Publish whole page" : "نشر الصفحة كاملة"}
            </Button>
          </>
        }
      />
      {notice && (
        <p
          role="status"
          aria-live="polite"
          className="mb-4 text-sm text-muted-foreground"
        >
          {notice}
        </p>
      )}
      {loading ? (
        <LoadingState label={locale === "ar" ? "جارٍ تحميل أقسام الصفحة" : "Loading page sections"} />
      ) : error ? (
        <ErrorState
          error={{ code: "draft_load_failed", message: error.message }}
          onRetry={() => void load()}
        />
      ) : !draft?.sections.length ? (
        <EmptyState
          title={
            locale === "en"
              ? "No editable sections"
              : "لا توجد أقسام قابلة للتحرير"
          }
          description={
            locale === "en"
              ? "Ask NexTap support to set up your page."
              : "اطلب من دعم NexTap إعداد صفحتك."
          }
        />
      ) : (
        <div className="grid min-w-0 gap-4 xl:grid-cols-[16rem_minmax(0,1fr)]">
          <Frame title={locale === "en" ? "Page sections" : "أقسام الصفحة"}>
            <div className="grid gap-1">
              {draft.sections.map((section) => (
                <div
                  key={section.kind}
                  className="flex min-w-0 items-center gap-1"
                >
                  <Button
                    type="button"
                    variant={selected === section.kind ? "secondary" : "ghost"}
                    className="min-w-0 flex-1 justify-start"
                    onClick={() => {
                      setSelected(section.kind);
                      setContent(section.content ?? {});
                    }}
                  >
                    {section.kind}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    aria-label={`${section.enabled ? "Hide" : "Show"} ${section.kind}`}
                    onClick={async () => {
                      try {
                        const result = await ownerRequest<{ revision: number }>(
                          ownerPath(
                            businessId,
                            pageId,
                            `/sections/${encodeURIComponent(section.kind)}/visibility`,
                          ),
                          {
                            method: "PATCH",
                            body: JSON.stringify({
                              expectedRevision: draft.draftRevision,
                              enabled: !section.enabled,
                            }),
                          },
                        );
                        setDraft({
                          ...draft,
                          draftRevision: result.revision,
                          sections: draft.sections.map((item) =>
                            item.kind === section.kind
                              ? { ...item, enabled: !item.enabled }
                              : item,
                          ),
                        });
                      } catch (e) {
                        setNotice(asError(e).message);
                      }
                    }}
                  >
                    <Badge variant="secondary">
                      {section.enabled
                        ? locale === "en"
                          ? "Visible"
                          : "ظاهر"
                        : locale === "en"
                          ? "Hidden"
                          : "مخفي"}
                    </Badge>
                  </Button>
                </div>
              ))}
            </div>
          </Frame>
          <div className="grid content-start gap-4">
            <Frame title={selected || (locale === "en" ? "Section" : "القسم")}>
              <div className="grid gap-3">
                <p className="text-sm text-muted-foreground">
                  {locale === "en"
                    ? "Edit the section data. English and Arabic values stay together in this draft."
                    : "حرر بيانات القسم. تبقى القيم الإنجليزية والعربية معاً في هذه المسودة."}
                </p>
                <OwnerProfileSectionEditor
                  kind={selected}
                  value={content}
                  locale={locale}
                  onChange={setContent}
                />
                {validationMessage && (
                  <p role="status" className="text-sm text-destructive">{validationMessage}</p>
                )}
                <Button
                  type="button"
                  onClick={() => void save()}
                  disabled={saving || Boolean(validationMessage)}
                >
                  {saving
                    ? locale === "en"
                      ? "Saving…"
                      : "جار الحفظ…"
                    : locale === "en"
                      ? "Save draft"
                      : "حفظ المسودة"}
                </Button>
              </div>
            </Frame>
            <Alert>
              <AlertTitle>
                {locale === "en"
                  ? "Preview needs an owner endpoint"
                  : "المعاينة تحتاج إلى نقطة نهاية للمالك"}
              </AlertTitle>
              <AlertDescription>
                {locale === "en"
                  ? "The current service does not expose owner preview, conflict reapply, or publication progress details."
                  : "لا توفر الخدمة الحالية معاينة للمالك أو إعادة تطبيق التعارض أو تفاصيل تقدم النشر."}
              </AlertDescription>
            </Alert>
          </div>
        </div>
      )}
    </div>
  );
}

