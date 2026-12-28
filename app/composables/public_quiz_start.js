import { usePush } from "notivue";
import { ref } from "vue";
import { useListUserstore } from "~~/store/userlist";
import { useSessionStore } from "~~/store/session";
import { useUsersStore } from "~~/store/users";
import {
  handleConsentRequired,
  isConsentRequired,
} from "@/composables/apiError";

/* Starts a public quiz, hosted live or solo. Same flow as the quiz library
   (components/landing/PublicQuizSection.vue): logged-in visitors host immediately; guests
   go to the host lobby with the sentinel session id "new", which collects a name first. */
export const usePublicQuizStart = () => {
  const toast = usePush();
  const router = useRouter();
  const { apiUrl } = useRuntimeConfig().public;
  const listUserStore = useListUserstore();
  const sessionStore = useSessionStore();
  const usersStore = useUsersStore();
  const startingQuizId = ref("");

  const startQuiz = async (quiz, solo = false) => {
    if (startingQuizId.value) return;
    const quizId = quiz.id;
    startingQuizId.value = quizId;
    if (quiz.title) sessionStore.setActiveQuizTitle(quiz.title);
    const mode = solo ? "&mode=solo" : "";
    try {
      let isLoggedIn = false;
      try {
        const who = await $fetch(`${apiUrl}/user/who`, {
          method: "GET",
          credentials: "include",
        });
        if (who?.data) {
          usersStore.setUserData({
            role: who.data.role,
            avatar: who.data.avatar,
            firstname: who.data.firstname,
            username: who.data.username,
            email: who.data.email,
            canCreatePublicQuiz: !!who.data.can_create_public_quiz,
          });
          isLoggedIn = who.data.role && who.data.role !== "guest-user";
        }
      } catch {
        // Not authenticated; treat as guest and let the host page collect a name.
      }

      if (!isLoggedIn) {
        await router.push(
          `/admin/arrange/new?public=1&quiz_id=${encodeURIComponent(quizId)}${mode}`
        );
        return;
      }

      const response = await $fetch(
        `${apiUrl}/quizzes/${quizId}/public_session${solo ? "?mode=solo" : ""}`,
        {
          method: "POST",
          credentials: "include",
          headers: { Accept: "application/json" },
        }
      );

      const sessionId = response?.data;
      if (!sessionId) {
        toast.error("Error while starting quiz.");
        return;
      }

      listUserStore.removeAllUsers();
      setSocketObject(null);
      sessionStore.setSession(sessionId);
      // `public=1` preserves the public-session flow for a guest host.
      await router.push(`/admin/arrange/${sessionId}?public=1${mode}`);
    } catch (error) {
      // A signed-in user who has not agreed to the current policy version
      // (consent flow on) goes to the consent page, then back here.
      if (isConsentRequired(error)) {
        handleConsentRequired(true);
        return;
      }
      toast.error(
        error?.data?.message || error?.message || "Error while starting quiz."
      );
    } finally {
      startingQuizId.value = "";
    }
  };

  return { startingQuizId, startQuiz };
};
