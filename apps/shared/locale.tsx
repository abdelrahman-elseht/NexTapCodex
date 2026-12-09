import { createContext, useContext, useEffect, type ReactNode } from "react";

export type Locale = "en" | "ar";
const LocaleContext = createContext<Locale>("en");

export function LocaleProvider({
  locale,
  children,
}: {
  locale: Locale;
  children: ReactNode;
}) {
  useEffect(() => {
    const root = document.documentElement;
    const previousLanguage = root.getAttribute("lang");
    const previousDirection = root.getAttribute("dir");

    root.lang = locale;
    root.dir = locale === "ar" ? "rtl" : "ltr";

    return () => {
      if (previousLanguage === null) root.removeAttribute("lang");
      else root.lang = previousLanguage;

      if (previousDirection === null) root.removeAttribute("dir");
      else root.dir = previousDirection;
    };
  }, [locale]);

  return (
    <LocaleContext.Provider value={locale}>
      <div lang={locale} dir={locale === "ar" ? "rtl" : "ltr"}>
        {children}
      </div>
    </LocaleContext.Provider>
  );
}

export function useLocale() {
  return useContext(LocaleContext);
}
