// Owns the services step: the service cards the brand assistant offers (seen in the photos, or suggested), each a checkbox card that
// expands inline once ticked (name, description, button wording, what the button opens and its number or link), plus the owner's own
// cards. A WhatsApp button with no number of its own follows the main WhatsApp number. Excludes the rules (services.ts) and the actions (use-services.ts).
import { Trash2 } from "lucide-react";
import { Button } from "@/apps/shared/components/ui/button";
import { Input } from "@/apps/shared/components/ui/input";
import { Textarea } from "@/apps/shared/components/ui/textarea";
import type { ProfileModel, ProfileService } from "@/apps/owner/screens/live-editor/profile-model";
import { CheckCard, INPUT_CLASS, Labeled } from "../check-card";
import type { OnboardingCopy } from "../copy";
import { webAddress } from "../quick-actions";
import { actionOf, addressShown, nameOf, SERVICE_ACTIONS, SERVICE_LIMITS, serviceById, serviceIdOf, withAction, withAddress, withTexts } from "../services";
import type { Locale, ServiceOption } from "../types";

type Props = {
  t: OnboardingCopy; locale: Locale; model: ProfileModel; options: ServiceOption[]; writing: ReadonlySet<string>; failed: ReadonlySet<string>;
  onTick: (option: ServiceOption) => void; onAdd: () => void; onChange: (service: ProfileService) => void; onRemove: (id: string) => void;
};

function Details({ t, service, model, onChange, onRemove, own }: { t: OnboardingCopy; service: ProfileService; model: ProfileModel; onChange: (service: ProfileService) => void; onRemove: () => void; own: boolean }) {
  const s = t.services;
  const action = actionOf(service, model);
  const shown = addressShown(service, model);
  const followsMain = action !== "link" && !service.cta?.address?.trim();
  return (
    <>
      {own && <Labeled label={s.fields.title}><Input dir="auto" value={service.title} maxLength={SERVICE_LIMITS.title} className={INPUT_CLASS} onChange={(event) => onChange(withTexts(service, { title: event.target.value }))} /></Labeled>}
      <Labeled label={s.fields.description}><Textarea dir="auto" value={service.description} maxLength={SERVICE_LIMITS.description} onChange={(event) => onChange(withTexts(service, { description: event.target.value }))} /></Labeled>
      <Labeled label={s.fields.button}><Input dir="auto" value={service.actionLabel ?? ""} maxLength={SERVICE_LIMITS.action} className={INPUT_CLASS} onChange={(event) => onChange(withTexts(service, { actionLabel: event.target.value }))} /></Labeled>
      <div className="grid gap-1.5" role="group" aria-label={s.fields.action}>
        <span className="text-sm font-semibold">{s.fields.action}</span>
        <div className="grid grid-cols-3 gap-1.5">
          {SERVICE_ACTIONS.map((item) => (
            <Button key={item} type="button" size="touch" variant={action === item ? "default" : "outline"} aria-pressed={action === item} onClick={() => onChange(withAction(service, item))}>{s.actions[item]}</Button>
          ))}
        </div>
      </div>
      <Labeled label={action === "link" ? s.fields.link : s.fields.number} {...(followsMain ? { note: s.main } : {})}>
        <Input dir="ltr" inputMode={action === "link" ? "url" : "tel"} value={shown} className={INPUT_CLASS}
          onChange={(event) => onChange(withAddress(service, model, event.target.value))}
          onBlur={(event) => { const link = action === "link" ? webAddress(event.target.value) : ""; if (link && link !== event.target.value) onChange(withAddress(service, model, link)); }} />
      </Labeled>
      {own && <Button type="button" variant="ghost" size="touch" className="justify-self-start text-red-800" onClick={onRemove}><Trash2 aria-hidden="true" />{s.removeCard}</Button>}
    </>
  );
}

export function ServicesStep({ t, locale, model, options, writing, failed, onTick, onAdd, onChange, onRemove }: Props) {
  const optionIds = new Set(options.map((option) => serviceIdOf(option.id)));
  const own = model.services.filter((service) => !optionIds.has(service.id));
  const source = (option: ServiceOption) => t.services.source[option.source];
  return (
    <div className="grid gap-3">
      <h1 className="text-xl font-semibold leading-snug">{t.services.title}</h1>
      <p className="text-sm text-muted-foreground">{t.services.pick}</p>
      {options.map((option) => {
        const id = serviceIdOf(option.id);
        const service = serviceById(model, id);
        return (
          <CheckCard key={option.id} id={id} checked={Boolean(service)} onChange={() => onTick(option)} title={nameOf(option, locale)} note={source(option)}
            {...(writing.has(id) ? { status: t.services.writing } : failed.has(id) ? { status: t.services.writeFailed } : {})}>
            {service && <Details t={t} service={service} model={model} own={false} onChange={onChange} onRemove={() => onRemove(id)} />}
          </CheckCard>
        );
      })}
      {own.map((service) => (
        <CheckCard key={service.id} id={service.id} checked title={service.title || t.services.untitled} onChange={(checked) => { if (!checked) onRemove(service.id); }}>
          <Details t={t} service={service} model={model} own onChange={onChange} onRemove={() => onRemove(service.id)} />
        </CheckCard>
      ))}
      {options.length === 0 && own.length === 0 && <p className="text-sm text-muted-foreground">{t.services.none}</p>}
      <Button type="button" variant="outline" size="touch" className="w-full border-dashed" onClick={onAdd}>{t.services.custom}</Button>
    </div>
  );
}
