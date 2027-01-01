import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import app from "../../workers/phase1-foundation/src/index";
import { loyaltyText } from "../../workers/phase1-foundation/src/bot/loyalty-texts";
import type { ClosedAnswer } from "../../workers/phase1-foundation/src/bot/models";
import { botText, reportText } from "../../workers/phase1-foundation/src/bot/texts";
import { at } from "../fixtures/order-sales-cafe";
import { questionsCafe, type QuestionsCafe } from "../fixtures/telegram-questions-cafe";
// Covers seeing and changing the loyalty settings by message: each wish, one change for several, the exact confirmation,
// what stays untouched, values asked with their limits, what is done in the app, a save made in the app meanwhile,
// permission, plan, loyalty off, and Undo. What each setting does to a stamp is the phase1-loyalty-*.test.ts files'.

const answer = (questionId: string, optionId: string, confidence = 0.95): ClosedAnswer => ({ questionId, ranked: [{ optionId, confidence }] });
const { yes, no, undo } = botText.buttons;
const PROGRAM = { enabled: true, stampsNeeded: 8, rewardEn: "A free latte", rewardAr: "لاتيه هدية", cooldownMinutes: 30, cashierDailyCap: 77, undoMinutes: 12, minOrderMinor: 0,
  lineMode: "custom", lineEn: "Our line", lineAr: "سطرنا", groupStamps: "owner" };
const LATTE = { kind: "deal", deal: { kind: "buy_get", productIds: ["latte"], buy: 0, get: 1 } };
const order20 = { rewardEn: "20% off an order", rewardAr: "خصم 20% على طلب", gift: { kind: "deal", deal: { kind: "order_off", pct: 20 } } };
const ALL = { groupStamps: "members", stampsNeeded: 5, cooldownMinutes: 1440, minOrderMinor: 25_000, ...order20 };

