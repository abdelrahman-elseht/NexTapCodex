// What a lesson that needs notifications says where the phone does not give them: an iPhone tab (only the app on the
// Home Screen can) or notifications blocked. The screens mark what they show: `<screen>.ios`, `<screen>.blocked`.
import type { Lack, Words } from "../types";
import { w } from "./steps";

const action = w("Show me how", "وريني إزاي");

export const blockedOrNoApp = (screen: "pager" | "counter", iphone: Words): readonly Lack[] => [
  { when: `${screen}.ios`, title: w("Put the app on the Home Screen first", "حط التطبيق على الشاشة الرئيسية الأول"), body: iphone, doc: "install", action },
  { when: `${screen}.blocked`, title: w("Notifications are blocked", "الإشعارات محظورة"),
    body: w("Allow notifications in the phone's settings, then try again.", "اسمح بالإشعارات من إعدادات الموبايل، وبعدين جرّب تاني."), doc: "allow-notifications", action },
];
