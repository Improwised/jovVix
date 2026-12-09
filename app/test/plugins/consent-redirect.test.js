import { describe, expect, it, vi } from "vitest";
import {
  createConsentRefusedHandler,
  handlesConsentItself,
  wrapFetchForConsent,
} from "~/plugins/consent-redirect.client.js";
import { isConsentAccepted, markConsentAccepted } from "~/composables/consent";

// Every API call goes through window.fetch ($fetch, useFetch and plain fetch).
// The wrapper sends the user to agree on a 403 consent_required from our API,
// and leaves every other answer and other hosts alone. Pages that ask for
// consent themselves are not redirected.

const API = "http://api.test/api/v1";

const jsonResponse = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const setup = (makeResponse) => {
  const redirect = vi.fn();
  const fetch = wrapFetchForConsent(
    vi.fn(async () => makeResponse()),
    API,
    redirect
  );
  return { fetch, redirect };
};

describe("consent redirect fetch wrapper", () => {
  it("redirects on 403 consent_required and still returns a readable response", async () => {
    const { fetch, redirect } = setup(() =>
      jsonResponse(403, { message: "consent_required" })
    );
    const response = await fetch(`${API}/quiz/answer`, { method: "POST" });
    expect(redirect).toHaveBeenCalledOnce();
    expect((await response.json()).message).toBe("consent_required");
  });

  it("works for a Request object too", async () => {
    const { fetch, redirect } = setup(() =>
      jsonResponse(403, { message: "consent_required" })
    );
    await fetch(new Request(`${API}/admin/reports/list`));
    expect(redirect).toHaveBeenCalledOnce();
  });

  it.each([
    ["another 403", () => jsonResponse(403, { message: "forbidden" })],
    [
      "a 400 consent_required (guest create)",
      () => jsonResponse(400, { message: "consent_required" }),
    ],
    ["a 200", () => jsonResponse(200, { data: [] })],
    ["a 403 that is not JSON", () => new Response("no", { status: 403 })],
  ])("does nothing for %s", async (_label, make) => {
    const { fetch, redirect } = setup(make);
    await fetch(`${API}/quizzes`);
    expect(redirect).not.toHaveBeenCalled();
  });

  it("ignores other hosts such as Kratos", async () => {
    const { fetch, redirect } = setup(() =>
      jsonResponse(403, { message: "consent_required" })
    );
    await fetch("http://kratos.test/self-service/logout/browser");
    expect(redirect).not.toHaveBeenCalled();
  });

  it.each([
    "/",
    "/quizzes",
    "/join",
    "/consent",
    "/admin/arrange/new",
    "/account/login",
  ])("lets %s handle consent itself", (path) => {
    expect(handlesConsentItself(path)).toBe(true);
  });

  it.each([
    "/admin",
    "/admin/reports/abc",
    "/join/play/123456",
    "/admin/arrange/s1",
  ])("redirects from %s", (path) => {
    expect(handlesConsentItself(path)).toBe(false);
  });
});

// What happens after a consent_required answer.
describe("consent refused handler", () => {
  const whoReply = (role) => async () => jsonResponse(200, { data: { role } });

  const setupHandler = ({ path = "/admin", who = whoReply("admin-user") }) => {
    const redirect = vi.fn();
    const originalFetch = vi.fn(who);
    const onRefused = createConsentRefusedHandler({
      originalFetch,
      apiUrl: API,
      currentPath: () => path,
      redirect,
    });
    return { onRefused, redirect, originalFetch };
  };

  it("forgets the accepted flag even on a page that handles consent itself", () => {
    markConsentAccepted();
    const { onRefused, redirect, originalFetch } = setupHandler({ path: "/" });
    onRefused();
    expect(isConsentAccepted()).toBe(false);
    expect(redirect).not.toHaveBeenCalled();
    expect(originalFetch).not.toHaveBeenCalled();
  });

  it("asks /user/who and sends a registered user to the consent page", async () => {
    const { onRefused, redirect, originalFetch } = setupHandler({
      who: whoReply("admin-user"),
    });
    await onRefused();
    expect(originalFetch).toHaveBeenCalledWith(`${API}/user/who`, {
      credentials: "include",
    });
    expect(redirect).toHaveBeenCalledWith(true);
  });

  it("sends a guest to the join page", async () => {
    const { onRefused, redirect } = setupHandler({
      who: whoReply("guest-user"),
    });
    await onRefused();
    expect(redirect).toHaveBeenCalledWith(false);
  });

  it("falls back to the saved user data when /user/who fails", async () => {
    const { onRefused, redirect } = setupHandler({
      who: async () => {
        throw new Error("network");
      },
    });
    await onRefused();
    expect(redirect).toHaveBeenCalledWith(undefined);
  });

  it("asks only once when several calls are refused together", async () => {
    const { onRefused, redirect, originalFetch } = setupHandler({});
    await Promise.all([onRefused(), onRefused(), onRefused()]);
    expect(originalFetch).toHaveBeenCalledOnce();
    expect(redirect).toHaveBeenCalledOnce();
  });
});
