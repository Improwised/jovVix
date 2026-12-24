// Keep a pending browser request alive across client-side navigation.
let pendingLocation;
let pendingCode;
let locationGranted = false;

// One decimal (about 11 km) keeps the approximate city without the exact location.
const roundCoordinate = (value) => Math.round(value * 10) / 10;

function detectLocation() {
  return new Promise((resolve) => {
    if (!globalThis.navigator?.geolocation) return resolve(null);
    try {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          try {
            const location = {
              latitude: roundCoordinate(position.coords.latitude),
              longitude: roundCoordinate(position.coords.longitude),
              detected_at: new Date(position.timestamp).toISOString(),
            };
            locationGranted = true;
            resolve(location);
          } catch {
            resolve(null);
          }
        },
        () => resolve(null),
        { enableHighAccuracy: false, timeout: 10000, maximumAge: 0 }
      );
    } catch {
      resolve(null);
    }
  }).catch(() => null);
}

// Solo games start on their own, so leave time to read the notice when a pop-up will follow.
export async function waitForLocationNotice() {
  try {
    const permission = await navigator.permissions?.query({
      name: "geolocation",
    });
    if (["granted", "denied"].includes(permission?.state)) return;
  } catch {
    // The state is unknown, so assume the pop-up will appear.
  }
  await new Promise((resolve) => setTimeout(resolve, 2500));
}

export function requestQuizLocation(code) {
  pendingCode = code;
  pendingLocation = detectLocation();
}

export async function saveQuizLocation(
  code,
  participantId,
  apiUrl,
  fetcher = $fetch
) {
  try {
    let location;
    if (pendingLocation && pendingCode === code) {
      const request = pendingLocation;
      pendingLocation = undefined;
      pendingCode = undefined;
      location = await request;
    } else {
      // Later rounds can take a fresh reading without presenting another prompt.
      if (navigator.permissions?.query) {
        const permission = await navigator.permissions?.query({
          name: "geolocation",
        });
        if (permission?.state !== "granted") return;
      } else if (!locationGranted) {
        return;
      }
      location = await detectLocation();
    }
    if (!location) return;
    await fetcher(
      `${apiUrl}/user_played_quizes/${encodeURIComponent(participantId)}/location`,
      {
        method: "POST",
        credentials: "include",
        body: location,
      }
    );
  } catch {
    // Location is optional and must never interfere with the quiz.
  }
}
