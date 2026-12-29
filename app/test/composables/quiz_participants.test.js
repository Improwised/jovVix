import { mockNuxtImport } from "@nuxt/test-utils/runtime";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import UserOperation from "~/composables/user_operation";

mockNuxtImport("setSocketObject", () => vi.fn());

class FakeSocket {
  static OPEN = 1;
  static CLOSED = 3;
  readyState = 1;
  close() {
    this.readyState = 3;
  }
  send() {}
}

// The envelope the API writes on the player socket.
const frame = (event, component, data) => ({
  data: JSON.stringify({
    status: "success",
    data: { event, data: { component, action: "test", data } },
  }),
});

describe("lobby participants on the player socket", () => {
  let handler;
  let received;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal("WebSocket", FakeSocket);
    received = vi.fn();
    handler = new UserOperation(
      "123456",
      "player",
      received,
      vi.fn(),
      vi.fn(),
      vi.fn(),
      vi.fn()
    );
  });
  afterEach(() => {
    handler?.dispose();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("hands the roster to the page", () => {
    const roster = {
      count: 2,
      players: [{ name: "Asha", me: true }, { name: "Bala" }],
    };
    handler.onMessage(frame("participants", "Waiting", roster));
    expect(received).toHaveBeenCalledTimes(1);
    expect(received.mock.calls[0][0]).toMatchObject({
      event: "participants",
      component: "Waiting",
      data: roster,
    });
  });

  it("does not disturb a question in progress", () => {
    handler.onMessage(frame("send_question", "Question", { id: "q1" }));
    expect(handler.currentComponent).toBe("Question");
    expect(handler.getAnswerResponseTime()).toBeTypeOf("number");

    handler.onMessage(frame("participants", "Waiting", { count: 1 }));
    expect(handler.currentComponent).toBe("Question");
    expect(handler.currentEvent).toBe("send_question");
    expect(handler.getAnswerResponseTime()).toBeTypeOf("number");
  });

  it("counts the answer time from when the question opened, also after a reload", () => {
    // Opened 12 seconds ago by the server's clock; this device's clock is an hour off.
    const server = Date.now() + 3600000;
    handler.onMessage(
      frame("send_question", "Question", {
        id: "q1",
        start_time: new Date(server - 12000).toISOString(),
        server_time: new Date(server).toISOString(),
      })
    );
    expect(handler.getAnswerResponseTime()).toBe(12000);
    vi.advanceTimersByTime(3000);
    expect(handler.getAnswerResponseTime()).toBe(15000);
  });
});
