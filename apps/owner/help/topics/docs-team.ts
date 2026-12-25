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
    steps: fromLesson(inviteMember, { 4: { tips: [w("After they accept, choose what they can do.", "بعد ما يقبل، اختار يقدر يعمل إيه.")] } }),
  },
  {
    id: "member-access", screen: "collaborators", need: OWNER, lesson: memberAccess.id,
    title: memberAccess.title,
    words: w("team member access permission allow what can do employee", "صلاحيات فريق موظف يقدر يعمل ايه سماح"),
    steps: fromLesson(memberAccess, {
      3: { tips: [{ ...w("Loyalty stamps also turns on Orders, money, edit page.", "«أختام الولاء» بتشغّل كمان «الطلبات والمبالغ وتعديل الصفحة»."), need: { feature: "loyalty" } }] },
      4: { tips: [w("Taking orders away? Remove their phone in the window that opens, or it still gets orders.", "بتشيل منه الطلبات؟ احذف هاتفه من الشباك اللي بيفتح، وإلا هيفضل يستقبل الطلبات.")] },
    }),
  },
  {
    id: "invite-again", screen: "collaborators", need: OWNER, lesson: inviteAgain.id,
    title: inviteAgain.title,
    words: w("resend withdraw revoke cancel invitation email did not arrive", "اعادة ارسال الدعوة الغاء دعوة الايميل موصلش سحب"),
    steps: fromLesson(inviteAgain),
  },
];
