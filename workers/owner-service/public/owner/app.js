(() => {
  "use strict";

  const capabilityGroups = [
    { label: "Page", items: [["page:read", "View page"], ["page:preview", "Private preview"], ["page:reorder", "Reorder sections"], ["page:publish", "Publish changes"]] },
    { label: "Profile", items: [["profile:details_edit", "Profile details"], ["links:edit", "Links and social"], ["contact:edit", "Contact details"], ["payments:edit", "Payment details"], ["reviews:edit", "Reviews"]] },
    { label: "Sections", items: [["gallery:edit", "Gallery"], ["faq:edit", "FAQs"], ["testimonials:edit", "Testimonials"], ["services:edit", "Services"], ["featured_items:edit", "Featured items"], ["branches:edit", "Branch links"], ["hours:weekly_edit", "Weekly hours"], ["hours:override_edit", "Temporary hours"], ["hours:emergency_manage", "Urgent availability"], ["announcements:edit", "Announcements"]] },
    { label: "Catalog", items: [["catalog:products_edit", "Products"], ["catalog:taxonomy_edit", "Categories"], ["catalog:offers_edit", "Offers"]] },
    { label: "Media", items: [["media:upload", "Upload images"]] },
  ];

  const sectionCapability = {
    hero: "profile:details_edit", profile: "profile:details_edit", about: "profile:details_edit", contact: "contact:edit",
    social: "links:edit", links: "links:edit", quick_actions: "links:edit", payments: "payments:edit", gallery: "gallery:edit",
    faq: "faq:edit", testimonials: "testimonials:edit", services: "services:edit", featured_items: "featured_items:edit",
    hours: "hours:weekly_edit", branches: "branches:edit", branch_carousel: "branches:edit", reviews: "reviews:edit", announcement: "announcements:edit", announcements: "announcements:edit",
  };
  const readableKeys = {
    tagline: "Short description", description: "Description", coverUrl: "Cover image URL", logoUrl: "Logo image URL", language: "Language",
    color: "Accent color", phone: "Phone", whatsapp: "WhatsApp", email: "Email", address: "Address", mapsUrl: "Map link",
    location: "Location", openingSummary: "Opening hours summary", ctaLabel: "Call-to-action label", ctaUrl: "Call-to-action URL",
    url: "Destination URL", title: "Title", subtitle: "Subtitle", question: "Question", answer: "Answer", quote: "Quote",
    authorName: "Name", context: "Context", label: "Label", value: "Details", alt: "Image description", caption: "Caption", mediaId: "Media asset", enabled: "Visible",
  };
  const editableContentKeys = new Set(Object.keys(readableKeys));
  const entrySectionKinds = new Set(["social", "links", "quick_actions", "payments", "gallery", "services", "featured_items", "faq", "testimonials", "hours", "announcements"]);

  const state = {
    pages: [], businessId: "", pageId: "", page: null, sections: [], selectedSectionId: "", dirty: false,
    saving: false, staff: [], staffReady: false, staffGrantRevision: 0, selectedStaffPages: new Set(), grants: new Set(), pendingNavigate: null, leaveFocusTarget: null, pendingUpload: false, uploadedMediaAsset: null, uploadOperationId: "", uploadFingerprint: "", publishController: null, publishAttempt: null,
    schedules: [], scheduleTimezone: "", scheduleRevisions: null, editingScheduleId: "", editingSchedule: null, scheduleFormType: "weekly_hours", activeView: "profile", scheduleBusy: false, scheduleDirty: false, scheduleAttempts: new Map(), catalogController: null, previewObjectUrls: [],
  };
  const $ = (id) => document.getElementById(id);
  const app = $("app");
  const elements = {
    loading: $("loading-state"), blocked: $("blocked-state"), blockedTitle: $("blocked-title"), blockedMessage: $("blocked-message"), workspace: $("workspace"),
    business: $("business-select"), page: $("page-select"), sections: $("section-list"), sectionCount: $("section-count"),
    editorLayout: $("editor-layout"), sectionEditor: $("section-editor"), sectionFields: $("section-fields"), sectionTitle: $("editor-title"), sectionKind: $("section-kind"),
    globalFeedback: $("global-feedback"), globalError: $("global-error"), dirty: $("dirty-indicator"), editor: $("editor-layout"), noPages: $("no-pages"),
  };

  class ApiError extends Error {
    constructor(status, code, message) { super(message || code); this.status = status; this.code = code; }
  }

  async function api(path, options = {}) {
    const response = await fetch(path, { credentials: "same-origin", cache: "no-store", ...options, headers: { Accept: "application/json", ...(options.headers || {}) } });
    const contentType = response.headers.get("content-type") || "";
    const payload = contentType.includes("application/json") ? await response.json().catch(() => ({})) : contentType.includes("text/html") ? await response.text() : {};
    if (!response.ok) throw new ApiError(response.status, payload.code || payload.error || "request_failed", payload.message);
    return payload;
  }

  function setBusy(value) { app.setAttribute("aria-busy", String(value)); }
  function showFeedback(message, kind = "success", target = "global") {
    const node = target === "staff" ? $(kind === "error" ? "staff-error" : "staff-feedback") : (kind === "error" ? elements.globalError : elements.globalFeedback);
    const counterpart = target === "staff" ? $(kind === "error" ? "staff-feedback" : "staff-error") : (kind === "error" ? elements.globalFeedback : elements.globalError);
    counterpart.hidden = true;
    node.textContent = message;
    node.hidden = false;
    if (kind === "progress") {
      node.style.borderColor = "#c8d1cd";
      node.style.backgroundColor = "#f3f6f4";
      node.style.color = "#394640";
    }
  }
  function clearFeedback(target = "global") {
    (target === "staff" ? [$("staff-feedback"), $("staff-error")] : [elements.globalFeedback, elements.globalError]).forEach((node) => {
      node.hidden = true;
      node.textContent = "";
      node.style.removeProperty("border-color");
      node.style.removeProperty("background-color");
      node.style.removeProperty("color");
    });
  }
  function setDirty(value) {
    state.dirty = value;
    elements.dirty.hidden = !value;
    updateActionAvailability();
  }
  function updateActionAvailability() {
    const caps = new Set(state.page?.capabilities || []);
    const canEdit = state.sections.some(isSectionEditable) || state.page?.capabilities?.includes("page:reorder");
    const disabled = !state.page || state.saving || state.pendingUpload;
    $("save-button").disabled = disabled || !state.dirty || !canEdit;
    $("publish-button").disabled = disabled || !caps.has("page:publish") || (!state.dirty && !state.page);
    $("preview-button").disabled = disabled || !caps.has("page:preview");
  }

  function displayError(error, context = "load") {
    if (context === "catalog") {
      const stateNode = $("catalog-editor-root")?.querySelector("#catalog-state");
      if (stateNode) stateNode.textContent = "Could not refresh this catalog. Your workspace remains available.";
      return;
    }
    if (["preview", "publish"].includes(context)) {
      const operation = context === "preview" ? "private preview" : "publish this page";
      let message = `Could not ${operation}. Your workspace and edits are still here. Try again.`;
      if (error instanceof ApiError) {
        if (context === "publish" && error.code === "publication_pending") {
          message = "Draft saved. Publishing is not connected yet, so your public page is unchanged.";
        } else if (context === "publish" && error.code === "publication_failed") {
          message = "Publication could not be completed. Your draft is still saved and your public page is unchanged. Retry publishing when ready.";
        } else if (error.code === "revision_conflict") {
          message = context === "preview"
            ? "Could not load the private preview because this page changed elsewhere. Your edits are still here. Reload the latest version and try again."
            : "Could not publish because this page changed elsewhere. Your edits are still here. Reload the latest version and try again.";
        } else if ([401, 403].includes(error.status) || ["unauthorized", "forbidden", "identity_inactive", "membership_inactive", "page_not_found"].includes(error.code)) {
          message = `Could not ${operation} because access to this page is no longer valid. Your workspace remains open. Reload or sign in with an invited email.`;
        } else if (["service_disabled", "owner_service_disabled"].includes(error.code)) {
          message = `Could not ${operation} because owner editing is disabled for this business. Your workspace remains open.`;
        } else if (error.status === 503 || error.code === "storage_unavailable") {
          message = `Could not ${operation} because the service is temporarily unavailable. Your edits are still here. Try again shortly.`;
        }
      }
      showFeedback(message, "error");
      return;
    }
    if (error instanceof ApiError) {
      if ([401, 403].includes(error.status) || ["unauthorized", "forbidden", "identity_inactive", "membership_inactive", "page_not_found"].includes(error.code)) {
        showBlocked("Access denied", "Your sign-in or page access is no longer valid. Sign in with an invited email or contact the NexTap team.");
        return;
      }
      if (["service_disabled", "owner_service_disabled"].includes(error.code)) {
        showBlocked("Owner service is disabled", "Owner editing is unavailable for this business. Your public page remains unchanged.");
        return;
      }
      if (error.code === "revision_conflict" || error.status === 409 && ["save", "staff"].includes(context)) {
        const target = context === "staff" ? "staff" : "global";
        const message = context === "staff" ? "Permissions changed elsewhere. Reload the workspace and try again." : "This page changed elsewhere. Your edits are still here. Reload the latest version before saving again.";
        showFeedback(message, "error", target);
        return;
      }
      if (error.code === "publication_pending") {
        showFeedback("Draft saved. Publishing is not connected yet, so your public page is unchanged.", "error");
        return;
      }
      if (error.code === "delivery_unavailable") {
        showFeedback("Email delivery failed. A pending invitation is saved. Retry with Resend invitation.", "error", "staff");
        return;
      }
      if (error.code === "invalid_email") {
        showFeedback("Enter a valid email address.", "error", "staff");
        return;
      }
      if (error.code === "upload_cleanup_failed" || error.code === "partial_upload_cleanup_failed") {
        showFeedback("Upload failed and automatic cleanup did not finish. The service recorded it for cleanup. Retry with the same image later.", "error");
        return;
      }
      if (context === "upload" && [400, 413, 415, 422].includes(error.status)) {
        showUploadStatus(error.code === "invalid_media_type" ? "Choose a JPG, PNG, WebP, or AVIF image." : "This image could not be validated. Check its format and dimensions, then try again.", "error");
        return;
      }
      if (error.status === 503 || error.code === "storage_unavailable") {
        if (context === "load") {
          showBlocked("Workspace unavailable", "The owner service is temporarily unavailable. Try again shortly.");
          return;
        }
        showFeedback("The service is temporarily unavailable. Your current edits are still here. Try again shortly.", "error");
        return;
      }
    }
    if (context === "upload") showUploadStatus("Upload failed. Your draft image was not changed. Try again.", "error");
    else if (context === "save") showFeedback("Could not save this draft. Your edits are still here. Try again.", "error");
    else if (["staff", "invite"].includes(context)) showFeedback("Could not load or update staff access. Try again.", "error", "staff");
    else showBlocked("Workspace unavailable", "We could not load your pages. Check your connection and try again.");
  }

  function showBlocked(title, message) {
    elements.loading.hidden = true;
    elements.workspace.hidden = true;
    elements.blocked.hidden = false;
    elements.blockedTitle.textContent = title;
    elements.blockedMessage.textContent = message;
    setBusy(false);
  }

  function normalizePageList(payload) {
    return Array.isArray(payload.pages) ? payload.pages.map((page) => ({ ...page, businessId: page.businessId || page.business_id, pageId: page.pageId || page.page_id || page.id })) : [];
  }

  async function loadPages() {
    setBusy(true);
    elements.loading.hidden = false;
    elements.blocked.hidden = true;
    elements.workspace.hidden = true;
    clearFeedback();
    try {
      const result = await api("/owner/pages");
      state.pages = normalizePageList(result);
      elements.loading.hidden = true;
      elements.workspace.hidden = false;
      setBusy(false);
      renderBusinesses();
      if (!state.pages.length) {
        elements.noPages.hidden = false;
        $("redeem-invitation-panel").open = true;
        elements.editor.hidden = true;
        elements.editorLayout.hidden = true;
        $("staff-panel").hidden = true;
        updateActionAvailability();
        return;
      }
      elements.noPages.hidden = true;
      const first = state.pages.find((page) => page.businessId === state.businessId && page.pageId === state.pageId) || state.pages[0];
      state.businessId = first.businessId;
      state.pageId = first.pageId;
      renderBusinesses();
      renderPageOptions();
      await loadPage(state.pageId);
    } catch (error) {
      displayError(error);
    } finally {
      setBusy(false);
    }
  }

  let redemptionKey = "";

  async function acceptInvitation(event) {
    event.preventDefault();
    const input = $("redeem-invitation-code");
    const submit = $("redeem-invitation-submit");
    const error = $("redeem-invitation-error");
    const match = /^(\d{1,16})\.([A-Za-z0-9_-]{43})$/.exec(input.value.trim());
    const expectedGrantRevision = Number(match?.[1]);
    if (!match || !Number.isSafeInteger(expectedGrantRevision)) {
      error.textContent = "Paste the complete invitation code.";
      error.hidden = false;
      return;
    }

    error.hidden = true;
    input.disabled = true;
    submit.disabled = true;
    redemptionKey ||= newOperationId();
    try {
      const result = await api("/owner/invitations/redeem", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": redemptionKey },
        body: JSON.stringify({ token: match[2], expectedGrantRevision }),
      });
      if (result.ok !== true) throw new ApiError(401, "unauthorized");
    } catch (failure) {
      if (failure instanceof ApiError && [400, 401, 403, 404, 409].includes(failure.status)) {
        input.value = "";
        redemptionKey = "";
        error.textContent = failure.status === 401
          ? "Sign in with the invited email and try again."
          : "This invitation could not be accepted. Ask NexTap for a new invitation.";
      } else {
        error.textContent = "The invitation service is temporarily unavailable. Try again.";
      }
      error.hidden = false;
      return;
    } finally {
      input.disabled = false;
      submit.disabled = false;
    }

    input.value = "";
    redemptionKey = "";
    if (!state.pages.length) {
      await loadPages();
    } else {
      try {
        state.pages = normalizePageList(await api("/owner/pages"));
        renderBusinesses();
        renderPageOptions();
      } catch {
        showFeedback("Invitation accepted. Reload the workspace to see your updated access.");
        return;
      }
    }
    $("redeem-invitation-panel").open = false;
    showFeedback("Invitation accepted.");
  }

  function renderBusinesses() {
    const businesses = [...new Map(state.pages.map((page) => [page.businessId, page.name || page.businessName || page.businessId])).entries()];
    elements.business.replaceChildren(...businesses.map(([id, name]) => new Option(name, id, false, id === state.businessId)));
  }

  function renderPageOptions() {
    const pages = state.pages.filter((page) => page.businessId === state.businessId);
    elements.page.replaceChildren(...pages.map((page) => new Option(page.pageName || page.branchName || page.title || (page.pageType === "branch" ? `${page.name || page.businessName} - Branch` : "Main page"), page.pageId, false, page.pageId === state.pageId)));
  }

  async function loadPage(pageId) {
    if ($("preview-dialog").open) $("preview-dialog").close();
    releasePreviewObjectUrls();
    cancelPublish();
    setBusy(true);
    clearFeedback();
    try {
      const query = new URLSearchParams({ businessId: state.businessId });
      const payload = await api(`/owner/pages/${encodeURIComponent(pageId)}?${query}`);
      const projection = payload.page || payload;
      state.page = {
        ...projection,
        businessId: projection.businessId || projection.business_id,
        pageId: projection.pageId || projection.page_id || pageId,
        revisions: projection.revisions || { draft: projection.draftRevision, page: projection.pageRevision, grant: projection.grantRevision, assignment: projection.assignmentRevision },
        capabilities: Array.isArray(projection.capabilities) ? projection.capabilities : [],
      };
      state.businessId = state.page.businessId;
      state.pageId = state.page.pageId;
      state.sections = Array.isArray(state.page.sections) ? state.page.sections.map((section) => ({ ...section, id: section.id || section.sectionId, content: cloneObject(section.content) })) : [];
      state.uploadedMediaAsset = null;
      state.uploadOperationId = "";
      state.uploadFingerprint = "";
      state.staffReady = false;
      state.staffGrantRevision = Number(state.page.revisions.grant || 0);
      state.selectedSectionId = state.sections[0]?.id || "";
      resetInviteForm();
      setDirty(false);
      renderBusinesses();
      renderPageOptions();
      renderSections();
      renderPublicationStatus();
      mountCatalogEditor();
      await loadSchedules();
      const canManage = state.page.capabilities.includes("business:staff_manage");
      $("staff-panel").dataset.allowed = String(canManage);
      $("staff-panel").hidden = !canManage;
      setEditorView("profile");
      if (canManage) loadStaff().catch((error) => displayError(error, "staff"));
    } catch (error) {
      displayError(error);
      throw error;
    } finally {
      setBusy(false);
    }
  }

  function cloneObject(value) {
    if (Array.isArray(value)) return value.map(cloneObject);
    if (!value || typeof value !== "object") return value;
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, cloneObject(item)]));
  }

  const scheduleDays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const scheduleTypeNames = { weekly_hours: "Weekly hours", availability_override: "Availability override", announcement: "Announcement", offer: "Offer" };
  const scheduleErrorText = {
    invalid_schedule: "Check the schedule details and try again.",
    timezone_invalid: "This page has no valid schedule timezone. Contact NexTap support.",
    timezone_unavailable: "This page has no valid schedule timezone. Contact NexTap support.",
    local_time_invalid: "That local time does not exist in this timezone. Choose another time.",
    dst_gap: "That local time does not exist because the clock moves forward. Choose another time.",
    dst_ambiguous: "That local time occurs twice. Choose the matching UTC offset and save again.",
    schedule_conflict: "This schedule conflicts with another active schedule. Change its time or eligible products, then retry.",
    schedule_overlap: "These hours overlap another interval. Adjacent intervals are allowed.",
    revision_conflict: "This page changed elsewhere. Reload schedules before saving again.",
    generation_conflict: "This schedule changed elsewhere. Reload it before continuing.",
    stale_generation: "This schedule changed elsewhere. Reload it before continuing.",
    service_disabled: "Owner editing is disabled for this business.",
    forbidden: "Your account cannot edit this schedule.",
    publication_pending: "The schedule was accepted. Public visibility is still being verified.",
  };

  function scheduleCapability(type) {
    if (type === "weekly_hours") return "hours:weekly_edit";
    if (type === "availability_override") return "hours:override_edit";
    if (type === "announcement") return "announcements:edit";
    return "catalog:offers_edit";
  }

  async function loadSchedules() {
    const query = new URLSearchParams({ businessId: state.businessId });
    try {
      const result = await api(`/owner/pages/${encodeURIComponent(state.pageId)}/schedules?${query}`);
      state.schedules = Array.isArray(result.schedules) ? result.schedules : [];
      state.scheduleTimezone = result.timezone || state.page?.timezone || "";
      state.scheduleRevisions = normalizeScheduleRevisions(result.revisions || state.page?.revisions);
      renderSchedules();
      renderScheduleForm();
    } catch (error) {
      state.schedules = [];
      state.scheduleTimezone = state.page?.timezone || "";
      renderSchedules();
      showScheduleFeedback(scheduleErrorText[error.code] || "Could not load schedules. Your profile editor is still available.", true);
    }
  }

  function normalizeScheduleRevisions(value = {}) {
    return {
      draft: Number(value.draft ?? value.draftRevision ?? 0),
      page: Number(value.page ?? value.pageRevision ?? 0),
      grant: Number(value.grant ?? value.grantRevision ?? 0),
      assignment: Number(value.assignment ?? value.assignmentRevision ?? 0),
    };
  }

  function showScheduleFeedback(message, isError = false) {
    const success = $("schedule-feedback");
    const error = $("schedule-error");
    success.hidden = isError;
    error.hidden = !isError;
    (isError ? error : success).textContent = message;
  }

  function clearScheduleFeedback() {
    $("schedule-feedback").hidden = true;
    $("schedule-error").hidden = true;
    $("schedule-validation").hidden = true;
  }

  function setScheduleDirty(value) {
    state.scheduleDirty = value;
    $("schedule-dirty").hidden = !value;
  }

  function schedulePageVisible() {
    const capabilities = new Set(state.page?.capabilities || []);
    return ["hours:weekly_edit", "hours:override_edit", "announcements:edit", "catalog:offers_edit"].some((capability) => capabilities.has(capability));
  }

  function catalogPageVisible() {
    const capabilities = new Set(state.page?.capabilities || []);
    return capabilities.has("catalog:products_edit") || capabilities.has("catalog:taxonomy_edit");
  }

  function mountCatalogEditor() {
    const button = $("catalog-view-button");
    const root = $("catalog-editor-root");
    const canCatalog = catalogPageVisible();
    button.hidden = !canCatalog;
    if (!canCatalog) {
      state.catalogController?.destroy();
      state.catalogController = null;
      root.replaceChildren();
      if (state.activeView === "catalog") setEditorView("profile");
      return;
    }
    if (state.catalogController) {
      state.catalogController.load(true).catch((error) => displayError(error, "catalog"));
      return;
    }
    if (!window.NexTapCatalog) return;
    state.catalogController = window.NexTapCatalog.mount({
      root,
      api,
      getContext: () => ({
        businessId: state.businessId,
        pageId: state.pageId,
        revisions: state.page?.revisions,
        assignments: state.page?.assignments || {},
        capabilities: state.page?.capabilities || [],
      }),
      onDirtyChange: (dirty) => {
        root.dataset.dirty = String(Boolean(dirty));
      },
    });
  }

  function setEditorView(view) {
    state.activeView = view;
    const scheduleVisible = view === "schedule";
    const catalogVisible = view === "catalog";
    $("editor-layout").hidden = scheduleVisible || catalogVisible;
    $("staff-panel").hidden = scheduleVisible || catalogVisible || $("staff-panel").dataset.allowed !== "true";
    $("schedule-view").hidden = !scheduleVisible;
    $("catalog-view").hidden = !catalogVisible;
    $("profile-view-button").classList.toggle("is-current", !scheduleVisible && !catalogVisible);
    $("profile-view-button").setAttribute("aria-pressed", String(!scheduleVisible && !catalogVisible));
    $("catalog-view-button").classList.toggle("is-current", catalogVisible);
    $("catalog-view-button").setAttribute("aria-pressed", String(catalogVisible));
    $("schedule-view-button").classList.toggle("is-current", scheduleVisible);
    $("schedule-view-button").setAttribute("aria-pressed", String(scheduleVisible));
  }

  function localLabel(value) {
    if (!value) return "";
    return String(value).replace("T", " ");
  }

  function offsetLabel(value) {
    if (value === null || value === undefined || value === "") return "";
    const minutes = Number(value);
    const sign = minutes < 0 ? "−" : "+";
    const absolute = Math.abs(minutes);
    return `UTC${sign}${String(Math.floor(absolute / 60)).padStart(2, "0")}:${String(absolute % 60).padStart(2, "0")}`;
  }

  function renderSchedules() {
    const viewButton = $("schedule-view-button");
    const canSchedule = schedulePageVisible();
    $("workspace-views").hidden = !canSchedule && !catalogPageVisible();
    viewButton.hidden = !canSchedule;
    if (!canSchedule && state.activeView === "schedule") setEditorView("profile");
    $("schedule-timezone").textContent = state.scheduleTimezone ? `Page timezone: ${state.scheduleTimezone}` : "Page timezone is not configured";
    const root = $("schedule-list");
    if (!state.schedules.length) {
      const empty = document.createElement("p");
      empty.className = "schedule-empty";
      empty.textContent = "No schedules have been added.";
      root.replaceChildren(empty);
      return;
    }
    root.replaceChildren(...state.schedules.map((schedule) => {
      const displayed = schedule.draft ? { ...schedule, ...schedule.draft } : schedule;
      const row = document.createElement("article");
      row.className = "schedule-row";
      const main = document.createElement("div");
      const title = document.createElement("h3");
      title.textContent = displayed.payload?.title || scheduleTypeNames[schedule.type] || "Schedule";
      const badge = document.createElement("span");
      badge.className = "schedule-state";
      badge.textContent = schedule.draft ? `${schedule.state || "draft"} · draft changes` : schedule.state || "draft";
      const detail = document.createElement("div");
      detail.className = "schedule-detail";
      const period = document.createElement("span");
      period.textContent = displayed.type === "weekly_hours"
        ? (Array.isArray(displayed.recurrence) ? displayed.recurrence.map((entry) => `${scheduleDays[Number(entry.weekday)] || "Day"}: ${entry.allDay ? "All day" : `${entry.start} to ${entry.end}${entry.end < entry.start ? " (overnight)" : ""}`}`).join(" · ") : "No weekly intervals")
        : `${displayed.allDay ? "All day · " : ""}${localLabel(displayed.startsLocal)}${offsetLabel(displayed.startsOffsetMinutes) ? ` ${offsetLabel(displayed.startsOffsetMinutes)}` : ""} to ${localLabel(displayed.endsLocal)}${offsetLabel(displayed.endsOffsetMinutes) ? ` ${offsetLabel(displayed.endsOffsetMinutes)}` : ""}`;
      const transition = document.createElement("span");
      transition.textContent = schedule.nextTransitionUtc ? `Next transition: ${new Date(schedule.nextTransitionUtc).toISOString()} (UTC)` : "No upcoming transition";
      detail.append(period);
      const detailMore = document.createElement("div");
      detailMore.className = "schedule-detail-more";
      if (displayed.startsAtUtc || displayed.endsAtUtc) {
        const utcTimes = document.createElement("span");
        utcTimes.textContent = `UTC: ${displayed.startsAtUtc || ""}${displayed.endsAtUtc ? ` to ${displayed.endsAtUtc}` : ""}`;
        detailMore.append(utcTimes);
      }
      detailMore.append(transition);
      const detailsExpanded = ["scheduled", "live"].includes(schedule.state) || Boolean(schedule.draft);
      detailMore.hidden = !detailsExpanded;
      detail.append(detailMore);
      const detailToggle = document.createElement("button");
      detailToggle.type = "button";
      detailToggle.className = "schedule-detail-toggle";
      detailToggle.textContent = detailsExpanded ? "Hide timing details" : "Show timing details";
      detailToggle.setAttribute("aria-expanded", String(detailsExpanded));
      detailToggle.addEventListener("click", () => {
        const expanded = detailMore.hidden;
        detailMore.hidden = !expanded;
        detailToggle.textContent = expanded ? "Hide timing details" : "Show timing details";
        detailToggle.setAttribute("aria-expanded", String(expanded));
      });
      detail.append(detailToggle);
      main.append(title, badge, detail);
      const actions = document.createElement("div");
      actions.className = "schedule-actions";
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "button button-light button-small";
      edit.textContent = "Edit";
      edit.disabled = !state.page?.capabilities?.includes(scheduleCapability(schedule.type));
      edit.addEventListener("click", () => editSchedule(displayed));
      const publish = document.createElement("button");
      publish.type = "button";
      publish.className = "button button-dark button-small";
      publish.textContent = "Publish schedule";
      publish.disabled = !state.page?.capabilities?.includes(scheduleCapability(schedule.type)) || state.scheduleBusy || ["cancelled", "ended"].includes(schedule.state);
      publish.addEventListener("click", () => publishSchedule(schedule));
      actions.append(edit, publish);
      if (!["cancelled", "ended"].includes(schedule.state)) {
        const cancel = document.createElement("button");
        cancel.type = "button";
        cancel.className = "button button-danger button-small";
        cancel.textContent = "Cancel schedule";
        cancel.disabled = !state.page?.capabilities?.includes(scheduleCapability(schedule.type)) || state.scheduleBusy;
        cancel.addEventListener("click", () => cancelSchedule(schedule));
        actions.append(cancel);
      }
      row.append(main, actions);
      return row;
    }));
  }

  function labeledInput(label, name, type, value = "", required = false) {
    const wrapper = document.createElement("label");
    wrapper.className = "field";
    const title = document.createElement("span");
    title.textContent = label;
    const input = document.createElement("input");
    input.name = name;
    input.type = type;
    input.value = value || "";
    input.required = required;
    if (type === "number") {
      input.min = "-840";
      input.max = "840";
      input.step = "1";
    }
    wrapper.append(title, input);
    return wrapper;
  }

  function labeledTextarea(label, name, value = "") {
    const wrapper = document.createElement("label");
    wrapper.className = "field schedule-field-wide";
    const title = document.createElement("span");
    title.textContent = label;
    const input = document.createElement("textarea");
    input.name = name;
    input.value = value || "";
    input.maxLength = 2000;
    input.required = true;
    wrapper.append(title, input);
    return wrapper;
  }

  function offsetSelect(label, name, local, selectedOffset) {
    const wrapper = document.createElement("label");
    wrapper.className = "field";
    const title = document.createElement("span");
    title.textContent = label;
    const select = document.createElement("select");
    select.name = name;
    select.setAttribute("aria-label", label);
    const prompt = document.createElement("option");
    prompt.value = "";
    prompt.textContent = "Choose only if this time repeats";
    select.append(prompt);
    const offsets = timezoneOffsetsForLocal(local, state.scheduleTimezone);
    offsets.forEach((offset) => {
      const option = document.createElement("option");
      option.value = String(offset);
      option.textContent = offsetLabel(offset);
      select.append(option);
    });
    select.value = selectedOffset === null || selectedOffset === undefined ? "" : String(selectedOffset);
    wrapper.append(title, select);
    return wrapper;
  }

  function timezoneOffsetsForLocal(local, timezone) {
    if (!local || !timezone || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local)) return [];
    const nominal = Date.parse(`${local}:00Z`);
    const formatter = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
    const offsets = new Set();
    for (let hours = -48; hours <= 48; hours += 6) {
      const instant = nominal + hours * 60 * 60 * 1000;
      const parts = Object.fromEntries(formatter.formatToParts(new Date(instant)).map((part) => [part.type, part.value]));
      const localAsUtc = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), Number(parts.hour), Number(parts.minute), Number(parts.second));
      offsets.add((localAsUtc - instant) / 60000);
    }
    return [...offsets].filter((offset) => Number.isInteger(offset) && Math.abs(offset) <= 840).sort((left, right) => right - left);
  }

  function refreshScheduleOffset(offsetName, localName) {
    const selected = $("schedule-fields").querySelector(`[name="${offsetName}"]`);
    const local = $("schedule-fields").querySelector(`[name="${localName}"]`)?.value || "";
    if (!selected) return;
    const previous = selected.value;
    selected.replaceChildren(new Option("Choose only if this time repeats", ""));
    timezoneOffsetsForLocal(local, state.scheduleTimezone).forEach((offset) => selected.add(new Option(offsetLabel(offset), String(offset))));
    selected.value = timezoneOffsetsForLocal(local, state.scheduleTimezone).includes(Number(previous)) ? previous : "";
  }

  function renderWeeklyFields(root, recurrence = []) {
    const fieldset = document.createElement("fieldset");
    fieldset.className = "schedule-fieldset schedule-field-wide";
    const legend = document.createElement("legend");
    legend.textContent = "Weekly hours";
    fieldset.append(legend);
    scheduleDays.forEach((day, weekday) => {
      const previous = recurrence.find((entry) => Number(entry.weekday) === weekday);
      const row = document.createElement("div");
      row.className = "weekday-row";
      const name = document.createElement("span");
      name.textContent = day;
      const open = document.createElement("input");
      open.type = "time";
      open.name = `weekday-${weekday}-start`;
      open.setAttribute("aria-label", `${day} start`);
      open.value = previous?.start || "09:00";
      open.disabled = !previous;
      const close = document.createElement("input");
      close.type = "time";
      close.name = `weekday-${weekday}-end`;
      close.setAttribute("aria-label", `${day} end`);
      close.value = previous?.end || "17:00";
      close.disabled = !previous || previous.allDay;
      const toggle = document.createElement("label");
      toggle.className = "schedule-toggle";
      const allDay = document.createElement("input");
      allDay.type = "checkbox";
      allDay.name = `weekday-${weekday}-all-day`;
      allDay.setAttribute("aria-label", `${day} all day`);
      allDay.checked = previous?.allDay === true;
      allDay.disabled = !previous;
      const allDayText = document.createElement("span");
      allDayText.textContent = "All day";
      toggle.append(allDay, allDayText);
      const openToggle = document.createElement("label");
      openToggle.className = "schedule-toggle";
      const enabled = document.createElement("input");
      enabled.type = "checkbox";
      enabled.checked = Boolean(previous);
      enabled.setAttribute("aria-label", `${day} open`);
      const openText = document.createElement("span");
      openText.textContent = "Open";
      openToggle.append(enabled, openText);
      enabled.addEventListener("change", () => {
        open.disabled = !enabled.checked;
        close.disabled = !enabled.checked || allDay.checked;
        allDay.disabled = !enabled.checked;
      });
      allDay.addEventListener("change", () => { close.disabled = !enabled.checked || allDay.checked; });
      row.append(name, open, close, toggle, openToggle);
      fieldset.append(row);
    });
    root.append(fieldset);
  }

  function renderScheduleForm(schedule = null) {
    const typeSelect = $("schedule-type");
    const type = schedule?.type || typeSelect.value || "weekly_hours";
    typeSelect.value = type;
    state.scheduleFormType = type;
    typeSelect.disabled = Boolean(schedule);
    const root = $("schedule-fields");
    root.replaceChildren();
    $("schedule-form").querySelector(".schedule-form-heading h3").textContent = schedule ? "Edit schedule" : "Add schedule";
    const caps = new Set(state.page?.capabilities || []);
    const canEdit = caps.has(scheduleCapability(type));
    const currentOverride = state.schedules.some((entry) => entry.type === "availability_override" && !["cancelled", "ended"].includes(entry.state) && entry.id !== state.editingScheduleId);
    const overrideConflict = type === "availability_override" && currentOverride;
    $("schedule-save").disabled = !canEdit || state.scheduleBusy || !state.scheduleTimezone || (type === "offer" && !state.editingScheduleId) || overrideConflict;
    if (type === "weekly_hours") {
      renderWeeklyFields(root, schedule?.recurrence || []);
    } else if (type === "availability_override") {
      const decision = document.createElement("label");
      decision.className = "field";
      decision.innerHTML = '<span>Availability</span><select name="override-state" required><option value="open">Open</option><option value="closed">Closed</option></select>';
      if (schedule?.payload?.state) decision.querySelector("select").value = schedule.payload.state;
      root.append(decision, labeledInput("Starts", "startsLocal", "datetime-local", schedule?.startsLocal, true), labeledInput("Expires", "endsLocal", "datetime-local", schedule?.endsLocal, true));
      root.append(offsetSelect("Start UTC offset", "startsOffsetMinutes", schedule?.startsLocal, schedule?.startsOffsetMinutes), offsetSelect("End UTC offset", "endsOffsetMinutes", schedule?.endsLocal, schedule?.endsOffsetMinutes));
      if (state.page?.capabilities?.includes("hours:emergency_manage")) {
        const emergency = document.createElement("label");
        emergency.className = "schedule-toggle schedule-field-wide";
        emergency.innerHTML = '<input type="checkbox" name="emergency"><span>Mark as emergency availability change</span>';
        emergency.querySelector("input").checked = schedule?.payload?.emergency === true;
        root.append(emergency);
      }
    } else if (type === "announcement") {
      root.append(labeledInput("Announcement title", "title", "text", schedule?.payload?.title, true), labeledInput("Starts", "startsLocal", "datetime-local", schedule?.startsLocal, true), labeledTextarea("Message", "message", schedule?.payload?.message), labeledInput("Ends", "endsLocal", "datetime-local", schedule?.endsLocal, true));
      root.append(offsetSelect("Start UTC offset", "startsOffsetMinutes", schedule?.startsLocal, schedule?.startsOffsetMinutes), offsetSelect("End UTC offset", "endsOffsetMinutes", schedule?.endsLocal, schedule?.endsOffsetMinutes));
    } else {
      const notice = document.createElement("p");
      notice.className = "schedule-empty schedule-field-wide";
      notice.textContent = "Offer windows use existing page products. Product selection belongs to the Catalog view. Existing offers are checked for time and product conflicts when published, and a conflict keeps the offer in draft.";
      root.append(notice, labeledInput("Offer title", "title", "text", schedule?.payload?.title, true), labeledInput("Starts", "startsLocal", "datetime-local", schedule?.startsLocal, true), labeledInput("Ends", "endsLocal", "datetime-local", schedule?.endsLocal, true));
      root.append(offsetSelect("Start UTC offset", "startsOffsetMinutes", schedule?.startsLocal, schedule?.startsOffsetMinutes), offsetSelect("End UTC offset", "endsOffsetMinutes", schedule?.endsLocal, schedule?.endsOffsetMinutes));
    }
    if (!canEdit) {
      const note = document.createElement("p");
      note.className = "schedule-empty schedule-field-wide";
      note.textContent = "You do not have permission to edit this schedule type.";
      root.append(note);
    }
    if (overrideConflict) {
      const note = document.createElement("p");
      note.className = "schedule-validation schedule-field-wide";
      note.textContent = "Only one Open or Closed override may be active on this page. Edit or cancel the existing override first.";
      root.append(note);
    }
  }

  function editSchedule(schedule) {
    state.editingScheduleId = schedule.id;
    state.editingSchedule = schedule;
    renderScheduleForm(schedule);
    $("schedule-save").textContent = "Save schedule draft";
    $("schedule-form").scrollIntoView({ behavior: "smooth", block: "start" });
    $("schedule-type").focus();
  }

  function currentScheduleData() {
    const type = $("schedule-type").value;
    const fields = new FormData($("schedule-form"));
    const schedule = { type, timezone: state.scheduleTimezone, allDay: false, startsLocal: null, startsOffsetMinutes: null, endsLocal: null, endsOffsetMinutes: null, recurrence: [], payload: {} };
    if (type === "weekly_hours") {
      schedule.recurrence = scheduleDays.flatMap((day, weekday) => {
        const enabled = $("schedule-fields").querySelector(`[aria-label="${day} open"]`);
        if (!enabled?.checked) return [];
        const allDay = Boolean(fields.get(`weekday-${weekday}-all-day`));
        const start = $("schedule-fields").querySelector(`[name="weekday-${weekday}-start"]`).value;
        const end = $("schedule-fields").querySelector(`[name="weekday-${weekday}-end"]`).value;
        return [{ weekday, start: allDay ? "00:00" : start, end: allDay ? "00:00" : end, allDay }];
      });
      return schedule;
    }
    schedule.startsLocal = String(fields.get("startsLocal") || "");
    schedule.endsLocal = String(fields.get("endsLocal") || "");
    schedule.startsOffsetMinutes = fields.get("startsOffsetMinutes") === "" ? null : Number(fields.get("startsOffsetMinutes"));
    schedule.endsOffsetMinutes = fields.get("endsOffsetMinutes") === "" ? null : Number(fields.get("endsOffsetMinutes"));
    if (type === "availability_override") schedule.payload = { state: String(fields.get("override-state")), emergency: Boolean(fields.get("emergency")) };
    if (type === "announcement") schedule.payload = { title: String(fields.get("title") || "").trim(), message: String(fields.get("message") || "").trim() };
    if (type === "offer") schedule.payload = { title: String(fields.get("title") || "").trim(), eligibleProductIds: state.editingSchedule?.payload?.eligibleProductIds || state.editingSchedule?.eligibleProductIds || [] };
    return schedule;
  }

  function scheduleMutationBody(schedule) {
    return {
      businessId: state.businessId,
      expectedRevisions: state.scheduleRevisions || expectedRevisions(),
      expectedScheduleRevision: state.editingScheduleId ? Number(state.schedules.find((entry) => entry.id === state.editingScheduleId)?.revision || 0) : 0,
      expectedGeneration: state.editingScheduleId ? Number(state.schedules.find((entry) => entry.id === state.editingScheduleId)?.generation || 0) : 0,
      schedule,
    };
  }

  function scheduleIdempotencyKey(key, fingerprint) {
    const previous = state.scheduleAttempts.get(key);
    if (previous?.fingerprint === fingerprint) return previous.key;
    const attempt = { fingerprint, key: newOperationId() };
    state.scheduleAttempts.set(key, attempt);
    return attempt.key;
  }

  async function submitScheduleDraft(event) {
    event.preventDefault();
    if (state.scheduleBusy || !state.page || !state.scheduleTimezone) return;
    clearScheduleFeedback();
    const form = $("schedule-form");
    if (!form.reportValidity()) return;
    const schedule = currentScheduleData();
    if (schedule.type === "weekly_hours" && !schedule.recurrence.length) {
      showScheduleFeedback("Choose at least one open day.", true);
      return;
    }
    const scheduleId = state.editingScheduleId;
    const fingerprint = JSON.stringify({ schedule, scheduleId, revisions: state.scheduleRevisions || expectedRevisions() });
    const idempotencyKey = scheduleIdempotencyKey(`draft:${scheduleId || "new"}`, fingerprint);
    state.scheduleBusy = true;
    renderSchedules();
    try {
      const path = `/owner/pages/${encodeURIComponent(state.pageId)}/schedules${scheduleId ? `/${encodeURIComponent(scheduleId)}/draft` : ""}`;
      await api(path, {
        method: scheduleId ? "PUT" : "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
        body: JSON.stringify(scheduleMutationBody(schedule)),
      });
      state.editingScheduleId = "";
      state.editingSchedule = null;
      state.scheduleAttempts.delete(`draft:${scheduleId || "new"}`);
      setScheduleDirty(false);
      await loadSchedules();
      showScheduleFeedback("Schedule draft saved. The public page has not changed.");
    } catch (error) {
      const validation = $("schedule-validation");
      validation.textContent = scheduleErrorText[error.code] || "Could not save this schedule draft. Your public page has not changed.";
      validation.hidden = false;
    } finally {
      state.scheduleBusy = false;
      renderSchedules();
    }
  }

  async function mutateSchedule(schedule, action) {
    if (state.scheduleBusy) return;
    clearScheduleFeedback();
    state.scheduleBusy = true;
    renderSchedules();
    try {
      const key = `${action}:${schedule.id}:${schedule.generation}`;
      const fingerprint = JSON.stringify({ action, id: schedule.id, generation: schedule.generation, revision: schedule.revision, revisions: state.scheduleRevisions || expectedRevisions() });
      const result = await api(`/owner/pages/${encodeURIComponent(state.pageId)}/schedules/${encodeURIComponent(schedule.id)}/${action}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": scheduleIdempotencyKey(key, fingerprint) },
        body: JSON.stringify({ businessId: state.businessId, expectedRevisions: state.scheduleRevisions || expectedRevisions(), expectedScheduleRevision: Number(schedule.revision || 0), expectedGeneration: Number(schedule.generation || 0) }),
      });
      showScheduleFeedback(action === "publish" ? "Schedule accepted. Public visibility is pending verification." : "Schedule cancellation accepted. The public change is pending verification.");
      if (result.operationId) await pollScheduleOperation(result.operationId);
      state.scheduleAttempts.delete(key);
      await loadSchedules();
    } catch (error) {
      showScheduleFeedback(scheduleErrorText[error.code] || `Could not ${action} this schedule. Reload and try again.`, true);
    } finally {
      state.scheduleBusy = false;
      renderSchedules();
    }
  }

  async function pollScheduleOperation(operationId) {
    const delays = [500, 1000, 2000, 3000, 3000, 3000, 3000, 3000];
    for (const wait of delays) {
      await new Promise((resolve) => window.setTimeout(resolve, wait));
      let operation;
      try {
        operation = await api(`/owner/operations/${encodeURIComponent(operationId)}`);
      } catch {
        showScheduleFeedback("Schedule was accepted. Its public transition is still pending verification.");
        return;
      }
      if (["delivered", "completed", "verified"].includes(operation.status)) {
        showScheduleFeedback("Schedule publication verified.");
        return;
      }
      if (["failed", "stale", "reconciled"].includes(operation.status)) {
        showScheduleFeedback("Schedule publication did not complete. The existing public page remains active.", true);
        return;
      }
    }
    showScheduleFeedback("Schedule was accepted. Verification is still in progress. Reload schedules to check its state.");
  }

  function publishSchedule(schedule) { return mutateSchedule(schedule, "publish"); }
  function cancelSchedule(schedule) { return mutateSchedule(schedule, "cancel"); }

  function renderPublicationStatus() {
    const publicationPointer = state.page?.publishedPublicationId || state.page?.published_publication_id
      || state.page?.publication || state.page?.activePublication;
    const active = state.page?.published === true || Boolean(publicationPointer);
    const node = $("publication-status");
    node.classList.toggle("is-published", Boolean(active));
    const version = Number.isSafeInteger(state.page?.publishedVersion) ? ` v${state.page.publishedVersion}` : "";
    const publishedRevision = Number.isSafeInteger(state.page?.publishedPageRevision) ? state.page.publishedPageRevision : null;
    const draftRevision = Number(state.page?.revisions?.page ?? state.page?.revisions?.draft);
    const newerDraft = active && publishedRevision !== null && Number.isSafeInteger(draftRevision) && draftRevision > publishedRevision;
    node.replaceChildren();
    const status = document.createElement("span");
    status.className = "publication-status-label";
    status.textContent = active ? `Published version${version} active` : "No published version";
    const dot = document.createElement("span");
    dot.className = "status-dot";
    node.append(dot, status);
    if (newerDraft) {
      const draft = document.createElement("span");
      draft.className = "publication-draft-revision";
      draft.textContent = `Draft revision ${draftRevision} is newer than published revision ${publishedRevision}`;
      node.append(draft);
    }
  }

  function isSectionEditable(section) {
    if (section.editable !== undefined) return section.editable === true;
    const capabilities = new Set(state.page?.capabilities || []);
    const required = section.capabilities?.find((capability) => capability !== "page:read") || sectionCapability[section.kind];
    return Boolean(required && capabilities.has(required));
  }

  function renderSections() {
    const sections = state.sections;
    elements.sectionCount.textContent = String(sections.length);
    $("section-empty").hidden = sections.length > 0;
    elements.editorLayout.hidden = false;
    elements.sections.replaceChildren(...sections.map((section) => {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = `section-choice${section.id === state.selectedSectionId ? " is-selected" : ""}`;
      button.setAttribute("aria-current", section.id === state.selectedSectionId ? "true" : "false");
      const name = document.createElement("span");
      name.className = "section-choice-name";
      name.textContent = section.title || titleFrom(section.kind);
      const kind = document.createElement("span");
      kind.className = "section-choice-kind";
      kind.textContent = titleFrom(section.kind);
      const marker = document.createElement("span");
      marker.className = `section-marker${section.enabled === false ? " is-hidden" : ""}`;
      marker.setAttribute("aria-label", section.enabled === false ? "Hidden" : "Visible");
      button.append(name, kind, marker);
      button.addEventListener("click", () => selectSection(section.id));
      item.append(button);
      return item;
    }));
    elements.editor.hidden = false;
    if (!state.selectedSectionId && sections.length) state.selectedSectionId = sections[0].id;
    renderSelectedSection();
    updateActionAvailability();
  }

  function titleFrom(value = "") {
    return String(value).replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
  }

  function selectSection(id) {
    state.selectedSectionId = id;
    renderSections();
  }

  function moveSection(index, offset) {
    const target = index + offset;
    if (target < 0 || target >= state.sections.length) return;
    const [section] = state.sections.splice(index, 1);
    state.sections.splice(target, 0, section);
    setDirty(true);
    renderSections();
  }

  function renderSelectedSection() {
    const section = state.sections.find((item) => item.id === state.selectedSectionId);
    const editable = section && isSectionEditable(section);
    $("section-editor").hidden = !section || !editable;
    $("section-readonly").hidden = !section || editable;
    $("permission-empty").hidden = Boolean(section) || !state.page;
    if (!section) return;
    elements.sectionTitle.textContent = section.title || titleFrom(section.kind);
    elements.sectionKind.textContent = titleFrom(section.kind);
    const reorderAllowed = state.page.capabilities.includes("page:reorder");
    $("reorder-controls").hidden = !reorderAllowed;
    const index = state.sections.findIndex((item) => item.id === section.id);
    $("move-up").disabled = !reorderAllowed || index === 0 || state.saving;
    $("move-down").disabled = !reorderAllowed || index === state.sections.length - 1 || state.saving;
    $("move-up").onclick = () => moveSection(index, -1);
    $("move-down").onclick = () => moveSection(index, 1);
    renderFields(section);
  }

  function makeField(label, value, onChange, options = {}) {
    const wrapper = document.createElement("label");
    wrapper.className = `field${options.wide ? " field-wide" : ""}`;
    const title = document.createElement("span");
    title.textContent = label;
    const input = options.multiline ? document.createElement("textarea") : document.createElement("input");
    if (options.multiline) input.rows = 4;
    else input.type = options.type || "text";
    input.value = value ?? "";
    input.dir = options.direction || "auto";
    input.maxLength = options.maxLength || 2048;
    input.disabled = state.saving;
    input.addEventListener("input", () => onChange(options.type === "checkbox" ? input.checked : input.value));
    if (options.type === "checkbox") {
      input.checked = Boolean(value);
      wrapper.classList.add("field-checkbox");
    }
    wrapper.append(title, input);
    return wrapper;
  }

  function renderFields(section) {
    elements.sectionFields.replaceChildren();
    const content = section.content || {};
    const scalarEntries = Object.entries(content).filter(([key, value]) => editableContentKeys.has(key) && (typeof value === "string" || typeof value === "number" || typeof value === "boolean"));
    const heroEntries = section.kind === "hero"
      ? ["location", "openingSummary", "ctaLabel", "ctaUrl"]
        .filter((key) => !Object.hasOwn(content, key))
        .map((key) => [key, ""])
      : [];
    [...scalarEntries, ...heroEntries].forEach(([key, value]) => {
      const update = (next) => { section.content[key] = next; setDirty(true); };
      const label = readableKeys[key] || titleFrom(key);
      if (typeof value === "boolean" || key === "enabled") elements.sectionFields.append(makeField(label, value, update, { type: "checkbox" }));
      else elements.sectionFields.append(makeField(label, value, update, {
        multiline: ["description", "answer", "quote", "context"].includes(key),
        direction: /url|phone|whatsapp|email|color/i.test(key) ? "ltr" : "auto",
        wide: ["description", "answer", "quote"].includes(key),
        type: key === "email" ? "email" : key === "ctaUrl" ? "url" : "text",
        maxLength: key === "ctaLabel" ? 80 : key === "location" || key === "openingSummary" ? 160 : 2048,
      }));
    });
    const items = Array.isArray(content.items) ? content.items : entrySectionKinds.has(section.kind) ? (content.items = []) : null;
    if (items) {
      const header = document.createElement("div");
      header.className = "entries-heading";
      const heading = document.createElement("h3");
      heading.textContent = "Entries";
      const add = document.createElement("button");
      add.type = "button";
      add.className = "button button-light button-small";
      add.textContent = "Add entry";
      add.disabled = state.saving;
      add.addEventListener("click", () => {
        const entry = newEntryForSection(section.kind);
        content.items.push(entry);
        setDirty(true);
        renderFields(section);
      });
      header.append(heading, add);
      elements.sectionFields.append(header);
      items.forEach((entry, index) => renderEntry(section, entry, index));
    }
    const canUpload = state.page.capabilities.includes("media:upload") && ["gallery", "services", "featured_items", "hero", "branches"].includes(section.kind);
    $("media-controls").hidden = !canUpload;
    $("media-input").value = "";
    if (!canUpload) state.uploadedMediaAsset = null;
    $("upload-status").textContent = state.uploadedMediaAsset ? `Validated image ${state.uploadedMediaAsset.id} (${formatBytes(state.uploadedMediaAsset.sizeBytes)}). Choose where to use it.` : "";
    $("upload-status").className = state.uploadedMediaAsset ? "upload-status upload-success" : "upload-status";
    renderMediaAttachmentActions(section, canUpload);
  }

  function newEntryForSection(kind) {
    const id = crypto.randomUUID();
    if (kind === "faq") return { id, question: "", answer: "" };
    if (kind === "testimonials") return { id, quote: "", authorName: "", context: "" };
    if (kind === "gallery") return { id, url: "", mediaId: "", alt: "", caption: "" };
    return { id, label: "", value: "", url: "" };
  }

  function renderMediaAttachmentActions(section, canUpload) {
    const root = $("media-attach-actions");
    root.replaceChildren();
    root.hidden = !canUpload || !state.uploadedMediaAsset || state.uploadedMediaAsset.sectionId !== section.id;
    if (root.hidden) return;
    const attach = (label, apply) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "button button-light button-small";
      button.textContent = label;
      button.addEventListener("click", () => {
        apply(state.uploadedMediaAsset.id);
        setDirty(true);
        renderFields(section);
        showUploadStatus("Image added to this draft. Save the draft to keep the reference.", "success");
      });
      root.append(button);
    };
    if (section.kind === "hero") {
      attach("Use as cover", (id) => { section.content.coverMediaId = id; });
      attach("Use as logo", (id) => { section.content.logoMediaId = id; });
      return;
    }
    const items = Array.isArray(section.content?.items) ? section.content.items : [];
    if (items.length) {
      items.forEach((item, index) => attach(`Use for entry ${index + 1}`, (id) => { item.mediaId = id; }));
      return;
    }
    const hint = document.createElement("span");
    hint.className = "upload-status";
    hint.textContent = "Add an entry before assigning this image.";
    root.append(hint);
  }

  function renderEntry(section, entry, index) {
    const card = document.createElement("fieldset");
    card.className = "entry-fields";
    const legend = document.createElement("legend");
    legend.textContent = `Entry ${index + 1}`;
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "remove-entry";
    remove.textContent = "Remove";
    remove.setAttribute("aria-label", `Remove entry ${index + 1}`);
    remove.disabled = state.saving;
    remove.addEventListener("click", () => {
      section.content.items = section.content.items.filter((item) => item !== entry);
      setDirty(true);
      renderFields(section);
    });
    card.append(legend, remove);
    Object.entries(entry).filter(([key, value]) => editableContentKeys.has(key) && (typeof value === "string" || typeof value === "number" || typeof value === "boolean")).forEach(([key, value]) => {
      const label = readableKeys[key] || titleFrom(key);
      card.append(makeField(label, value, (next) => { entry[key] = next; setDirty(true); }, {
        type: key === "enabled" ? "checkbox" : key === "email" ? "email" : "text",
        direction: /url|phone|whatsapp|email/i.test(key) ? "ltr" : "auto",
        multiline: ["description", "answer", "quote"].includes(key),
      }));
    });
    elements.sectionFields.append(card);
  }

  function expectedRevisions() {
    const value = state.page?.revisions || {};
    return { draft: Number(value.draft || 0), page: Number(value.page || 0), grant: Number(value.grant || 0), assignment: Number(value.assignment || 0) };
  }

  function newOperationId() { return crypto.randomUUID(); }

  function cancelPublish() {
    if (!state.publishController) return;
    state.publishController.abort();
    state.publishController = null;
    state.saving = false;
    updateActionAvailability();
  }

  function publishIdempotencyKey(pageId, revisions) {
    const revisionKey = JSON.stringify(revisions);
    if (state.publishAttempt?.pageId !== pageId || state.publishAttempt.revisionKey !== revisionKey) {
      state.publishAttempt = { pageId, revisionKey, key: newOperationId() };
    }
    return state.publishAttempt.key;
  }

  function delay(milliseconds, signal) {
    return new Promise((resolve, reject) => {
      const finish = () => {
        signal.removeEventListener("abort", abort);
        resolve();
      };
      const abort = () => {
        window.clearTimeout(timer);
        signal.removeEventListener("abort", abort);
        reject(new DOMException("Publishing was canceled.", "AbortError"));
      };
      const timer = window.setTimeout(finish, milliseconds);
      signal.addEventListener("abort", abort, { once: true });
      if (signal.aborted) abort();
    });
  }

  async function readPublicationOperation(operationId, signal) {
    const requestController = new AbortController();
    const forwardAbort = () => requestController.abort();
    signal.addEventListener("abort", forwardAbort, { once: true });
    const timeout = window.setTimeout(() => requestController.abort(), 5000);
    try {
      return await api(`/owner/operations/${encodeURIComponent(operationId)}`, { signal: requestController.signal });
    } catch (error) {
      if (signal.aborted) throw error;
      if (requestController.signal.aborted) throw new Error("Publication status request timed out.");
      throw error;
    } finally {
      window.clearTimeout(timeout);
      signal.removeEventListener("abort", forwardAbort);
    }
  }

  async function pollPublication(operationId, signal) {
    const delays = [500, 1000, 2000, 3000, 3000, 3000, 3000, 3000, 3000, 3000, 3000];
    let lastOperation = null;
    for (const wait of delays) {
      await delay(wait, signal);
      lastOperation = await readPublicationOperation(operationId, signal);
      if (lastOperation.status === "delivered" && lastOperation.publicationId) return lastOperation;
      if (lastOperation.status === "failed") throw new ApiError(503, "publication_failed");
    }
    return lastOperation;
  }

  function showPublicationDelivered() {
    state.page.published = true;
    renderPublicationStatus();
    showFeedback("Page published successfully.");
  }

  async function refreshPublishedPageProjection() {
    const page = await api(`/owner/pages/${encodeURIComponent(state.pageId)}?businessId=${encodeURIComponent(state.businessId)}`).catch(() => null);
    if (!page) return;
    const projection = page.page || page;
    state.page = { ...state.page, ...projection };
    renderPublicationStatus();
  }

  function publicationPendingMessage(operation) {
    const diagnostic = operation?.routeDiagnostic;
    const version = Number.isSafeInteger(state.page?.publishedVersion) ? ` version ${state.page.publishedVersion}` : "";
    const activeMessage = state.page?.published || state.page?.publishedPublicationId || state.page?.published_publication_id
      ? `The active published${version} remains live. ` : "";
    let pendingMessage = "The Worker has not returned a production route result yet.";
    if (diagnostic) {
      const route = Number.isSafeInteger(diagnostic.routeIndex) ? `route ${diagnostic.routeIndex + 1}` : "the public route";
      const status = Number.isInteger(diagnostic.status) ? `, HTTP ${diagnostic.status}` : "";
      pendingMessage = `Cloudflare is still checking ${route} (${diagnostic.code}${status}).`;
    } else if (operation?.pendingReason) {
      const pendingMessages = {
        deployment_lookup_incomplete: "Cloudflare has not confirmed the Pages deployment record yet. The active publication remains live. Reconcile this operation before publishing again.",
        deployment_stage_pending: "The Pages production deployment is still running. The active publication remains live. Check this operation again before publishing again.",
        production_verification_pending: "Pages has not returned a production route result yet. The active publication remains live. Reconcile this operation before publishing again.",
        production_verification_unavailable: "Cloudflare could not complete the production route check. Reconcile this operation before publishing again.",
        production_route_mismatch: "Cloudflare found a production route contract mismatch. Keep the active publication and reconcile the reported route before publishing again.",
        verified_preview_missing: "The Worker cannot resume because verified preview state is missing. Contact support before publishing again.",
        pages_lease_lost: "The Pages lease was lost during verification. Reconcile this operation before publishing again.",
        pages_target_busy: "Another publication currently holds the shared Pages target. The active published page remains live. Check this operation after that publication finishes, and do not start another publish.",
      };
      pendingMessage = pendingMessages[operation.pendingReason] || `Cloudflare reports ${operation.pendingReason.replaceAll("_", " ")}.`;
    } else if (operation?.status === "in_progress") {
      pendingMessage = "Production verification is still pending, and the Worker has not returned a route diagnostic.";
    }
    return `${activeMessage}${pendingMessage} Reload workspace to check status before publishing again.`;
  }

  async function saveDraft() {
    if (state.saving || !state.dirty || !state.page) return false;
    state.saving = true;
    updateActionAvailability();
    clearFeedback();
    try {
      const result = await api(`/owner/pages/${encodeURIComponent(state.pageId)}/draft`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", "Idempotency-Key": newOperationId() },
        body: JSON.stringify({ businessId: state.businessId, ...buildDraftUpdate() }),
      });
      if (result.revisions) state.page.revisions = result.revisions;
      renderPublicationStatus();
      setDirty(false);
      showFeedback("Draft saved. Your public page has not changed.");
      return true;
    } catch (error) {
      displayError(error, "save");
      return false;
    } finally {
      state.saving = false;
      updateActionAvailability();
      renderSelectedSection();
    }
  }

  function buildDraftUpdate() {
    const patch = { sections: state.sections.filter(isSectionEditable).map((section) => ({ sectionId: section.id, content: section.content })) };
    if (state.page.capabilities.includes("page:reorder")) patch.order = state.sections.map((section) => section.id);
    return { expectedRevisions: expectedRevisions(), patch };
  }

  async function requestPublication(pageId, revisions, idempotencyKey, signal) {
    return api(`/owner/pages/${encodeURIComponent(pageId)}/publish`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
      body: JSON.stringify({ businessId: state.businessId, expectedRevisions: revisions }),
      signal,
    });
  }

  async function finishPublication(publication, signal) {
    if (publication.status === "delivered" && publication.publicationId) {
      showPublicationDelivered();
      await refreshPublishedPageProjection();
      return;
    }
    if (publication.status !== "in_progress" || !publication.operationId) throw new ApiError(502, "invalid_publication_response");
    showFeedback("Publishing your page...", "progress");
    const lastOperation = await pollPublication(publication.operationId, signal);
    if (lastOperation?.status === "delivered" && lastOperation.publicationId) {
      showPublicationDelivered();
      await refreshPublishedPageProjection();
    } else {
      await refreshPublishedPageProjection();
      showFeedback(publicationPendingMessage(lastOperation), "error");
    }
  }

  async function saveAndPublish() {
    if (state.dirty && !await saveDraft()) return;
    const pageId = state.pageId;
    const revisions = expectedRevisions();
    const controller = new AbortController();
    state.publishController = controller;
    state.saving = true;
    updateActionAvailability();
    clearFeedback();
    try {
      const idempotencyKey = publishIdempotencyKey(pageId, revisions);
      const publication = await requestPublication(pageId, revisions, idempotencyKey, controller.signal);
      await finishPublication(publication, controller.signal);
    } catch (error) {
      if (error.name !== "AbortError") displayError(error, "publish");
    } finally {
      if (state.publishController === controller) {
        state.publishController = null;
        state.saving = false;
        updateActionAvailability();
      }
    }
  }

  async function loadPreview() {
    if (!state.page?.capabilities?.includes("page:preview")) return;
    if (state.dirty && !await saveDraft()) return;
    try {
      const query = new URLSearchParams({ businessId: state.businessId });
      const payload = await api(`/owner/pages/${encodeURIComponent(state.pageId)}/preview?${query}`, { headers: { Accept: "application/json" } });
      const page = payload.page || payload;
      const previewPageId = state.pageId;
      const previewBusinessId = state.businessId;
      const mediaUrls = await loadPreviewMedia(page, previewBusinessId, previewPageId);
      if (state.pageId !== previewPageId || state.businessId !== previewBusinessId) {
        Object.values(mediaUrls).forEach(URL.revokeObjectURL);
        return;
      }
      state.previewObjectUrls = Object.values(mediaUrls);
      renderPrivatePreview(page, mediaUrls);
      $("preview-dialog").showModal();
    } catch (error) {
      displayError(error, "preview");
    }
  }

  async function loadPreviewMedia(page, businessId, pageId) {
    const assetIds = new Set();
    for (const section of Array.isArray(page.sections) ? page.sections : []) {
      const content = section?.content && typeof section.content === "object" ? section.content : {};
      if (typeof content.coverMediaId === "string" && content.coverMediaId) assetIds.add(content.coverMediaId);
      if (typeof content.logoMediaId === "string" && content.logoMediaId) assetIds.add(content.logoMediaId);
      if (typeof content.mediaId === "string" && content.mediaId) assetIds.add(content.mediaId);
      for (const entry of Array.isArray(content.items) ? content.items : []) {
        if (entry && typeof entry.mediaId === "string" && entry.mediaId) assetIds.add(entry.mediaId);
      }
    }
    const createdUrls = [];
    try {
      const entries = await Promise.all([...assetIds].map(async (assetId) => {
        const query = new URLSearchParams({ businessId, pageId });
        const response = await fetch(`/owner/media/${encodeURIComponent(assetId)}?${query}`, {
          credentials: "same-origin", cache: "no-store", headers: { Accept: "image/*" },
        });
        if (!response.ok) throw new Error("Private preview image is unavailable.");
        const objectUrl = URL.createObjectURL(await response.blob());
        createdUrls.push(objectUrl);
        return [assetId, objectUrl];
      }));
      return Object.fromEntries(entries);
    } catch (error) {
      createdUrls.forEach(URL.revokeObjectURL);
      throw error;
    }
  }

  function releasePreviewObjectUrls() {
    state.previewObjectUrls.forEach(URL.revokeObjectURL);
    state.previewObjectUrls = [];
  }

  function renderPrivatePreview(page, mediaUrls) {
    const previewDocument = $("preview-frame").contentDocument;
    if (!previewDocument?.body) throw new Error("Private preview is unavailable.");
    const title = previewDocument.createElement("h1");
    title.textContent = page.pageName || page.name || "Private page preview";
    const status = previewDocument.createElement("p");
    status.className = "preview-status";
    status.textContent = "Private draft preview. This content is not public.";
    const sections = renderPreviewSections(previewDocument, page.sections, mediaUrls, title.textContent);
    const style = previewDocument.createElement("style");
    style.textContent = `
      * { box-sizing: border-box; }
      html { min-width: 0; background: #e7dac3; }
      body { max-width: 560px; min-height: 100vh; margin: 0 auto; padding: 20px 16px; color: #491024; background: #e7dac3; font: 15px/1.55 system-ui, sans-serif; overflow-wrap: anywhere; word-break: break-word; }
      h1 { margin: 0 0 4px; font-size: 24px; line-height: 1.25; }
      .preview-status { margin: 0 0 20px; color: #53625d; font-size: 13px; }
      .preview-sections { display: grid; gap: 14px; }
      .preview-section { min-width: 0; padding: 14px; border: 1px solid #cfbea1; border-radius: 6px; background: #f8f4ec; }
      .preview-section h2 { margin: 0 0 12px; font-size: 18px; line-height: 1.35; }
      .preview-fields { display: grid; gap: 10px; margin: 0; }
      .preview-field { min-width: 0; }
      .preview-field dt { margin-bottom: 2px; color: #5b625d; font-size: 12px; font-weight: 650; }
      .preview-field dd { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; word-break: break-word; }
      .preview-items { display: grid; gap: 10px; margin: 12px 0 0; padding: 0; list-style: none; }
      .preview-item { min-width: 0; padding-top: 10px; border-top: 1px solid #eceeec; }
      .preview-item h3 { margin: 0 0 8px; font-size: 15px; }
      .preview-empty { color: #68706b; font-size: 14px; }
      .preview-hero { position: relative; min-height: 390px; display: flex; align-items: end; overflow: hidden; padding: 0; border: 0; background: #491024; color: #f8f4eb; }
      .preview-hero-cover { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
      .preview-hero-shade { position: absolute; inset: 25% 0 0; background: linear-gradient(180deg, #20071300, #200713ed); }
      .preview-hero-content { position: relative; width: 100%; padding: 88px 20px 22px; text-align: center; }
      .preview-hero-logo { width: 80px; height: 80px; margin: 0 auto 14px; border: 3px solid #f8f4eb; border-radius: 50%; object-fit: cover; background: #681a32; }
      .preview-hero h2 { margin: 0; color: #f8f4eb; font-size: 26px; overflow-wrap: anywhere; }
      .preview-hero-tagline { margin: 7px 0 0; color: #f8f4eb; font-size: 14px; }
      .preview-hero-description { margin: 7px 0 0; color: #f8f4eb; font-size: 13px; }
      .preview-hero-meta { display: grid; gap: 4px; margin-top: 14px; color: #f8f4eb; font-size: 12px; }
      .preview-hero-cta { display: inline-flex; min-height: 44px; align-items: center; justify-content: center; margin-top: 15px; padding: 9px 16px; border-radius: 6px; background: #d7ad58; color: #491024; font-weight: 700; text-decoration: none; }
      .preview-hero-cta[aria-disabled="true"] { opacity: .65; }
      @media(max-width:480px) { body { padding: 16px 12px; } .preview-section { padding: 12px; } h1 { font-size: 21px; } .preview-hero { min-height: 360px; } }
    `;
    previewDocument.head.replaceChildren(style);
    previewDocument.body.className = "private-preview";
    previewDocument.body.replaceChildren(title, status, sections);
  }

  function renderPreviewSections(previewDocument, pageSections, mediaUrls, pageName) {
    const sections = previewDocument.createElement("main");
    sections.className = "preview-sections";
    for (const section of Array.isArray(pageSections) ? pageSections : []) {
      if (section?.kind === "hero") {
        sections.append(renderPreviewHero(previewDocument, section, mediaUrls, pageName));
        continue;
      }
      const article = previewDocument.createElement("section");
      article.className = "preview-section";
      const heading = previewDocument.createElement("h2");
      heading.textContent = section.title || section.kind || "Section";
      article.append(heading);
      const content = section.content && typeof section.content === "object" ? section.content : {};
      const fields = renderPreviewFields(previewDocument, content, mediaUrls);
      if (fields) article.append(fields);
      const items = Array.isArray(content.items) ? content.items : [];
      if (items.length) {
        const list = previewDocument.createElement("ul");
        list.className = "preview-items";
        items.forEach((item) => {
          if (!item || typeof item !== "object" || Array.isArray(item)) return;
          const entry = previewDocument.createElement("li");
          entry.className = "preview-item";
          const itemFields = renderPreviewFields(previewDocument, item, mediaUrls);
          const itemTitle = item.title || item.label || item.question || item.authorName || item.name;
          if (itemTitle) {
            const subheading = previewDocument.createElement("h3");
            subheading.textContent = String(itemTitle);
            entry.append(subheading);
          }
          if (itemFields) entry.append(itemFields);
          if (entry.childNodes.length) list.append(entry);
        });
        if (list.childNodes.length) article.append(list);
      }
      if (article.childNodes.length === 1) {
        const empty = previewDocument.createElement("p");
        empty.className = "preview-empty";
        empty.textContent = "No previewable content.";
        article.append(empty);
      }
      sections.append(article);
    }
    return sections;
  }

  function renderPreviewHero(previewDocument, section, mediaUrls, pageName) {
    const content = section.content && typeof section.content === "object" ? section.content : {};
    const hero = previewDocument.createElement("section");
    hero.className = "preview-section preview-hero";
    appendPreviewImage(previewDocument, hero, "preview-hero-cover", mediaUrls[content.coverMediaId], content.coverAlt);
    const shade = previewDocument.createElement("div");
    shade.className = "preview-hero-shade";
    hero.append(shade, renderPreviewHeroCopy(previewDocument, content, mediaUrls, pageName));
    return hero;
  }

  function renderPreviewHeroCopy(previewDocument, content, mediaUrls, pageName) {
    const copy = previewDocument.createElement("div");
    copy.className = "preview-hero-content";
    appendPreviewImage(previewDocument, copy, "preview-hero-logo", mediaUrls[content.logoMediaId], content.logoAlt || `${pageName} logo`);
    const heading = previewDocument.createElement("h2");
    heading.textContent = pageName || "Business";
    copy.append(heading);
    appendPreviewHeroDetails(previewDocument, copy, content);
    return copy;
  }

  function appendPreviewHeroDetails(previewDocument, copy, content) {
    appendHeroText(previewDocument, copy, "preview-hero-tagline", content.tagline);
    appendHeroText(previewDocument, copy, "preview-hero-description", content.description);
    const metadata = previewDocument.createElement("div");
    metadata.className = "preview-hero-meta";
    appendHeroText(previewDocument, metadata, "", content.location);
    appendHeroText(previewDocument, metadata, "", content.openingSummary);
    if (metadata.childNodes.length) copy.append(metadata);
    const ctaLabel = String(content.ctaLabel || "").trim();
    if (ctaLabel) copy.append(renderPreviewCta(previewDocument, ctaLabel, content.ctaUrl));
  }

  function appendPreviewImage(previewDocument, parent, className, src, alt) {
    if (!src) return;
    const image = previewDocument.createElement("img");
    image.className = className;
    image.src = src;
    image.alt = String(alt || "");
    parent.append(image);
  }

  function appendHeroText(previewDocument, parent, className, value) {
    const text = String(value || "").trim();
    if (!text) return;
    const node = previewDocument.createElement("p");
    if (className) node.className = className;
    node.textContent = text;
    parent.append(node);
  }

  function renderPreviewCta(previewDocument, label, value) {
    const href = safePreviewHref(value);
    const cta = previewDocument.createElement(href ? "a" : "span");
    cta.className = "preview-hero-cta";
    cta.textContent = label;
    if (href) {
      cta.setAttribute("href", href);
      if (/^https?:/i.test(href)) {
        cta.target = "_blank";
        cta.rel = "noopener noreferrer";
      }
    } else {
      cta.setAttribute("aria-disabled", "true");
    }
    return cta;
  }

  function safePreviewHref(value) {
    const href = String(value || "").trim();
    if (!href || /[\u0000-\u0020\\]/.test(href)) return "";
    if (/^(tel:|mailto:)/i.test(href)) return href;
    if (href.startsWith("/") && !href.startsWith("//") && !href.split("/").includes("..")) return href;
    try {
      const url = new URL(href);
      return ["https:", "http:"].includes(url.protocol) && !url.username && !url.password ? href : "";
    } catch {
      return "";
    }
  }

  function renderPreviewFields(previewDocument, values, mediaUrls) {
    const supportedValues = Object.entries(values).filter(([key, value]) => editableContentKeys.has(key) && key !== "items" && (typeof value === "string" || typeof value === "number" || typeof value === "boolean") && value !== "");
    if (!supportedValues.length) return null;
    const list = previewDocument.createElement("dl");
    list.className = "preview-fields";
    for (const [key, value] of supportedValues) {
      const field = previewDocument.createElement("div");
      field.className = "preview-field";
      const label = previewDocument.createElement("dt");
      label.textContent = readableKeys[key] || titleFrom(key);
      const detail = previewDocument.createElement("dd");
      if (key === "mediaId" && mediaUrls[value]) {
        const image = previewDocument.createElement("img");
        image.src = mediaUrls[value];
        image.alt = String(values.alt || "");
        image.loading = "lazy";
        image.style.cssText = "display:block;max-width:100%;max-height:320px;object-fit:contain";
        detail.append(image);
      } else {
        detail.textContent = key === "mediaId" ? "Private image unavailable" : key === "enabled" ? (value ? "Visible" : "Hidden") : String(value);
      }
      field.append(label, detail);
      list.append(field);
    }
    return list;
  }

  function showUploadStatus(message, kind = "success") {
    const node = $("upload-status");
    node.className = `upload-status${kind === "error" ? " upload-error" : " upload-success"}`;
    node.textContent = message;
  }

  async function uploadMedia(file) {
    if (!file || !state.page || state.pendingUpload) return;
    state.uploadedMediaAsset = null;
    if (!file.type.startsWith("image/")) { showUploadStatus("Choose an image file.", "error"); return; }
    const fingerprint = [file.name, file.size, file.lastModified, file.type].join(":");
    if (state.uploadFingerprint !== fingerprint) {
      state.uploadFingerprint = fingerprint;
      state.uploadOperationId = newOperationId();
    }
    state.pendingUpload = true;
    updateActionAvailability();
    showUploadStatus("Uploading and validating image...", "success");
    const section = state.sections.find((item) => item.id === state.selectedSectionId);
    const moduleId = section?.kind === "gallery" ? "gallery" : section?.kind === "branches" ? "branches" : "profile";
    const revisions = expectedRevisions();
    let uploadFailure = null;
    try {
      const query = new URLSearchParams({ businessId: state.businessId, moduleId });
      const result = await api(`/owner/pages/${encodeURIComponent(state.pageId)}/media?${query}`, {
        method: "POST",
        headers: {
          "Content-Type": file.type,
          "Idempotency-Key": state.uploadOperationId,
          "x-owner-expected-draft-revision": String(revisions.draft),
          "x-owner-expected-page-revision": String(revisions.page),
          "x-owner-expected-grant-revision": String(revisions.grant),
          "x-owner-expected-assignment-revision": String(revisions.assignment),
        },
        body: file,
      });
      const asset = result.mediaAsset;
      if (!asset?.id) throw new Error("The upload service returned no media asset.");
      state.uploadedMediaAsset = { ...asset, moduleId, sectionId: section.id };
      state.uploadOperationId = "";
      state.uploadFingerprint = "";
    } catch (error) {
      uploadFailure = error;
    } finally {
      state.pendingUpload = false;
      updateActionAvailability();
      renderSelectedSection();
      if (uploadFailure) displayError(uploadFailure, "upload");
      else if (state.uploadedMediaAsset) showUploadStatus(`Image validated (${formatBytes(state.uploadedMediaAsset.sizeBytes)}). Choose where to use it.`, "success");
    }
  }

  function formatBytes(bytes) {
    const value = Number(bytes);
    if (!Number.isFinite(value) || value < 0) return "size verified";
    return value < 1024 * 1024 ? `${Math.ceil(value / 1024)} KB` : `${(value / (1024 * 1024)).toFixed(1)} MB`;
  }

  async function loadStaff() {
    const business = encodeURIComponent(state.businessId);
    const [staffPayload, invitationPayload] = await Promise.all([
      api(`/owner/staff?businessId=${business}`),
      api(`/owner/invitations?businessId=${business}`),
    ]);
    const grantRevision = staffPayload.grantRevision ?? staffPayload.revisions?.grant ?? state.page.revisions.grant ?? 0;
    state.staffGrantRevision = Number(grantRevision);
    state.staffReady = true;
    state.staff = [
      ...(Array.isArray(staffPayload.staff) ? staffPayload.staff : []),
      ...(Array.isArray(invitationPayload.invitations) ? invitationPayload.invitations.filter((invitation) => !invitation.redeemed).map((invitation) => ({ ...invitation, invitationId: invitation.invitationId || invitation.id, pending: true })) : []),
    ];
    renderCapabilityChecklist();
    renderGrantPages();
    renderStaffList();
    updateStaffActions();
  }

  function updateStaffActions() {
    const editing = Boolean($("invite-form").dataset.editMembership);
    $("invite-form").querySelector('[type="submit"]').disabled = !state.staffReady;
    $("invite-email").disabled = !state.staffReady || editing;
    $("grant-pages").querySelectorAll("input").forEach((input) => { input.disabled = !state.staffReady || (editing && input.value !== state.pageId); });
    $("capability-checklist").querySelectorAll("input").forEach((input) => { input.disabled = !state.staffReady; });
  }

  function renderCapabilityChecklist() {
    const root = $("capability-checklist");
    root.replaceChildren();
    const ownerCaps = new Set(state.page.capabilities || []);
    capabilityGroups.forEach((group) => {
      const available = group.items.filter(([capability]) => ownerCaps.has(capability));
      if (!available.length) return;
      const fieldset = document.createElement("fieldset");
      fieldset.className = "capability-group";
      const legend = document.createElement("legend");
      legend.textContent = group.label;
      const groupToggle = document.createElement("label");
      groupToggle.className = "check-row check-group-toggle";
      const all = document.createElement("input");
      all.type = "checkbox";
      all.checked = available.every(([capability]) => state.grants.has(capability));
      all.setAttribute("aria-label", `Select all ${group.label} permissions`);
      all.addEventListener("change", () => available.forEach(([capability]) => { if (all.checked) state.grants.add(capability); else state.grants.delete(capability); root.querySelectorAll(`[data-capability="${CSS.escape(capability)}"]`).forEach((input) => { input.checked = all.checked; }); }));
      groupToggle.append(all, document.createTextNode(`All ${group.label.toLowerCase()}`));
      fieldset.append(legend, groupToggle);
      available.forEach(([capability, label]) => {
        const row = document.createElement("label");
        row.className = "check-row";
        const input = document.createElement("input");
        input.type = "checkbox";
        input.dataset.capability = capability;
        input.checked = state.grants.has(capability);
        input.addEventListener("change", () => input.checked ? state.grants.add(capability) : state.grants.delete(capability));
        row.append(input, document.createTextNode(label));
        fieldset.append(row);
      });
      root.append(fieldset);
    });
  }

  function renderGrantPages(selected = []) {
    const root = $("grant-pages");
    root.replaceChildren();
    const pages = state.pages.filter((page) => page.businessId === state.businessId);
    const selectedSet = new Set(selected);
    pages.forEach((page) => {
      const row = document.createElement("label");
      row.className = "check-row";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.value = page.pageId;
      input.checked = selectedSet.size ? selectedSet.has(page.pageId) : page.pageId === state.pageId;
      input.disabled = Boolean($("invite-form").dataset.editMembership) && page.pageId !== state.pageId;
      input.addEventListener("change", () => input.checked ? state.selectedStaffPages.add(page.pageId) : state.selectedStaffPages.delete(page.pageId));
      if (input.checked) state.selectedStaffPages.add(page.pageId);
      row.append(input, document.createTextNode(page.pageName || (page.pageType === "branch" ? `${page.name} - Branch` : "Main page")));
      root.append(row);
    });
  }

  function renderStaffList() {
    const root = $("staff-list");
    root.replaceChildren();
    if (!state.staff.length) {
      const empty = document.createElement("li");
      empty.className = "staff-empty";
      empty.textContent = "No staff members yet.";
      root.append(empty);
      return;
    }
    state.staff.forEach((member) => {
      const row = document.createElement("li");
      row.className = "staff-row";
      const name = document.createElement("div");
      const email = document.createElement("strong");
      email.textContent = member.email || "Staff member";
      const detail = document.createElement("span");
      detail.textContent = member.pending ? "Invitation pending" : member.active === false ? "Access revoked" : `${member.grants?.length || 0} permissions - ${new Set((member.grants || []).map((grant) => grant.pageId)).size} pages`;
      name.append(email, detail);
      const controls = document.createElement("div");
      controls.className = "staff-actions";
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "button button-light button-small";
      edit.textContent = "Edit access";
      edit.hidden = member.pending === true;
      edit.disabled = member.active === false;
      edit.addEventListener("click", () => editStaff(member));
      controls.append(edit);
      if (member.invitationId) {
        if (member.pending && (!member.expiresAt || new Date(member.expiresAt).getTime() > Date.now())) {
          const resend = document.createElement("button");
          resend.type = "button";
          resend.className = "button button-light button-small";
          resend.textContent = "Resend invitation";
          resend.addEventListener("click", () => resendStaffInvitation(member));
          controls.append(resend);
        }
        const revoke = document.createElement("button");
        revoke.type = "button";
        revoke.className = "button button-danger button-small";
        revoke.textContent = "Revoke invite";
        revoke.disabled = member.active === false;
        revoke.addEventListener("click", () => revokeStaff(member));
        controls.append(revoke);
      } else if (!member.pending && member.active !== false) {
        const revoke = document.createElement("button");
        revoke.type = "button";
        revoke.className = "button button-danger button-small";
        revoke.textContent = "Revoke access";
        revoke.addEventListener("click", () => revokeStaff(member));
        controls.append(revoke);
      }
      row.append(name, controls);
      root.append(row);
    });
  }

  async function inviteStaff(event) {
    event.preventDefault();
    clearFeedback("staff");
    const email = $("invite-email").value.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { showFeedback("Enter a valid email address.", "error", "staff"); $("invite-email").focus(); return; }
    const pageIds = [...state.selectedStaffPages];
    const capabilities = [...state.grants];
    if (!state.staffReady) { showFeedback("Loading current staff permissions. Try again in a moment.", "error", "staff"); return; }
    if (!pageIds.length || !capabilities.length) { showFeedback("Choose at least one page and one permission.", "error", "staff"); return; }
    try {
      await api("/owner/invitations", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": newOperationId() },
        body: JSON.stringify({ businessId: state.businessId, email, role: "staff", pageIds, capabilities, expectedGrantRevision: state.staffGrantRevision }),
      });
      showFeedback("Invitation sent.", "success", "staff");
      $("invite-form").reset();
      state.grants.clear();
      state.selectedStaffPages.clear();
      await loadStaff();
    } catch (error) {
      displayError(error, "invite");
      if (error.code === "delivery_unavailable") await loadStaff();
    }
  }

  async function resendStaffInvitation(member) {
    clearFeedback("staff");
    try {
      await api(`/owner/invitations/${encodeURIComponent(member.invitationId)}/resend`, {
        method: "POST",
        headers: {
          "Idempotency-Key": newOperationId(),
          "x-owner-expected-grant-revision": String(state.staffGrantRevision),
        },
      });
      showFeedback("Invitation sent.", "success", "staff");
      await loadStaff();
    } catch (error) {
      displayError(error, "invite");
      if (error.code === "delivery_unavailable") await loadStaff();
    }
  }

  function editStaff(member) {
    const pageGrants = (member.grants || []).filter((grant) => grant.pageId === state.pageId).map((grant) => grant.capability);
    state.grants = new Set(pageGrants.length ? pageGrants : member.capabilities || []);
    state.selectedStaffPages = new Set([state.pageId]);
    renderCapabilityChecklist();
    renderGrantPages([state.pageId]);
    $("invite-email").value = member.email || "";
    $("invite-email").readOnly = true;
    const formButton = $("invite-form").querySelector('[type="submit"]');
    formButton.textContent = "Save permissions";
    $("invite-form").dataset.editMembership = member.membershipId || member.id;
    updateStaffActions();
    $("invite-form").scrollIntoView({ behavior: "smooth", block: "center" });
  }

  async function saveStaffEdit(event) {
    event.preventDefault();
    const membershipId = $("invite-form").dataset.editMembership;
    if (!membershipId) return inviteStaff(event);
    const member = state.staff.find((item) => (item.membershipId || item.id) === membershipId);
    if (!member) return;
    if (!state.staffReady) { showFeedback("Loading current staff permissions. Try again in a moment.", "error", "staff"); return; }
    try {
      await api(`/owner/staff/${encodeURIComponent(membershipId)}/grants`, {
        method: "PATCH", headers: { "Content-Type": "application/json", "Idempotency-Key": newOperationId() },
        body: JSON.stringify({ businessId: state.businessId, pageId: state.pageId, expectedGrantRevision: state.staffGrantRevision, capabilities: [...state.grants] }),
      });
      showFeedback("Staff permissions updated.", "success", "staff");
      resetInviteForm();
      await loadStaff();
    } catch (error) { displayError(error, "staff"); }
  }

  function resetInviteForm() {
    $("invite-form").reset();
    delete $("invite-form").dataset.editMembership;
    $("invite-email").readOnly = false;
    $("invite-form").querySelector('[type="submit"]').textContent = "Invite staff";
    state.grants.clear();
    state.selectedStaffPages.clear();
    renderCapabilityChecklist();
    renderGrantPages();
    updateStaffActions();
  }

  async function revokeStaff(member) {
    const invitationId = member.invitationId;
    const membershipId = member.membershipId;
    if (!window.confirm(`Revoke access for ${member.email || "this staff member"}?`)) return;
    try {
      if (invitationId) {
        await api(`/owner/invitations/${encodeURIComponent(invitationId)}`, { method: "DELETE", headers: { "Idempotency-Key": newOperationId() } });
        showFeedback("Pending invitation revoked.", "success", "staff");
      } else {
        const response = await api(`/owner/businesses/${encodeURIComponent(state.businessId)}/memberships/${encodeURIComponent(membershipId)}`, {
          method: "DELETE",
          headers: { "Idempotency-Key": newOperationId(), "x-owner-expected-grant-revision": String(state.staffGrantRevision) },
        });
        state.staffGrantRevision = Number(response.grantRevision || state.staffGrantRevision);
        showFeedback("Staff access revoked.", "success", "staff");
      }
      await loadStaff();
    } catch (error) { displayError(error, "staff"); }
  }

  function askBeforeNavigation(next) {
    if (!state.dirty && !state.scheduleDirty && !state.catalogController?.dirty) return next();
    state.pendingNavigate = next;
    state.leaveFocusTarget = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    $("leave-dialog").showModal();
    $("stay-button").focus();
  }

  function closeLeaveDialog() {
    const dialog = $("leave-dialog");
    if (dialog.open) dialog.close();
  }

  elements.business.addEventListener("change", () => {
    const nextBusinessId = elements.business.value;
    renderBusinesses();
    askBeforeNavigation(async () => {
    state.businessId = nextBusinessId;
    const page = state.pages.find((entry) => entry.businessId === state.businessId);
    state.pageId = page?.pageId || "";
    renderPageOptions();
    if (state.pageId) await loadPage(state.pageId);
    });
  });
  elements.page.addEventListener("change", () => {
    const nextPageId = elements.page.value;
    renderPageOptions();
    askBeforeNavigation(() => loadPage(nextPageId));
  });
  $("save-button").addEventListener("click", saveDraft);
  $("publish-button").addEventListener("click", saveAndPublish);
  $("profile-view-button").addEventListener("click", () => setEditorView("profile"));
  $("catalog-view-button").addEventListener("click", () => {
    askBeforeNavigation(async () => {
      setEditorView("catalog");
      await state.catalogController?.load();
    });
  });
  $("schedule-view-button").addEventListener("click", () => {
    askBeforeNavigation(async () => {
      setEditorView("schedule");
      await loadSchedules();
    });
  });
  $("schedule-reload").addEventListener("click", () => askBeforeNavigation(loadSchedules));
  $("schedule-type").addEventListener("change", () => {
    if (state.scheduleDirty && !window.confirm("Discard the unsaved schedule fields and switch types?")) {
      $("schedule-type").value = state.scheduleFormType;
      return;
    }
    state.editingScheduleId = "";
    state.editingSchedule = null;
    setScheduleDirty(false);
    $("schedule-save").textContent = "Save schedule draft";
    clearScheduleFeedback();
    renderScheduleForm();
  });
  $("schedule-form").addEventListener("input", (event) => {
    setScheduleDirty(true);
    $("schedule-validation").hidden = true;
    $("schedule-error").hidden = true;
    if (event.target.name === "startsLocal") refreshScheduleOffset("startsOffsetMinutes", "startsLocal");
    if (event.target.name === "endsLocal") refreshScheduleOffset("endsOffsetMinutes", "endsLocal");
  });
  $("schedule-form").addEventListener("change", () => {
    setScheduleDirty(true);
    $("schedule-validation").hidden = true;
    $("schedule-error").hidden = true;
  });
  $("schedule-form").addEventListener("submit", submitScheduleDraft);
  $("preview-button").addEventListener("click", loadPreview);
  $("close-preview").addEventListener("click", () => $("preview-dialog").close());
  $("preview-dialog").addEventListener("close", releasePreviewObjectUrls);
  $("retry-load").addEventListener("click", () => askBeforeNavigation(loadPages));
  $("blocked-retry").addEventListener("click", loadPages);
  $("redeem-invitation-code").addEventListener("input", () => { redemptionKey = ""; });
  $("redeem-invitation-form").addEventListener("submit", acceptInvitation);
  $("brand-image").addEventListener("error", () => {
    $("brand-image").hidden = true;
    const fallback = $("brand-image").nextElementSibling;
    if (fallback) fallback.hidden = false;
  }, { once: true });
  $("media-input").addEventListener("change", (event) => uploadMedia(event.target.files?.[0]));
  $("staff-toggle").addEventListener("click", () => {
    const content = $("staff-content");
    const opening = content.hidden;
    content.hidden = !opening;
    $("staff-toggle").setAttribute("aria-expanded", String(opening));
    $("staff-toggle").textContent = opening ? "Hide staff" : "Manage staff";
  });
  $("invite-form").addEventListener("submit", (event) => $("invite-form").dataset.editMembership ? saveStaffEdit(event) : inviteStaff(event));
  $("leave-dialog").addEventListener("cancel", () => { state.pendingNavigate = null; });
  $("leave-dialog").addEventListener("close", () => {
    if (state.leaveFocusTarget?.isConnected) state.leaveFocusTarget.focus();
    state.leaveFocusTarget = null;
  });
  $("stay-button").addEventListener("click", () => { closeLeaveDialog(); state.pendingNavigate = null; });
  $("discard-button").addEventListener("click", async () => {
    closeLeaveDialog();
    setDirty(false);
    setScheduleDirty(false);
    const next = state.pendingNavigate;
    state.pendingNavigate = null;
    if (next) await next();
  });
  window.addEventListener("beforeunload", (event) => {
    cancelPublish();
    if (state.dirty || state.scheduleDirty) { event.preventDefault(); event.returnValue = ""; }
  });
  loadPages();
})();
