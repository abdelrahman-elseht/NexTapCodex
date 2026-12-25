// People & access (screens/collaborators.tsx): inviting, choosing what a member can do, and pending invitations.
import type { Topic } from "../types";
import { busy, go, saving, step, w, worksNow } from "./steps";

const onScreen = { screen: "collaborators" } as const;
const toPeople = go("collaborators", "collaborators.open", w("Open People & access", "افتح «الأشخاص والصلاحيات»"),
  w("Tap People & access.", "دوس «الأشخاص والصلاحيات»."));
const sending = busy(w("Sending now", "بيتبعت دلوقتي"), w("Sending…", "بيتبعت…"));

export const inviteMember: Topic = {
  id: "invite-member",
  title: w("Invite someone to help", "ادعي حد يساعدك"),
  steps: [
    toPeople,
    step("see", "collaborators.open", w("Invite someone", "ادعي حد"), w("Tap Invite someone.", "دوس «دعوة شخص»."),
      { ...onScreen, appears: "collaborators.email" }),
    step("fill", "collaborators.email", w("Type their email", "اكتب إيميله"), w("Type their email address.", "اكتب الإيميل بتاعه."),
      { ...onScreen, shot: { value: "sara@example.com" } }),
    step("done", "collaborators.invite", w("Send it", "ابعتها"), w("Tap Send invitation.", "دوس «إرسال الدعوة»."), { ...onScreen,
      note: w("They see nothing until you give them access", "مش هيشوف حاجة غير لما تديله صلاحية"), unseen: true,
      busy: sending,
      failed: w("Not sent. Read why. Under Waiting to join, tap Send again.", "متبعتتش. اقرا السبب. من «في انتظار الانضمام» دوس «إعادة الإرسال».") }),
  ],
  done: {
    sent: { title: w("Invitation sent to {value}", "الدعوة اتبعتت لـ {value}"), plain: w("Invitation sent", "الدعوة اتبعتت") },
    saved: { title: w("Invitation saved. Check the message under their email", "الدعوة اتحفظت. بص على الرسالة تحت إيميله"),
      plain: w("Invitation saved. Check the message under their email", "الدعوة اتحفظت. بص على الرسالة تحت إيميله") },
    published: { title: w("Invitation sent", "الدعوة اتبعتت"), plain: w("Invitation sent", "الدعوة اتبعتت") },
  },
};

export const memberAccess: Topic = {
  id: "member-access",
  title: w("Choose what a team member can do", "اختار عضو الفريق يقدر يعمل إيه"),
  missing: {
    when: "collaborators.nobody", offer: "invite-member",
    title: w("Nobody has joined yet", "لسه محدش انضم"),
    body: w("A person shows here after they accept your invitation.", "الشخص بيظهر هنا بعد ما يقبل دعوتك."),
    action: w("Invite someone", "ادعي حد"),
  },
  steps: [
    toPeople,
    step("see", "collaborators.people", w("Choose the person", "اختار الشخص"), w("Tap their email.", "دوس على إيميله."),
      { ...onScreen, appears: "collaborators.access" }),
    step("tap", "collaborators.access", w("Choose what they can do", "اختار يقدر يعمل إيه"),
      w("Tap Admin, Menu or Look only, or use the switches.", "دوس «مدير» أو «القائمة» أو «اطلاع فقط»، أو استخدم المفاتيح."),
      { ...onScreen, next: w("Then tap Next.", "وبعدين دوس «التالي».") }),
    step("done", "collaborators.access-save", w("Save it", "احفظ"), w("Tap Save.", "دوس «حفظ»."), { ...onScreen, ...saving,
      note: w("It works right away", "بيشتغل على طول") }),
  ],
  done: worksNow(w("Page access saved", "الصلاحيات اتحفظت")),
};

export const inviteAgain: Topic = {
  id: "invite-again",
  title: w("Send an invitation again, or cancel it", "إعادة إرسال الدعوة أو إلغاؤها"),
  missing: {
    when: "collaborators.no-invites", offer: "invite-member",
    title: w("No invitation is waiting", "مفيش دعوة مستنية"), body: w("Send one first.", "ابعت دعوة الأول."), action: w("Invite someone", "ادعي حد"),
  },
  steps: [
    toPeople,
    step("done", "collaborators.invites", w("Send again or cancel", "ابعتها تاني أو الغيها"),
      w("Tap Send again, or Cancel invite.", "دوس «إعادة الإرسال»، أو «إلغاء الدعوة»."), {
      ...onScreen, busy: sending,
      note: w("Cancel invite stops that invitation's link", "«إلغاء الدعوة» بيوقف لينك الدعوة دي"),
      failed: w("Not done. Read why under their email, then try again.", "متمّتش. اقرا السبب تحت إيميله وحاول تاني."),
    }),
  ],
  done: {
    sent: { title: w("Invitation sent again", "الدعوة اتبعتت تاني"), plain: w("Invitation sent again", "الدعوة اتبعتت تاني") },
    saved: { title: w("Done. Check the message under their email", "تمام. بص على الرسالة تحت إيميله"),
      plain: w("Done. Check the message under their email", "تمام. بص على الرسالة تحت إيميله") },
    published: { title: w("Done", "تمام"), plain: w("Done", "تمام") },
  },
};
