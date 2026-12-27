// Guards "See my page": the way back and the screen's name on top, no view switch or Publish there, and Publish in the bar
// under the page only while something waits (ringed after "Show me the Publish button").
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PagePublishBar, type PublishBarProps } from "@/apps/owner/screens/live-editor/home/publish-bar";
import { TopBar } from "@/apps/owner/screens/live-editor/top-bar";

const none = () => undefined;
const bar = (more: Partial<PublishBarProps> = {}) => renderToStaticMarkup(<PagePublishBar locale="en" status="saved" waiting neverPublished={false} savedSection={null}
  publishing={false} slow={false} publishState="idle" issue={null} notice="" conflict={false} liveUrl={null}
  onPublish={none} onOpen={none} onKeepMine={none} onTakeLatest={none} onDismiss={none} {...more} />);

describe("the top of See my page", () => {
  it("has the way back and the screen's name, in both languages", () => {
    const html = renderToStaticMarkup(<TopBar locale="en" onBack={none} />);
    expect(html).toContain('aria-label="Back"');
    expect(html).toContain("See my page");
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(renderToStaticMarkup(<TopBar locale="ar" onBack={none} />)).toContain("عرض صفحتي");
  });
});

describe("the bar under See my page", () => {
  it("says what waits above Publish, and after a failed publish says why, never that it is saved privately", () => {
    expect(bar()).toContain("You have changes customers don&#x27;t see yet.");
    const failed = bar({ publishState: "failed", notice: "Couldn't reach NexTap." });
    expect(failed).toContain("Couldn&#x27;t reach NexTap.");
    expect(failed).toContain('data-help="pages.publish"');
    expect(failed).not.toContain("Saved privately");
  });

  it("has no Publish button while nothing waits", () => {
    expect(bar({ waiting: false })).not.toContain("pages.publish");
  });

  it("gives someone who may not publish no button, only who has to publish, in both languages", () => {
    const html = bar({ canPublish: false, ring: true, before: "Add a number first." });
    expect(html).not.toContain("pages.publish");
    expect(html).not.toContain("publish-ring-catcher");
    expect(html).not.toContain("Add a number first.");
    expect(html).toContain("Someone who can publish has to publish it.");
    expect(bar({ canPublish: false, locale: "ar" })).toContain("يلزم أن ينشره من له صلاحية النشر.");
    expect(bar({ canPublish: false, savedSection: "opening-hours", neverPublished: true })).toContain("Opening hours saved. Someone who can publish has to publish it.");
  });

  it("points Publish out when asked", () => {
    expect(bar()).not.toContain("publish-ring-catcher");
    const ringed = bar({ ring: true });
    expect(ringed).toContain("publish-ring-catcher");
    expect(ringed).toContain('data-ring="true"');
  });
});
