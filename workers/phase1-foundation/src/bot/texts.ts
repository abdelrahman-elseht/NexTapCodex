// Owns the bot's fixed replies (Egyptian Arabic), so wording lives in one place and tests can match it.
export const botText = {
  startWithoutCode: "افتح لينك الربط من تطبيق NexTap علشان أعرف الكافيه بتاعك.",
  invalidCode: "اللينك ده مش شغال، يمكن خلص أو اتستخدم قبل كده. اعمل لينك جديد من التطبيق.",
  linkedElsewhere: "الحساب ده مربوط بكافيه تاني. ابعت /revoke الأول، وبعدين افتح اللينك تاني.",
  linked: "تمام، اتربطنا. ابعتلي اللي عايز تغيّره في الصفحة، زي: \"اللاتيه خلص\" أو \"السعر بقى 85\".",
  revoked: "فصلت البوت عن حسابك. تقدر تربطه تاني من تطبيق NexTap.",
  accessEnded: "صلاحيتك على الكافيه ده اتقفلت، فالبوت اتفصل عن حسابك.",
  notReady: "البوت لسه بيتجهّز للأوامر دي. استخدم التطبيق دلوقتي.",
} as const;
