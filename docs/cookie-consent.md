# Cookie Pop-up Guide

jovVix includes an optional cookie pop-up for consent rules such as India's Digital Personal Data Protection (DPDP) Act. When it is on, optional browser storage and Google Analytics stay off until the visitor chooses, and the server keeps a record of each choice. The pop-up is **off by default**. While it is off, jovVix behaves exactly as it did before and never loads Google Analytics.

> This feature is a consent mechanism, not legal advice. You write and host your own Privacy Policy, and the pop-up links to it.

## What It Does

When `COOKIE_FLOW=enable`:

| Where              | What the visitor sees                                                                                                     |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| First visit        | A pop-up with **Accept all**, **Reject all** and **Customize**. The three buttons are the same size.                      |
| Customize          | Three categories: **Necessary** (always on), **Preferences** and **Analytics**. Analytics only shows when a GA ID is set. |
| Footer and profile | A **Cookie settings** link that reopens the panel, so the choice can be changed at any time.                              |

The categories control the following:

- **Necessary:** sign-in, session and quiz data. Always on.
- **Preferences:** the music and AI settings saved in the browser (`music-store`, `ai-settings-store`). They are saved only if Preferences is allowed. A setting changed before the visitor chooses (for example turning music off) is kept in the open page only, and saved as soon as they allow Preferences. When the pop-up is turned on, these settings, already saved in each visitor's browser, are removed from the browser until the visitor chooses. A copy is kept in the open page only: if the visitor allows Preferences on that same visit, the settings are saved again. If they leave without choosing, the settings go back to their defaults. **Reject all**, or turning Preferences off later, deletes them again.
- **Analytics:** Google Analytics. It is added to the page only when `COOKIE_GA_ID` is set **and** the visitor says yes. If the visitor turns it off later, the script is removed and the `_ga*` cookies are deleted.

The API sets two cookies, both kept for 12 months:

- `jovvix_consent`: the choice (version and categories). The page reads it to decide what may load.
- `jovvix_consent_id`: a random ID for the browser. It is **HttpOnly**, so the page can neither read nor change it. Linking choices to an account uses only this ID, so nobody can claim another browser's choices.

The browser never stores the choice in localStorage or sessionStorage.

## What Is Stored

Each real change adds one row to the `cookie_consents` table. Rows are never changed, except that `user_id` is filled in when the visitor signs in.

| Column           | Meaning                                                                                                                                                                                             |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `anon_id`        | A random ID for the browser, from the HttpOnly `jovvix_consent_id` cookie.                                                                                                                          |
| `user_id`        | Empty until we know who the visitor is. A guest gets it at once, when the API creates the guest. A registered user gets it right after sign-in (if that fails, it is tried again on the next page). |
| `categories`     | The full choice, for example `{"functional": true, "analytics": false}`.                                                                                                                            |
| `policy_version` | The value of `COOKIE_POLICY_VERSION` when the choice was made.                                                                                                                                      |
| `action`         | `given`, or `withdrawn` when nothing optional is allowed (such as Reject all) or a category is turned off.                                                                                          |
| `created_at`     | When the choice was saved.                                                                                                                                                                          |

Saving the same choice again from the same browser adds no row; it only refreshes the cookies. This holds while the browser keeps its cookies: after the visitor clears them, the browser gets a new ID, and its next choice adds a new row.

API routes:

- `GET /v1/cookie-consents/config`: the settings and the visitor's current choice (never the browser ID).
- `POST /v1/cookie-consents`: saves a choice. It accepts only a JSON body.
- `POST /v1/cookie-consents/link`: links the browser's choices to the signed-in user, using only the HttpOnly ID. Creating a guest (`POST /v1/user/{name}`) does the same in that request.

## Settings

All settings live in `api/.env`. The defaults are in `api/.env.example`.

| Key                     | Default   | Meaning                                                                                                   |
| ----------------------- | --------- | --------------------------------------------------------------------------------------------------------- |
| `COOKIE_FLOW`           | `disable` | `enable` turns the pop-up on. Any other value means off.                                                  |
| `COOKIE_POLICY_VERSION` | `1`       | The current cookie policy version, at most 50 characters, using only letters, numbers, `.`, `_` and `-`.  |
| `COOKIE_CONSENT_DOMAIN` | _empty_   | Empty means this host only. Set it, for example to `.jovvix.com`, to share the choice across sub-domains. |
| `COOKIE_GA_ID`          | _empty_   | Your Google Analytics ID (`G-XXXXXXX`). Empty means no Analytics option, and GA never loads.              |

The pop-up links to `PRIVACY_POLICY_URL`, the same setting the [consent flow](consent-flow.md) uses, so it must be set when the pop-up is on.

The settings are checked when the API starts. If a setting is wrong, the API **refuses to start** and names the bad key.

All pop-up text is in one file, `app/config/cookieNotice.js`.

## Turning It On

1. **Settings.** In `api/.env`, set `COOKIE_FLOW=enable`, `COOKIE_POLICY_VERSION` and `PRIVACY_POLICY_URL`. Add `COOKIE_GA_ID` only if you use Google Analytics.
2. **Database.** Create the `cookie_consents` table:
   ```bash
   cd api
   go run app.go migrate up
   ```
3. **Restart** the API (`go run app.go api`), then the web app.

> **Deploy the API before the web app.** The web app asks the API for the cookie settings when a page loads. If the new web app goes live first, that call fails, and no music or AI settings are saved for anyone, even with the pop-up off.

Every visitor sees the pop-up on their next visit. While the pop-up is off, the browser reuses the "off" answer for up to 5 minutes instead of asking on every page load, so a visitor who already had the site open may see the pop-up up to 5 minutes later.

## Changing the Policy Version

When the cookie policy changes, or you start using Google Analytics, raise `COOKIE_POLICY_VERSION` and restart the API. Every visitor then sees the pop-up again and chooses again.

## Turning It Off

Set `COOKIE_FLOW=disable` and restart the API. The pop-up and the Cookie settings link disappear, Google Analytics is not loaded, and no new rows are written. Existing rows stay in the table as a record.
