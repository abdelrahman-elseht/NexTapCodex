// Owns the crash guard around one open editor body: a failing editor shows one plain sentence and never blanks the app.
// Excludes editor logic and saving; the screen resets it by changing the key when another target opens.
import type { ReactNode } from "react";
import { ErrorBoundary } from "@/apps/shared/screen-error";
import { pick, type Locale } from "./copy";

export function EditorErrorBoundary({ locale, resetKey, children }: { locale: Locale; resetKey: string; children: ReactNode }) {
  const fallback = (
    <p role="alert" className="text-sm text-destructive">
      {pick(locale, "This editor could not open. Close it and try again.", "تعذر فتح هذا المحرر. أغلقه وحاول مرة أخرى.")}
    </p>
  );
  return <ErrorBoundary resetKey={resetKey} fallback={fallback}>{children}</ErrorBoundary>;
}
