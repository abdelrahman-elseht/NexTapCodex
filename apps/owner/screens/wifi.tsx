// Owns the owner's Wi-Fi setup screen: the same network and visitor-form editor the page editor opens, shown as a full screen.
// Excludes the editor itself (live-editor/editors/wifi-form-editor.tsx) and visitor leads (leads.tsx).
import { useState } from "react";
import { Link } from "react-router-dom";
import { DoneReport } from "./live-editor/editors/done-result";
import { WifiFormEditor } from "./live-editor/editors/wifi-form-editor";
import { labels, PageHeader } from "../ui";
import type { ContextProps } from "../types";

export default function WifiSettings({ businessId, pageId, locale }: ContextProps) {
  // Remounting the editor reloads the saved values, both after a save and when the owner discards changes.
  const [version, setVersion] = useState(0);
  const [notice, setNotice] = useState("");
  const en = locale === "en";
  return (
    <div data-testid="owner-main" data-page="owner-wifi">
      <PageHeader
        title={labels[locale].wifi}
        description={en
          ? "Set the guest network and the details visitors fill in before they see the password."
          : "اضبط شبكة العملاء والبيانات التي يملؤها الزائر قبل أن يرى كلمة المرور."}
      />
      {notice && <p role="status" className="mb-3 text-sm">{notice}</p>}
      <section aria-label={en ? "Guest Wi-Fi" : "واي فاي العملاء"} className="rounded-xl border bg-card">
          <WifiFormEditor
            key={version}
            ctx={{ businessId, pageId, locale }}
            onDraftRevision={() => undefined}
            onSaved={() => {
              setNotice(en ? "Wi-Fi saved. Publish the page to show the change to customers." : "تم حفظ الواي فاي. انشر الصفحة لتظهر التغييرات للعملاء.");
              setVersion((value) => value + 1);
            }}
            onCancel={() => { setNotice(""); setVersion((value) => value + 1); }}
          />
      </section>
      <DoneReport />
      <p className="mt-3 text-sm text-muted-foreground">
        {en ? "Visitors who fill in the form appear in " : "الزوار الذين يملؤون النموذج يظهرون في "}
        <Link className="underline" to="../leads" relative="path">{labels[locale].leads}</Link>.
      </p>
    </div>
  );
}
