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
    job: w("invite someone to help", "دعوة شخص لمساعدتي"),
    words: w("invite team member employee access permission email collaborator", "دعوة ادعي حد فريق موظف صلاحيات ايميل بريد مساعد شريك"),
    steps: fromLesson(inviteMember, { 4: { tips: [w("After they accept, choose what they can do.", "بعد أن يقبل، اختر ما يمكنه فعله.")] } }),
  },
  {
    id: "member-access", screen: "collaborators", need: OWNER, lesson: memberAccess.id,
    title: memberAccess.title,
    words: w("team member access permission allow what can do employee", "صلاحيات فريق موظف يقدر يعمل ايه سماح"),
    steps: fromLesson(memberAccess, {
      3: { tips: [{ ...w("Loyalty stamps also turns on Orders, money, edit page.", "«أختام الولاء» تشغّل أيضًا «الطلبات والمبالغ وتعديل الصفحة»."), need: { feature: "loyalty" } }] },
      4: { tips: [w("Taking orders away? Remove their phone in the window that opens, or it still gets orders.", "تسحب منه الطلبات؟ احذف هاتفه من النافذة التي تفتح، وإلا سيظل يستقبل الطلبات."),
        w("Stop all access takes away everything at once.", "«إيقاف كل الصلاحيات» يسحب كل شيء مرة واحدة.")] },
    }),
  },
  {
    id: "invite-again", screen: "collaborators", need: OWNER, lesson: inviteAgain.id,
    title: inviteAgain.title,
    words: w("resend withdraw revoke cancel invitation email did not arrive", "اعادة ارسال الدعوة الغاء دعوة الايميل موصلش سحب"),
    steps: fromLesson(inviteAgain),
  },
];
