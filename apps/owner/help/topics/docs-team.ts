// Documents of the People & access lessons (team.ts).
import type { HelpDoc, Need } from "../types";
import { fromLesson } from "./from-lesson";
import { w } from "./steps";
import { inviteAgain, inviteMember, memberAccess } from "./team";

const OWNER: Need = { owner: true };

export const teamDocs: HelpDoc[] = [
  {
    id: "people", screen: "collaborators", need: OWNER, lesson: inviteMember.id,
    title: inviteMember.title,
    job: w("invite someone to help", "أدعي حد يساعدني"),
    words: w("invite team member employee access permission email collaborator", "دعوة فريق موظف صلاحيات ايميل بريد مساعد شريك"),
    steps: fromLesson(inviteMember, { 3: { tips: [w("After they accept, choose what they can do.", "بعد ما يقبل، اختار يقدر يعمل إيه.")] } }),
  },
  {
    id: "member-access", screen: "collaborators", need: OWNER, lesson: memberAccess.id,
    title: memberAccess.title,
    words: w("team member access permission allow what can do employee", "صلاحيات فريق موظف يقدر يعمل ايه سماح"),
    steps: fromLesson(memberAccess, {
      3: { tips: [{ ...w("Change loyalty stamps and fix a guest's count also needs Edit the page.", "«تعديل أختام الولاء وتصحيح أختام عميل» محتاج كمان «تعديل الصفحة»."), need: { feature: "loyalty" } }] },
    }),
  },
  {
    id: "invite-again", screen: "collaborators", need: OWNER, lesson: inviteAgain.id,
    title: inviteAgain.title,
    words: w("resend withdraw revoke cancel invitation email did not arrive", "اعادة ارسال الدعوة الغاء دعوة الايميل موصلش سحب"),
    steps: fromLesson(inviteAgain),
  },
];
