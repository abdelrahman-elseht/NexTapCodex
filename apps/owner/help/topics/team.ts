// People & access (screens/collaborators.tsx): inviting, choosing what a member can do, and pending invitations.
import type { Topic } from "../types";
import { busy, go, saving, step, w, worksNow } from "./steps";

const onScreen = { screen: "collaborators" } as const;
const toPeople = go("collaborators", "collaborators.open", w("Open People & access", "افتح «الأشخاص والصلاحيات»"),
  w("Tap People & access.", "اضغط «الأشخاص والصلاحيات»."));
const sending = busy(w("Sending now", "جارٍ الإرسال الآن"), w("Sending…", "جارٍ الإرسال…"));

export const inviteMember: Topic = {
  id: "invite-member",
  title: w("Invite someone to help", "دعوة شخص للمساعدة"),
  steps: [
    toPeople,
    step("see", "collaborators.open", w("Invite someone", "دعوة شخص"), w("Tap Invite someone.", "اضغط «دعوة شخص»."),
      { ...onScreen, appears: "collaborators.email" }),
    step("fill", "collaborators.email", w("Type their email", "اكتب بريده"), w("Type their email address.", "اكتب بريده الإلكتروني."),
      { ...onScreen, shot: { value: "sara@example.com" } }),
    step("done", "collaborators.invite", w("Send it", "أرسلها"), w("Tap Send invitation.", "اضغط «إرسال الدعوة»."), { ...onScreen,
      note: w("They see nothing until you give them access", "لن يرى شيئًا حتى تمنحه صلاحية"), unseen: true,
      busy: sending,
      failed: w("Not sent. Read why. Under Waiting to join, tap Send again.", "لم تُرسل. اقرأ السبب، ثم اضغط «إعادة الإرسال» تحت «في انتظار الانضمام».") }),
  ],
  done: {
    sent: { title: w("Invitation sent to {value}", "أُرسلت الدعوة إلى {value}"), plain: w("Invitation sent", "أُرسلت الدعوة") },
    saved: { title: w("Invitation saved. Check the message under their email", "تم حفظ الدعوة. راجع الرسالة تحت بريده"),
      plain: w("Invitation saved. Check the message under their email", "تم حفظ الدعوة. راجع الرسالة تحت بريده") },
    published: { title: w("Invitation sent", "أُرسلت الدعوة"), plain: w("Invitation sent", "أُرسلت الدعوة") },
  },
};

export const memberAccess: Topic = {
  id: "member-access",
  title: w("Choose what a team member can do", "تحديد ما يمكن لعضو الفريق فعله"),
  missing: {
    when: "collaborators.nobody", offer: "invite-member",
    title: w("Nobody has joined yet", "لم ينضم أحد بعد"),
    body: w("A person shows here after they accept your invitation.", "يظهر الشخص هنا بعد أن يقبل دعوتك."),
    action: w("Invite someone", "دعوة شخص"),
  },
  steps: [
    toPeople,
    step("see", "collaborators.people", w("Choose the person", "اختر الشخص"), w("Tap their email.", "اضغط على بريده."),
      { ...onScreen, appears: "collaborators.access" }),
    step("tap", "collaborators.access", w("Choose what they can do", "حدد صلاحياته"),
      w("Tap Admin, Menu or Look only, or use the switches.", "اضغط «مدير» أو «القائمة» أو «اطلاع فقط»، أو استخدم المفاتيح."),
      { ...onScreen, next: w("Then tap Next.", "ثم اضغط «التالي».") }),
    step("done", "collaborators.access-save", w("Save it", "احفظ"), w("Tap Save.", "اضغط «حفظ»."), { ...onScreen, ...saving,
      note: w("It works right away", "يعمل فورًا") }),
  ],
  done: worksNow(w("Page access saved", "تم حفظ الصلاحيات")),
};

export const inviteAgain: Topic = {
  id: "invite-again",
  title: w("Send an invitation again, or cancel it", "إعادة إرسال الدعوة أو إلغاؤها"),
  missing: {
    when: "collaborators.no-invites", offer: "invite-member",
    title: w("No invitation is waiting", "لا توجد دعوة في الانتظار"), body: w("Send one first.", "أرسل دعوة أولًا."), action: w("Invite someone", "دعوة شخص"),
  },
  steps: [
    toPeople,
    step("done", "collaborators.invites", w("Send again or cancel", "أعد الإرسال أو ألغِ"),
      w("Tap Send again, or Cancel invite.", "اضغط «إعادة الإرسال»، أو «إلغاء الدعوة»."), {
      ...onScreen, busy: sending,
      note: w("Cancel invite stops that invitation's link", "«إلغاء الدعوة» يوقف رابط هذه الدعوة"),
      failed: w("Not done. Read why under their email, then try again.", "لم يتم. اقرأ السبب تحت بريده ثم حاول مرة أخرى."),
    }),
  ],
  done: {
    sent: { title: w("Invitation sent again", "أُعيد إرسال الدعوة"), plain: w("Invitation sent again", "أُعيد إرسال الدعوة") },
    saved: { title: w("Done. Check the message under their email", "تم. راجع الرسالة تحت بريده"),
      plain: w("Done. Check the message under their email", "تم. راجع الرسالة تحت بريده") },
    published: { title: w("Done", "تم"), plain: w("Done", "تم") },
  },
};