describe("Telegram bot loyalty settings", () => {
  let cafe: QuestionsCafe, owner: Record<string, string>, DB: QuestionsCafe["env"]["DB"];
  let say: QuestionsCafe["say"], press: QuestionsCafe["press"], last: QuestionsCafe["last"];

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(at(30, 17));
    cafe = await questionsCafe();
    ({ say, press, last } = cafe);
    DB = cafe.env.DB;
    const fences = await DB.prepare(`SELECT s.grant_revision AS service, a.revision AS assignment, ma.revision AS module FROM owner_service_settings s
      JOIN owner_page_assignment_state a ON a.page_id='np' JOIN owner_page_module_assignments ma ON ma.page_id='np' AND ma.module_id='profile' WHERE s.business_id='nb'`)
      .first<{ service: number; assignment: number; module: number }>();
    owner = { "content-type": "application/json", "x-local-test-owner": "owner-subject", "x-local-test-owner-email": "owner@example.test", "x-owner-grant-revision": "3",
      "x-owner-service-revision": String(fences!.service), "x-owner-assignment-revision": String(fences!.assignment), "x-owner-module-revision": String(fences!.module), "x-owner-page-grant-revision": "0" };
  });
  beforeEach(async () => {
    vi.setSystemTime(at(30, 17));
    cafe.env.DB = DB;
    cafe.state.live = { status: "published" };
    cafe.state.script = () => { throw new Error("the model should not be asked"); };
    cafe.decisionCalls.length = 0;
    await DB.batch(["loyalty_programs", "loyalty_gifts", "audit_events", "telegram_bot_sessions"].map((table) => DB.prepare(`DELETE FROM ${table}`)));
    await inApp({ gift: LATTE });
  });
  afterEach(() => expect(cafe.state.textCalls).toBe(0));
  afterAll(async () => { await cafe?.miniflare.dispose(); vi.useRealTimers(); });

  const settings = (init: RequestInit = {}) => app.request("/owner/businesses/nb/pages/np/loyalty/settings", { headers: owner, ...init }, { ...cafe.env, DB });
  /** What is saved, as the owner app reads it: the program with what its gift does. */
  const stored = async () => {
    const { program, gift } = await (await settings()).json() as { program: Record<string, unknown>; gift: { kind: string; deal?: unknown; maxMinor?: number } };
    return { ...program, gift: { kind: gift.kind, ...(gift.deal ? { deal: gift.deal } : {}), ...(gift.maxMinor ? { maxMinor: gift.maxMinor } : {}) } };
  };
  /** A save in the owner app. */
  async function inApp(change: Record<string, unknown>) {
    expect((await settings({ method: "PUT", body: JSON.stringify({ ...PROGRAM, ...change }) })).status).toBe(200);
  }
  const model = (about: string, intent = "loyalty", confidence = 0.95) => {
    cafe.state.script = ({ questions }) => questions[0]!.id === "loyalty" ? [answer("loyalty", about, confidence)] : [answer("guard", "normal"), answer("intent", intent)];
  };

  it("understands each wish with no model, and after a yes changes that setting and nothing else", async () => {
    const wishes: Array<[message: string, saved: Record<string, unknown>, start?: Record<string, unknown>]> = [
      ["خلي الأختام لصحابه كمان مش للي طلب بس", { groupStamps: "members" }],
      ["stamps for friends too, not only the one who ordered", { groupStamps: "members" }],
      ["رجّع الختم للي طلب بس", { groupStamps: "owner" }, { groupStamps: "members" }],
      ["no stamps for friends", { groupStamps: "owner" }, { groupStamps: "members" }],
      ["خلي الأختام ٥", { stampsNeeded: 5 }],
      ["غير عدد الأختام من 8 لـ 5", { stampsNeeded: 5 }],
      ["العميل يجمع خمس ختمات وياخد خصم ٢٠٪ على الأوردر", { stampsNeeded: 5, ...order20 }],
      ["collect 5 stamps and the prize is 20% off the order", { stampsNeeded: 5, ...order20 }],
      ["يوم بين كل ختم والتاني", { cooldownMinutes: 1440 }],
      ["one day between stamps", { cooldownMinutes: 1440 }],
      ["بين كل ختم والتاني ٦ ساعات", { cooldownMinutes: 360 }],
      ["no wait between stamps", { cooldownMinutes: 0 }],
      ["الختم للطلبات فوق ٢٥٠ جنيه", { minOrderMinor: 25_000 }],
      ["a stamp needs an order of at least 250 EGP", { minOrderMinor: 25_000 }],
      ["من غير حد أدنى للختم", { minOrderMinor: 0 }, { minOrderMinor: 25_000 }],
    ];
    for (const [message, saved, start] of wishes) {
      await inApp({ gift: LATTE, ...start });
      const before = await stored();
      await say(message);
      expect(last(), message).toContain(loyaltyText.confirm);
      expect(await stored(), message).toEqual(before);
      await press(yes);
      expect(last(), message).toContain("تمام، عدّلت اللويالتي:\n");
      expect(await stored(), message).toEqual({ ...before, ...saved });
    }
    expect(cafe.decisionCalls).toHaveLength(0);
  });

  it("makes one change of a message with every wish, in these words, and writes nothing before the yes or after a no", async () => {
    const message = "خلي الأختام 5، والهدية خصم 20% على الأوردر، ويوم بين كل ختم والتاني، وأقل طلب 250 جنيه، والأختام للصحاب كمان";
    const before = await stored();
    await say(message);
    expect(last()).toBe(["تعديل اللويالتي:",
      "• مين ياخد ختم في طلب الجروب: ختم واحد للي طلب بس ← ختم للي طلب ولكل واحد من صحابه كتب رقمه",
      "• الأختام المطلوبة للهدية: 8 أختام ← 5 أختام",
      "• الهدية: لاتيه هدية ← خصم 20% على طلب",
      "• الانتظار بين ختم والتاني: 30 دقيقة ← يوم",
      "• أقل طلب ياخد ختم: أي طلب ← 250 جنيه",
      "اللي معاه أختام مش هيخسرها: كارته على العدد القديم لحد أول ختم جديد، ولو عدّى العدد الجديد ياخد هديته مع الختم ده.",
      "اللي كسب هدية قبل كده هياخدها زي ما هي.",
      "أعدّل؟"].join("\n"));
    await press(no);
    expect(last()).toBe(botText.cancelled);
    expect(await stored()).toEqual(before);

    // the intent question may call it several requests: still one change, and never the text model
    model("several", "multiple");
    await say("يا باشا Stamps for friends too, 5 stamps for 20% off the order, one day between stamps, minimum order 250");
    await press(yes);
    expect(await stored()).toEqual({ ...PROGRAM, ...ALL });
    // the café's own set-up and this one save
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM audit_events WHERE operation='loyalty_program_changed'").first("n")).toBe(2);

    await say(message);
    expect(last()).toContain(loyaltyText.already);
    await say("ايه إعدادات اللويالتي");
    expect(last()).toBe(["إعدادات اللويالتي (شغالة):", "• مين ياخد ختم في طلب الجروب: ختم للي طلب ولكل واحد من صحابه كتب رقمه", "• الأختام المطلوبة للهدية: 5 أختام",
      "• الهدية: خصم 20% على طلب", "• الانتظار بين ختم والتاني: يوم", "• أقل طلب ياخد ختم: 250 جنيه", loyaltyText.settingsHint].join("\n"));
    expect(cafe.sent.at(-1)!.buttons).toBeUndefined();
  });

  it("keeps the other conditions of a percent prize", async () => {
    const deal = { kind: "order_off", pct: 10, minSubtotalMinor: 20_000 };
    await inApp({ rewardEn: "10% off an order from EGP 200", rewardAr: "خصم 10% على طلب من 200 جنيه", gift: { kind: "deal", deal, maxMinor: 5_000 } });
    await say("هدية الأختام خصم 20%");
    expect(last()).toContain("• الهدية: خصم 10% على طلب من 200 جنيه، بحد أقصى 50 جنيه ← خصم 20% على طلب من 200 جنيه، بحد أقصى 50 جنيه");
    await press(yes);
    expect(await stored()).toMatchObject({ rewardEn: "20% off an order from EGP 200", gift: { deal: { ...deal, pct: 20 }, maxMinor: 5_000 } });
  });

  it("asks for a value that is missing, doubtful or outside the limits, with buttons or a typed answer", async () => {
    await say("خلي الأختام 30");
    expect(last()).toBe(loyaltyText.whichStamps(2, 20));
    await say("25");
    expect(last()).toBe("الهدية بعد كام ختم؟ اختار أو اكتب رقم صحيح من 2 لـ 20.");
    await say("عشرة");
    expect(last()).toContain("8 أختام ← 10 أختام");
    await say("خلي الأختام 5 أو 6 والهدية خصم 95% على الأوردر وختم كل 45 يوم");
    await press("5");
    expect(last()).toBe(loyaltyText.whichPrize(90));
    await press("20%");
    expect(last()).toBe(loyaltyText.whichGap("30 يوم"));
    await say("يومين");
    expect(last()).toContain("8 أختام ← 5 أختام\n• الهدية: لاتيه هدية ← خصم 20% على طلب\n• الانتظار بين ختم والتاني: 30 دقيقة ← يومين");

    model("minimum");
    await say("مش أي حد يشتري حاجة صغيرة ياخد ختم");
    expect(last()).toBe(loyaltyText.whichMinimum("1,000,000 جنيه"));
    await say("٢٥٠ جنيه");
    expect(last()).toContain("أي طلب ← 250 جنيه");

    model("stamps", "loyalty", 0.5);
    await say("ظبطلي الأختام 5 يا ريس");
    expect(last()).toBe(loyaltyText.which);
    await press(loyaltyText.fields.stamps);
    expect(last()).toContain("8 أختام ← 5 أختام");
    // "not 5 stamps" does not say what it should be
    model("stamps");
    await say("مش عايز 5 أختام");
    expect(last()).toBe(loyaltyText.whichStamps(2, 20));
    expect(await stored()).toMatchObject({ stampsNeeded: 8, minOrderMinor: 0 });
  });

  it("says what is made in the app, and takes nothing else for a loyalty change", async () => {
    for (const [message, about, reply] of [["وقف اللويالتي", "", loyaltyText.onOffInApp], ["هدية الأختام خصم 20% على الأوردر لو فوق 250", "", loyaltyText.prizeInApp],
      ["هدية الأختام كرواسون", "prize_other", loyaltyText.prizeInApp], ["زود 5 أختام لأحمد", "customer", loyaltyText.customerInApp]] as const) {
      if (about) model(about);
      await say(message);
      expect(last(), message).toBe(reply);
    }
    model("several");
    await say("5 أختام والهدية كرواسون");
    expect(last()).toContain(`8 أختام ← 5 أختام`);
    expect(last()).toContain(loyaltyText.prizeLeftOut);
    await say("خصم 20% على الأوردر");
    // still an offer, which this café's menu without sections cannot have
    expect(last()).toBe(reportText.noMenu);
    await say("سعر اللاتيه 5");
    expect(last()).toContain("لاتيه");
    await press(no);
    expect(await stored()).toMatchObject(PROGRAM);
  });

  it("does not switch loyalty on, and changes nothing where it was never set up", async () => {
    await inApp({ enabled: false });
    await say("إعدادات اللويالتي");
    expect(last()).toContain("(مقفولة دلوقتي)");
    await say("خلي الأختام 10");
    expect(last()).toContain(loyaltyText.cardsRaised);
    expect(last()).toContain(loyaltyText.staysOff);
    await press(yes);
    expect(await stored()).toMatchObject({ enabled: false, stampsNeeded: 10 });
    await DB.prepare("DELETE FROM loyalty_programs").run();
    for (const message of ["خلي الأختام 5", "إعدادات اللويالتي"]) {
      await say(message);
      expect(last(), message).toBe(loyaltyText.notSetUp);
    }
    expect(await DB.prepare("SELECT COUNT(*) AS n FROM loyalty_programs").first("n")).toBe(0);
  });

  it("never writes over a save made in the app: another setting is kept, the same one is shown again, and one at the same moment stops it", async () => {
    await say("خلي الأختام 5");
    await inApp({ gift: LATTE, minOrderMinor: 9_000 });
    await press(yes);
    expect(await stored()).toMatchObject({ stampsNeeded: 5, minOrderMinor: 9_000 });
    await say("خلي الأختام 10");
    await inApp({ gift: LATTE, stampsNeeded: 12 });
    await press(yes);
    expect(last()).toContain(`${loyaltyText.changedMeanwhile}\n${loyaltyText.confirm}\n• الأختام المطلوبة للهدية: 12 ختم ← 10 أختام`);
    expect(await stored()).toMatchObject({ stampsNeeded: 12 });
    cafe.env.DB = { prepare: (sql: string) => DB.prepare(sql), batch: async (statements: Parameters<typeof DB.batch>[0]) => { await inApp({ gift: LATTE, stampsNeeded: 12, cashierDailyCap: 50 }); return DB.batch(statements); } } as unknown as typeof DB;
    await press(yes);
    expect(last()).toBe(botText.changedMeanwhile);
    expect(await stored()).toMatchObject({ stampsNeeded: 12, cashierDailyCap: 50 });
  });

  it("undoes the latest change across every kind, once each, and not after an app change or 30 minutes", async () => {
    const original = await stored();
    await say("خلي الأختام 5");
    await press(yes);
    const first = cafe.sent.at(-1)!;
    vi.setSystemTime(at(30, 17, 1));
    await say("هدية الأختام خصم 20% على الأوردر");
    await press(yes);
    vi.setSystemTime(at(30, 17, 2));
    await say("اللاتيه خلص");
    cafe.state.script = () => [answer("guard", "normal"), answer("intent", "undo")];
    const latest = async () => { await say("رجّع اللي فات"); return last(); };
    expect(await latest()).toContain("ورجع متاح");
    expect(await latest()).toBe(loyaltyText.undone);
    expect(await stored()).toEqual({ ...original, stampsNeeded: 5 });
    expect(await latest()).toBe(loyaltyText.undone);
    expect(await stored()).toEqual(original);
    cafe.sent.push(first);
    await press(undo);
    expect(last()).toBe(botText.undoNothing);

    await say("خلي الأختام 6");
    await press(yes);
    const shown = cafe.sent.at(-1)!;
    await inApp({ gift: LATTE, stampsNeeded: 6, undoMinutes: 20 });
    await press(undo);
    expect(last()).toBe(loyaltyText.changedSince);
    expect(await stored()).toMatchObject({ stampsNeeded: 6, undoMinutes: 20 });
    vi.setSystemTime(at(30, 17, 40));
    cafe.sent.push(shown);
    await press(undo);
    expect(last()).toBe(botText.undoExpired);
  });

  it("asks for the permission and plan the owner app's settings ask for, and publishes only for who may", async () => {
    const grants = (...capabilities: string[]) => DB.batch([DB.prepare("DELETE FROM owner_page_grants WHERE membership_id='om'"), ...capabilities.map((capability) =>
      DB.prepare("INSERT INTO owner_page_grants(membership_id,business_id,page_id,capability,active,revision,updated_at) VALUES ('om','nb','np',?,1,1,'now')").bind(capability))]);
    try {
      await say("خلي الأختام 5");
      await DB.prepare("UPDATE owner_memberships SET membership_kind='staff' WHERE id='om'").run();
      await grants("page:read", "page:edit", "page:publish");
      await press(yes);
      expect(last()).toBe(botText.notAllowed);
      expect(await DB.prepare("SELECT stamps_needed AS n FROM loyalty_programs").first("n")).toBe(8);
      await say("إعدادات اللويالتي");
      expect(last()).toContain("8 أختام");

      await grants("page:read", "page:edit", "loyalty:manage");
      const published = cafe.state.liveRepublishes;
      await say("خلي الأختام 5");
      await press(yes);
      expect(last()).toBe(`${loyaltyText.done("• الأختام المطلوبة للهدية: 5 أختام")} ${botText.savedNotLive}`);
      expect(cafe.state.liveRepublishes).toBe(published);

      await DB.prepare("UPDATE owner_memberships SET membership_kind='owner' WHERE id='om'").run();
      await say("خلي الأختام 10");
      // a plan without loyalty once the yes reaches the write
      let reads = 0;
      cafe.env.DB = { prepare: (sql: string) => DB.prepare(sql.includes("b.plan_tier AS planTier FROM business_pages") && (reads += 1) > 1 ? sql.replace("b.plan_tier", "'T2'") : sql), batch: DB.batch.bind(DB) } as unknown as typeof DB;
      await press(yes);
      expect(last()).toBe(loyaltyText.notInPlan);
      expect(await DB.prepare("SELECT stamps_needed AS n FROM loyalty_programs").first("n")).toBe(5);
    } finally { await DB.batch([DB.prepare("UPDATE owner_memberships SET membership_kind='owner' WHERE id='om'"), DB.prepare("DELETE FROM owner_page_grants WHERE membership_id='om'")]); }
  });
});
