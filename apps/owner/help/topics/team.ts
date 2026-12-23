// People & access (screens/collaborators.tsx): inviting, choosing what a member can do, and pending invitations.
import type { Topic } from "../types";
import { go, saving, step, w, worksNow } from "./steps";

const onScreen = { screen: "collaborators" } as const;
const toPeople = go("collaborators", "collaborators.invite", w("Open People & access", "افتح «الأشخاص والصلاحيات»"),
  w("Tap People & access.", "دوس «الأشخاص والصلاحيات»."));
const sending = { say: w("Wait a moment.", "استنى لحظة."), note: w("Sending now", "بيتبعت دلوقتي"), short: w("Sending…", "بيتبعت…") };

export const inviteMember: Topic = {
  id: "invite-member",
  title: w("Invite someone to help", "ادعي حد يساعدك"),
  steps: [
    toPeople,
    step("fill", "collaborators.email", w("Type their email", "اكتب إيميله"), w("Type their email address.", "اكتب الإيميل بتاعه."),
      { ...onScreen, shot: { value: "sara@example.com" } }),
    step("done", "collaborators.invite", w("Send it", "ابعتها"), w("Tap Send invitation.", "دوس «إرسال الدعوة»."), { ...onScreen,
      note: w("They see nothing until you give them access", "مش هيشوف حاجة غير لما تديله صلاحية"),
      busy: sending,
      failed: w("Not sent. Read why. Under Invitations you can tap Resend.", "متبعتتش. اقرا السبب. من «الدعوات» تقدر تدوس «إعادة الإرسال».") }),
  ],
  done: {
    sent: { title: w("Invitation sent to {value}", "الدعوة اتبعتت لـ {value}"), plain: w("Invitation sent", "الدعوة اتبعتت") },
    saved: { title: w("Invitation saved. Check the message under the button", "الدعوة اتحفظت. بص على الرسالة تحت الزرار"),
      plain: w("Invitation saved. Check the message under the button", "الدعوة اتحفظت. بص على الرسالة تحت الزرار") },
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
    step("see", "collaborators.people", w("Choose the person", "اختار الشخص"), w("Tap Manage page access under their email.", "دوس «إدارة صلاحيات الصفحة» تحت إيميله."),
      { ...onScreen, appears: "collaborators.access" }),
    step("tap", "collaborators.access", w("Tick what they can do", "علّم على اللي يقدر يعمله"), w("Tick what they can do.", "علّم على اللي يقدر يعمله."), { ...onScreen,
      next: w("Also tick See this page. Then tap Next.", "وعلّم كمان على «رؤية هذه الصفحة». وبعدين دوس «التالي»."),
      careful: w("Always tick See this page.", "لازم تعلّم على «رؤية هذه الصفحة».") }),
    step("done", "collaborators.access-save", w("Save it", "احفظ"), w("Tap Save page access.", "دوس «حفظ صلاحيات الصفحة»."), { ...onScreen, ...saving,
      note: w("It works right away", "بيشتغل على طول") }),
  ],
  done: worksNow(w("Page access saved", "الصلاحيات اتحفظت")),
};

export const inviteAgain: Topic = {
  id: "invite-again",
  title: w("Resend or cancel an invitation", "إعادة إرسال الدعوة أو إلغاؤها"),
  missing: {
    when: "collaborators.no-invites", offer: "invite-member",
    title: w("No invitation is waiting", "مفيش دعوة مستنية"), body: w("Send one first.", "ابعت دعوة الأول."), action: w("Invite someone", "ادعي حد"),
  },
  steps: [
    toPeople,
    step("done", "collaborators.invites", w("Resend or revoke", "ابعتها تاني أو الغيها"), w("Tap Resend, or Revoke to cancel it.", "دوس «إعادة الإرسال»، أو «إلغاء» عشان تلغيها."), {
      ...onScreen, busy: sending,
      note: w("Revoke stops that invitation's link", "«إلغاء» بيوقف لينك الدعوة دي"),
      failed: w("Not done. Read why near the top, then try again.", "متمّتش. اقرا السبب فوق وحاول تاني."),
    }),
  ],
  done: {
    sent: { title: w("Invitation sent again", "الدعوة اتبعتت تاني"), plain: w("Invitation sent again", "الدعوة اتبعتت تاني") },
    saved: { title: w("Done. Check the message under Send invitation", "تمام. بص على الرسالة تحت «إرسال الدعوة»"),
      plain: w("Done. Check the message under Send invitation", "تمام. بص على الرسالة تحت «إرسال الدعوة»") },
    published: { title: w("Done", "تمام"), plain: w("Done", "تمام") },
  },
};
