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

Outside development (`IS_DEVELOPMENT` not `true`), both cookies are marked `Secure`, so the browser sends them only over HTTPS. Never set `IS_DEVELOPMENT=true` on a live server.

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

| Key                      | Default   | Meaning                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------ | --------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `COOKIE_FLOW`            | `disable` | `enable` turns the pop-up on. Any other value means off.                                                                                                                                                                                                                                                                                                                                       |
| `COOKIE_POLICY_VERSION`  | `1`       | The current cookie policy version, at most 50 characters, using only letters, numbers, `.`, `_` and `-`.                                                                                                                                                                                                                                                                                       |
| `COOKIE_CONSENT_DOMAIN`  | _empty_   | Empty means this host only. Set it, for example to `.example.com`, to share the choice across sub-domains.                                                                                                                                                                                                                                                                                     |
| `COOKIE_GA_ID`           | _empty_   | Your Google Analytics ID (`G-XXXXXXX`). Empty means no Analytics option, and GA never loads.                                                                                                                                                                                                                                                                                                   |
| `COOKIE_POLICY_URL`      | _empty_   | Optional link to the part of your Privacy Policy that lists every cookie, for example `https://example.com/privacy-policy/#cookies-tracking`. When set, each category's **Details** ends with "See the full list in our Privacy Policy" (in the app and on any website sharing the choice). Empty means no link. Click it once after setting it: a wrong `#section` opens the top of the page. |
| `COOKIE_ALLOWED_ORIGINS` | _empty_   | Other websites that share the choice, for example `https://example.com`. See [Sharing the Choice With Another Website](#sharing-the-choice-with-another-website).                                                                                                                                                                                                                              |

The pop-up links to `PRIVACY_POLICY_URL`, the same setting the [consent flow](consent-flow.md) uses, so it must be set when the pop-up is on. `COOKIE_POLICY_URL` is only an optional, deeper link to the cookie part of that page.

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
4. **Cloudflare.** If the site runs behind Cloudflare, check [Cloudflare Web Analytics](#cloudflare-web-analytics).

> **Deploy the API before the web app.** The web app asks the API for the cookie settings when a page loads. If the new web app goes live first, that call fails, and no music or AI settings are saved for anyone, even with the pop-up off.

Every visitor sees the pop-up on their next visit. While the pop-up is off, the browser reuses the "off" answer for up to 5 minutes instead of asking on every page load, so a visitor who already had the site open may see the pop-up up to 5 minutes later.

## Cloudflare Web Analytics

If the site runs behind Cloudflare, Cloudflare Web Analytics can add its own script (`static.cloudflareinsights.com/beacon.min.js`) to every page. Cloudflare adds it on the way to the browser, outside jovVix's code, so the pop-up can't control it:

- It loads before the visitor chooses, and even after **Reject all**.
- It sets no cookies, but it sends each page view (page, referrer, browser and load times) to Cloudflare.

This applies to every site behind Cloudflare, including a website that shares the choice. Before turning the pop-up on, do one of these:

- **Turn it off** (recommended if you don't use it): in the Cloudflare dashboard, open **Web Analytics**, pick the site and turn off the automatic setup.
- **Keep it:** name Cloudflare Web Analytics in your Privacy Policy, saying what it collects and that it runs for every visitor.

To check, open the site in a private window with the browser's Network tab open, and look for `cloudflareinsights` before you choose anything.

## Sharing the Choice With Another Website

A visitor can make one choice that covers the web app and another website on the same domain, for example `app.example.com` and `example.com`. The choice is made once, on either site, and saved once in `cookie_consents`.

**How it works:**

1. Both sites show the same pop-up.
2. Both save the choice through this API (`POST /v1/cookie-consents`).
3. The API sets `jovvix_consent` and `jovvix_consent_id` for the shared domain, so the browser sends them to both sites.
4. When a visitor opens the other site, it finds a valid choice for the current `COOKIE_POLICY_VERSION`, so it doesn't ask again.

Both sites send the same `jovvix_consent_id`, so all rows share one `anon_id`.

The app's pop-up says "Your choice also applies on example.com" (naming each host in `COOKIE_ALLOWED_ORIGINS`) only when that setting is set. With it empty, the pop-up mentions no other site.

**Settings in `api/.env`:**

| Key                      | Example               | Why                                                                                                                                                                                                        |
| ------------------------ | --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `COOKIE_CONSENT_DOMAIN`  | `.example.com`        | Sets both cookies for the whole domain. The API must run on a host inside that domain (for example `app.example.com/api`). Otherwise the browser drops the cookies, and the other site asks on every page. |
| `COOKIE_ALLOWED_ORIGINS` | `https://example.com` | Lets the other site call the API from the browser.                                                                                                                                                         |
| `COOKIE_GA_ID`           | `G-XXXXXXX`           | One Google Analytics ID for both sites, so `_ga` is the same cookie on both.                                                                                                                               |

`COOKIE_ALLOWED_ORIGINS` rules:

- **Two routes only:** the listed websites may call only `GET /v1/cookie-consents/config` and `POST /v1/cookie-consents`. Every other route, including `/link` and everything that needs sign-in, still accepts only `WEB_URL`.
- **Same shared domain:** every listed website must be on `COOKIE_CONSENT_DOMAIN` (for example `https://example.com` with `.example.com`). Otherwise the cookie isn't shared with it, even though the app's pop-up names it. List every host the site is served on, for example also `https://www.example.com` if that serves pages.
- **Exact origins:** each entry must be scheme and host only, with no path, no trailing slash and no `*`. `https` is required outside development.
- **Empty by default, and empty is never checked:** only the web app can call the API, exactly as before. Leave it empty if you have one site.
- **When set, it is checked even with the flow off,** because the other site reads the settings to learn that the pop-up is off. A bad value stops the API at start-up.

**What the other website must do:**

- **On each page,** call `GET <api>/v1/cookie-consents/config` with `credentials: "include"`.
  - `enabled: false`: keep the site's old behaviour, but if the visitor's saved `jovvix_consent` says `analytics: false`, still don't load Google Analytics. A "no" given while the flow was on must keep working after a rollback.
  - `enabled: true`: show the pop-up unless `choice` is valid for `version`.
  - The API can't be reached: load nothing optional.
- **Save** with `POST <api>/v1/cookie-consents`, sending a JSON body `{"functional": bool, "analytics": bool}` and `credentials: "include"`.
- **Load Google Analytics** only when the choice allows analytics, and use `ga_id` from the config. If the visitor says no, delete the `_ga*` cookies.
- **Keep the `_ga` cookies for 13 months,** as the pop-up says: `gtag("config", id, { cookie_expires: 34128000 })`. Google's default is 2 years.
- **Add a "Cookie settings" link** that reopens the pop-up.
- **Use the same pop-up text** as `app/config/cookieNotice.js`.

**Deploy order:**

1. Deploy the API with the settings above, with the flow still off. Set `COOKIE_GA_ID` before turning the flow on: without it, every save stores `analytics: false`, and the website would read that as a "no" after a later rollback.
2. Deploy the other website. It keeps its old behaviour while the flow is off.
3. Set `COOKIE_FLOW=enable` and restart the API. Both sites switch together, within 5 minutes because of the config's cache.

**Testing on one machine.** Cookies ignore the port, so two local sites on the same host share them. For example, run the app on `http://127.0.0.1:5000` and the website on `http://127.0.0.1:4321`, and set:

- `COOKIE_ALLOWED_ORIGINS=http://127.0.0.1:4321`;
- `COOKIE_CONSENT_DOMAIN` empty;
- `IS_DEVELOPMENT=true`.

Use `127.0.0.1` for both sites, not `localhost`: they are different hosts.

**The website's Google Analytics now depends on the API.** It waits for the config reply (up to 5 seconds) before loading anything, even with the flow off. If the API can't be reached, the website loads no Google Analytics until it can. This is accepted: when unsure, nothing optional is loaded.

`jovvix_consent_id` is sent to every site on the shared domain. It is a random ID with no personal data, and only this API reads it.

## Choosing the Cookie Domain

Set `COOKIE_CONSENT_DOMAIN` **before** turning the pop-up on, and **don't change it afterwards**.

Changing it later leaves the old cookies in visitors' browsers, on the old domain. A browser with two cookies of the same name sends the older one first, so an old choice could be read instead of the new one. The API doesn't delete cookies on other domains automatically, because a parent domain such as `example.com` may hold another site's current cookie (for example production's, when staging also runs under `example.com`).

## Changing the Policy Version

When the cookie policy changes, or you start using Google Analytics, raise `COOKIE_POLICY_VERSION` and restart the API. Every visitor then sees the pop-up again and chooses again.

## Turning It Off

Set `COOKIE_FLOW=disable` and restart the API. The pop-up and the Cookie settings link disappear, and no new rows are written. Existing rows stay in the table as a record.

- **The web app** loads no Google Analytics.
- **A website sharing the choice** goes back to its old behaviour (Google Analytics for everyone) within 5 minutes, except for visitors whose saved choice says no to Analytics: their "no" is still respected.
