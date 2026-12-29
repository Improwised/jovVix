import { computed, onMounted, onServerPrefetch, ref } from "vue";
import { setUserDataStore } from "@/composables/auth";
import { forgetConsentAccepted } from "@/composables/consent";
import { useUsersStore } from "~~/store/users";
import { refreshEmailVerified } from "@/composables/email_verification";

/* What the letter wall says when a form comes back refused. */
export const REFUSED = {
  say: "refused",
  rows: [
    { text: "Try", fill: "coral" },
    { text: "again", fill: "coral" },
  ],
};

/* Kratos sends a refused form back to its page with the id of the flow. The server asks what was
   wrong before it draws the page, so the page arrives saying it. When it cannot find out (the
   cookie is not sent to this server, or Kratos is slow), the page finds out in the browser, as it
   always did, and calls `looked`. Until then `known` is false and the wall stays blank. */
export const useFlowVerdict = (kind, apply) => {
  const flow = useRoute().query.flow;
  const verdict = useState(`verdict-${kind}-${flow || "new"}`, () =>
    flow ? null : { errors: [] }
  );
  if (import.meta.server && flow) {
    const { kratosUrl } = useRuntimeConfig().public;
    const headers = useRequestHeaders(["cookie"]);
    onServerPrefetch(async () => {
      try {
        const data = await $fetch(`${kratosUrl}/self-service/${kind}/flows`, {
          headers: { ...headers, Accept: "application/json" },
          query: { id: flow },
          timeout: 1500,
          retry: 0,
        });
        verdict.value = {
          errors: [
            ...(data?.ui?.messages || []),
            ...(data?.ui?.nodes || []).flatMap((node) => node.messages || []),
          ]
            .filter((message) => message.type === "error")
            .map((message) => message.id),
        };
        apply(verdict.value.errors);
      } catch {
        verdict.value = null;
      }
    });
  } else if (verdict.value) apply(verdict.value.errors);
  const seen = ref(false);
  return {
    known: computed(() => seen.value || !!verdict.value),
    looked: () => (seen.value = true),
  };
};

/* What it says when the person is in. */
export const WELCOMED = {
  say: "in",
  rows: [
    { text: "You\u2019re", fill: "" },
    { text: "in", fill: "white" },
  ],
};

/* Sends a Kratos form as it stands, but without leaving the page: the wall, the card and what was
   typed stay where they are. Gives back Kratos's answer: { ok, data }. */
export const sendForm = async (form, action) => {
  const response = await fetch(action, {
    method: "POST",
    credentials: "include",
    headers: { Accept: "application/json" },
    body: new URLSearchParams(new FormData(form)),
  });
  const data = await response.json().catch(() => null);
  /* Kratos wants another page first (a second factor, for example) */
  if (data?.redirect_browser_to && !response.ok) {
    window.location.href = data.redirect_browser_to;
    return { ok: false, leaving: true, data };
  }
  /* somebody signed in here in another tab meanwhile: that is in as well */
  const already = data?.error?.id === "session_already_available";
  return { ok: response.ok || already, data };
};

/* The button of a form is awake once the page is. */
export const useAwake = () => {
  const awake = ref(false);
  onMounted(() => (awake.value = true));
  return awake;
};

/* A path of this app, never another site. */
const inside = (to) => (to?.startsWith("/") && !to.startsWith("//") ? to : "/");

/* Signed in without a page load: the same things a load would do, while the wall says so, and then
   the camera leaves for the next page. `created` is a new account, which the API has to meet first. */
export const goIn = async (to, { created = false, guest = "" } = {}) => {
  const { apiUrl } = useRuntimeConfig().public;
  const nuxtApp = useNuxtApp();
  forgetConsentAccepted();
  /* the next page is fetched while the wall is being read, so the camera leaves without a hitch */
  nuxtApp
    .runWithContext(() => preloadRouteComponents(inside(to)))
    .catch(() => {});
  const read = matchMedia("(prefers-reduced-motion: reduce)").matches
    ? 350
    : 1450;
  await Promise.all([
    (async () => {
      if (created)
        await fetch(`${apiUrl}/kratos/auth`, {
          credentials: "include",
          redirect: "manual",
        }).catch((error) => console.log(error.message));
      await nuxtApp.runWithContext(setUserDataStore);
      nuxtApp.runWithContext(refreshEmailVerified);
    })(),
    new Promise((resolve) => setTimeout(resolve, read)),
  ]);
  /* a verified email does not mean that this browser is signed in */
  if (guest && !useUsersStore(nuxtApp.$pinia).getUserData()) to = guest;
  return nuxtApp.runWithContext(() => navigateTo(inside(to)));
};
