import { mockNuxtImport } from "@nuxt/test-utils/runtime";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import UserOperation from "~/composables/user_operation";
import AdminOperations from "~/composables/admin_operation";

mockNuxtImport("setSocketObject", () => vi.fn());

class FakeSocket {
  static OPEN = 1;
  static CLOSED = 3;
  static instances = [];
  readyState = 1;
  constructor() {
    FakeSocket.instances.push(this);
  }
  close() {
    this.readyState = 3;
  }
  send() {}
}

describe("quiz connection recovery", () => {
  let handler;
  beforeEach(() => {
    vi.useFakeTimers();
    FakeSocket.instances = [];
    vi.stubGlobal("WebSocket", FakeSocket);
  });
  afterEach(() => {
    handler?.dispose();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("uses one retry scheduler for a refused player connection and reconciles the room first", async () => {
    const recover = vi.fn().mockResolvedValue(false);
    handler = new UserOperation(
      "123456",
      "player",
      vi.fn(),
      vi.fn(),
      vi.fn(),
      vi.fn(),
      recover
    );
    handler.onClose();
    handler.onError(new Error("Connection refused"));
    expect(vi.getTimerCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(recover).toHaveBeenCalledTimes(1);
    expect(FakeSocket.instances).toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(["player", "host"])(
    "does not restart a disposed %s connection when room recovery finishes late",
    async (role) => {
      let resolve;
      const recover = vi.fn(
        () =>
          new Promise((done) => {
            resolve = done;
          })
      );
      if (role === "player") {
        handler = new UserOperation(
          "123456",
          "player",
          vi.fn(),
          vi.fn(),
          vi.fn(),
          vi.fn(),
          recover
        );
      } else {
        handler = new AdminOperations(
          "session",
          vi.fn(),
          vi.fn(),
          vi.fn(),
          recover
        );
        handler.connectAdmin();
      }
      handler.onClose();
      await vi.advanceTimersByTimeAsync(2000);
      expect(recover).toHaveBeenCalledTimes(1);
      handler.dispose();
      resolve(true);
      await Promise.resolve();
      await Promise.resolve();
      expect(FakeSocket.instances).toHaveLength(1);
      expect(vi.getTimerCount()).toBe(0);
    }
  );
  it.each(["player", "host"])(
    "keeps recovering a %s after a long interruption",
    async (role) => {
      const recover = vi.fn().mockRejectedValue(new Error("offline"));
      handler =
        role === "player"
          ? new UserOperation(
              "123456",
              "player",
              vi.fn(),
              vi.fn(),
              vi.fn(),
              vi.fn(),
              recover
            )
          : new AdminOperations("session", vi.fn(), vi.fn(), vi.fn(), recover);
      handler.onClose();
      await vi.advanceTimersByTimeAsync(120000);
      expect(recover.mock.calls.length).toBeGreaterThan(5);
      expect(vi.getTimerCount()).toBe(1);
      handler.dispose();
      expect(vi.getTimerCount()).toBe(0);
    }
  );

  describe("when a player's phone wakes or gets its network back", () => {
    const player = (recover) =>
      new UserOperation(
        "123456",
        "player",
        vi.fn(),
        vi.fn(),
        vi.fn(),
        vi.fn(),
        recover
      );
    const setVisibility = (state) =>
      Object.defineProperty(document, "visibilityState", {
        value: state,
        configurable: true,
      });
    // Close the socket and let the retries fail for a minute: the next one is up to 30 s away.
    const offlineForAMinute = async () => {
      const recover = vi.fn().mockRejectedValue(new Error("offline"));
      handler = player(recover);
      handler.onClose();
      await vi.advanceTimersByTimeAsync(60000);
      recover.mockClear();
      recover.mockResolvedValue(true);
      return recover;
    };
    afterEach(() => setVisibility("visible"));

    it.each([
      ["online", () => window.dispatchEvent(new Event("online"))],
      [
        "visibilitychange",
        () => document.dispatchEvent(new Event("visibilitychange")),
      ],
    ])("reconnects at once on %s", async (_, wake) => {
      const recover = await offlineForAMinute();
      setVisibility("visible");
      wake();
      await vi.advanceTimersByTimeAsync(0);
      expect(recover).toHaveBeenCalledTimes(1);
      expect(FakeSocket.instances).toHaveLength(2);
    });

    it("waits while the page is still hidden", async () => {
      const recover = await offlineForAMinute();
      setVisibility("hidden");
      document.dispatchEvent(new Event("visibilitychange"));
      await vi.advanceTimersByTimeAsync(0);
      expect(recover).not.toHaveBeenCalled();
      expect(FakeSocket.instances).toHaveLength(1);
    });

    it("retries 2 s later when the network is not back yet", async () => {
      const recover = await offlineForAMinute();
      recover.mockRejectedValueOnce(new Error("still offline"));
      window.dispatchEvent(new Event("online"));
      await vi.advanceTimersByTimeAsync(2000);
      expect(recover).toHaveBeenCalledTimes(2);
      expect(FakeSocket.instances).toHaveLength(2);
    });

    it("does nothing while connected", async () => {
      const recover = vi.fn().mockResolvedValue(true);
      handler = player(recover);
      window.dispatchEvent(new Event("online"));
      await vi.advanceTimersByTimeAsync(0);
      expect(recover).not.toHaveBeenCalled();
      expect(FakeSocket.instances).toHaveLength(1);
    });

    it("does nothing after the page is left", async () => {
      const recover = await offlineForAMinute();
      handler.dispose();
      window.dispatchEvent(new Event("online"));
      await vi.advanceTimersByTimeAsync(0);
      expect(recover).not.toHaveBeenCalled();
      expect(FakeSocket.instances).toHaveLength(1);
    });
  });

  it("tells the host's page that another tab has the quiz, and takes over when it closes", async () => {
    const page = vi.fn();
    const problem = vi.fn();
    const say = (body) =>
      handler.socket.onmessage({ data: JSON.stringify(body) });
    const refuse = () => {
      say({
        status: "fail",
        data: {
          event: "session_validation",
          data: { component: "Loading", data: "host_connected_elsewhere" },
        },
      });
      handler.socket.onclose({});
    };
    handler = new AdminOperations(
      "session",
      page,
      problem,
      vi.fn(),
      vi.fn().mockResolvedValue(true)
    );
    handler.connectAdmin();

    // The page this one replaces after a reload may still be letting go.
    refuse();
    expect(page).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(3000);
    expect(FakeSocket.instances).toHaveLength(2);
    refuse();
    expect(page).toHaveBeenCalledTimes(1);
    expect(page.mock.calls[0][0].data).toBe("host_connected_elsewhere");
    expect(problem).not.toHaveBeenCalled();

    handler.retryNow();
    expect(FakeSocket.instances).toHaveLength(3);
    say({
      status: "success",
      data: {
        event: "send_invitation_code",
        data: { component: "Waiting", data: { code: 123456 } },
      },
    });
    expect(page.mock.calls[1][0].component).toBe("Waiting");
    handler.socket.onclose({});
    expect(problem).toHaveBeenCalledTimes(1);
  });
});
