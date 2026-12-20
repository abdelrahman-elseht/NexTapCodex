// Owns the welcome step: a warm greeting and the owner's name. Excludes saving the name (use-onboarding.ts saveName).
import { Input } from "@/apps/shared/components/ui/input";
import type { OnboardingCopy } from "../copy";

export function WelcomeStep({ t, name, onName }: { t: OnboardingCopy; name: string; onName: (value: string) => void }) {
  return (
    <div className="grid gap-4 pt-4">
      <div className="grid gap-2">
        <h1 className="text-2xl font-semibold leading-snug">{t.welcome.title}</h1>
        <p className="text-base leading-relaxed text-muted-foreground">{t.welcome.body}</p>
      </div>
      <div className="grid gap-1.5">
        <label htmlFor="ob-name" className="text-sm font-semibold">{t.welcome.nameLabel}</label>
        <Input id="ob-name" dir="auto" autoComplete="name" value={name} className="h-12 rounded-[10px] px-3 text-base" onChange={(event) => onName(event.target.value)} />
      </div>
    </div>
  );
}
