import { afterEach, describe, expect, it, vi } from "vitest";
import {
  requestQuizLocation,
  saveQuizLocation,
} from "../../composables/quizLocation";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("quiz location", () => {
  it("saves a detected location after the participant joins", async () => {
    const fetch = vi.fn().mockResolvedValue({});
    let success;
    vi.stubGlobal("$fetch", fetch);
    vi.stubGlobal("navigator", {
      geolocation: {
        getCurrentPosition: vi.fn((callback) => {
          success = callback;
        }),
      },
    });
    requestQuizLocation("123456");
    const saved = saveQuizLocation("123456", "participant", "/api", fetch);
    expect(fetch).not.toHaveBeenCalled();
    success({
      coords: { latitude: 22.3, longitude: 70.8, accuracy: 15 },
      timestamp: Date.parse("2026-12-15T00:00:00Z"),
    });
    await saved;
    expect(fetch).toHaveBeenCalledWith(
      "/api/user_played_quizes/participant/location",
      expect.objectContaining({
        body: {
          latitude: 22.3,
          longitude: 70.8,
          detected_at: "2026-12-15T00:00:00.000Z",
        },
      })
    );
  });

  it("does not save when permission is denied or geolocation is unavailable", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("$fetch", fetch);
    vi.stubGlobal("navigator", {
      geolocation: { getCurrentPosition: (_success, failure) => failure() },
    });
    requestQuizLocation("123456");
    await saveQuizLocation("123456", "participant", "/api", fetch);
    vi.stubGlobal("navigator", {});
    requestQuizLocation("123456");
    await saveQuizLocation("123456", "participant", "/api", fetch);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("takes a fresh reading for a later round when permission is already granted", async () => {
    const fetch = vi.fn().mockRejectedValue(new Error("offline"));
    vi.stubGlobal("$fetch", fetch);
    vi.stubGlobal("navigator", {
      permissions: { query: vi.fn().mockResolvedValue({ state: "granted" }) },
      geolocation: {
        getCurrentPosition: (success) =>
          success({
            coords: { latitude: 23, longitude: 72, accuracy: 10 },
            timestamp: Date.now(),
          }),
      },
    });
    await expect(
      saveQuizLocation("123456", "next", "/api", fetch)
    ).resolves.toBeUndefined();
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining("/next/location"),
      expect.objectContaining({
        body: expect.objectContaining({ latitude: 23 }),
      })
    );
  });

  it("does not request another location after permission is revoked", async () => {
    const fetch = vi.fn();
    const getCurrentPosition = vi.fn();
    vi.stubGlobal("navigator", {
      permissions: { query: vi.fn().mockResolvedValue({ state: "denied" }) },
      geolocation: { getCurrentPosition },
    });
    await saveQuizLocation("123456", "next", "/api", fetch);
    expect(getCurrentPosition).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
});
