# Consent Flow Guide

jovVix includes an optional consent flow that helps you meet consent requirements such as India's Digital Personal Data Protection (DPDP) Act. When it is on, people must agree to your Terms of Use and Privacy Policy before they use jovVix. The server keeps a dated record of each agreement or withdrawal. The flow is **off by default**, and while it is off jovVix behaves exactly as it did before.

> This feature is a consent mechanism, not legal advice. jovVix ships no policy or terms text. You write, host and approve your own Terms of Use and Privacy Policy.

## What It Does

When `CONSENT_FLOW=enable`:

| Where                  | What the user sees                                                                                                                                                                                                                                                                     |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sign-up page           | An unticked box: "I have read and agree to the Terms of Use and the Privacy Policy." The Sign Up button stays disabled until it is ticked.                                                                                                                                             |
| Join page (guests)     | An unticked box above **Enter Lobby**. The button stays disabled until it is ticked. Registered users do not see it.                                                                                                                                                                   |
| Host name box (guests) | When a guest picks **Host Live** or **Play solo** on a public quiz, the name box shows the same unticked box. **Start Hosting** (or **Play solo**) stays disabled until it is ticked. A signed-in user who has not agreed to the current version is taken to the consent page instead. |
| Any app page           | Registered users who have not agreed to the current version are taken to the consent page (`/consent`). From there they can agree, sign out, or delete their account.                                                                                                                  |
| Profile page           | A **Privacy & consent** section shows the agreed version and has a **Withdraw Consent** button. Withdrawing signs the user out, and the account is deleted 30 days later unless they agree again (see [Deleting Accounts After a Withdrawal](#deleting-accounts-after-a-withdrawal)).  |
| Footer                 | Terms of Use and Privacy Policy links.                                                                                                                                                                                                                                                 |

The server also enforces consent, so the browser alone cannot skip it:

- Protected API routes and quiz WebSocket connections reply `403` with the message `consent_required` until the user agrees.
- Creating a guest without consent replies `400` `consent_required`.
- These routes are always open, so users can still agree, sign out, or delete their account:
  - `/v1/consents/*`
  - `/v1/user/who`
  - account deletion

## Settings

All settings live in `api/.env`. The defaults are in `api/.env.example`.

| Key                      | Default   | Meaning                                                                                    |
| ------------------------ | --------- | ------------------------------------------------------------------------------------------ |
| `CONSENT_FLOW`           | `disable` | `enable` turns the flow on. Any other value means off.                                     |
| `PRIVACY_POLICY_URL`     | _empty_   | Link to your Privacy Policy. Required when enabled.                                        |
| `TERMS_URL`              | _empty_   | Link to your Terms of Use. Required when enabled.                                          |
| `CONSENT_POLICY_VERSION` | `1`       | The current policy version, at most 50 characters. Users must agree to this exact version. |
| `CONSENT_SIGNUP_TEXT`    | _empty_   | Optional sentence for the sign-up box. Empty means the built-in sentence.                  |
| `CONSENT_JOIN_TEXT`      | _empty_   | Optional sentence for the join box. Empty means the built-in sentence.                     |

In the two text settings, write `{terms}` and `{privacy}` where the links should appear. For example:

```
CONSENT_SIGNUP_TEXT="I agree to the {terms} and the {privacy} of jovVix."
```

`{terms}` becomes a "Terms of Use" link to `TERMS_URL`, and `{privacy}` becomes a "Privacy Policy" link to `PRIVACY_POLICY_URL`. Both links open in a new tab.

The settings are checked when the API starts:

- Both URLs must start with `http://` or `https://` and have a host.
- Outside development (`IS_DEVELOPMENT` not `true`), both URLs must use `https://`.
- If a setting is wrong, the API **refuses to start** and names the bad key.

## Turning It On

These steps are for a local or test setup. On a live server, follow [Releasing to Production](#releasing-to-production) instead, so the new web app is live before the flow is switched on.

Follow these steps in order:

1. **Kratos schema.** `api/pkg/kratos/identity.schema.json` already contains the `consent_version` trait, which carries the sign-up agreement. If Kratos was running before you pulled this change, restart it so it loads the schema:
   ```bash
   docker-compose restart kratos
   ```
2. **Settings.** In `api/.env`, set `CONSENT_FLOW=enable`, `PRIVACY_POLICY_URL`, `TERMS_URL` and `CONSENT_POLICY_VERSION`.
3. **Database.** Create the `consent_records` table:
   ```bash
   cd api
   go run app.go migrate up
   ```
4. **Check.** Validate the settings:
   ```bash
   go run app.go consent-check
   ```
   On success it prints the policy version and how many registered accounts have not yet agreed to it. Guests are not counted: they agree again the next time they join. On a bad setting it prints the key and exits with code 1.
5. **Restart** the API (`go run app.go api`), then the web app.

Existing users are taken to the consent page (`/consent`) the next time they open jovVix.

## Changing the Policy Version

When your Terms of Use or Privacy Policy change in a way users should know about:

1. Publish the new policy at your URLs.
2. Raise `CONSENT_POLICY_VERSION`, for example from `1` to `2`.
3. Restart the API.

Every registered user then sees "We have updated our privacy policy" once and must agree again. Guests tick the box every time they join a quiz, so their next join records the new version.

Raise the version only for material changes, because each raise asks every user to agree again. jovVix stores only the version string, so keep a dated copy of each policy version and a short changelog (version, date, what changed) outside the code.

## What Is Stored

Each agreement or withdrawal adds one row to `consent_records`:

| Column           | Example                                 | Meaning                        |
| ---------------- | --------------------------------------- | ------------------------------ |
| `user_id`        | `d4b1...`                               | The jovVix user                |
| `purpose`        | `terms_and_privacy`                     | What the consent covers        |
| `policy_version` | `2`                                     | The version that was agreed to |
| `action`         | `given` / `withdrawn`                   | What happened                  |
| `channel`        | `signup` / `join` / `gate` / `settings` | Where it happened              |
| `created_at`     | `2026-11-18 10:15:00+05:30`             | When it happened               |

Which screen saves which `channel`:

| Channel    | Saved when                                                                                                                                                                                            |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `signup`   | A user signs up with the box ticked.                                                                                                                                                                  |
| `join`     | A new guest is created with the box ticked: on the join page, or in the host name box (Host Live / Play solo).                                                                                        |
| `gate`     | A registered user agrees on the consent page (`/consent`), or a returning guest ticks the box again after a version change (on the join page, or in the host name box with the same name and avatar). |
| `settings` | A user presses **Withdraw Consent** on the profile page (`withdrawn`).                                                                                                                                |

Rows are only ever added, never edited, so the table is a full history. The newest row for a user decides whether they have consent. No IP address or browser data is stored.

You can view the history with:

```sql
SELECT user_id, policy_version, action, channel, created_at
FROM consent_records ORDER BY created_at DESC;
```

## Deleting Accounts After a Withdrawal

When a registered user withdraws consent, their account is kept for 30 days. If they have not agreed again by then, this command deletes it:

```bash
cd api
go run app.go delete-withdrawn --dry-run   # only list the accounts that would be deleted
go run app.go delete-withdrawn             # delete them
```

In the Docker image the command is `./jovvix delete-withdrawn`.

**jovVix does not run it for you. Schedule it once a day**, for example with cron or a Kubernetes CronJob. The withdraw pop-up and the consent page tell users that their account will be deleted, so do not turn the flow on without it. Give it the same settings as the API: it needs the database, `SERVE_ADMIN_BASE_URL` (with the `/admin` prefix) and the SMTP keys.

How the 30 days are counted:

- They start at the first withdrawal since the user last agreed. Withdrawing a second time does not start them over.
- Agreeing again at any time before the deletion cancels it.
- The consent page shows the date, which comes from `delete_on` in `GET /consents/status`. Someone who withdrew and signs in again is taken from the home page to the consent page, so they see it. If the date has passed and the account still exists, the page asks them to agree now.
- The number is `ConsentWithdrawalGraceDays` in `api/constants/constant.go`, not a setting. Your Privacy Policy must state the same number.

What is deleted is the same as for **Delete my account**: the profile, the login (Kratos identity), private quizzes, sessions and answers. The user gets an email that says the account was deleted and why.

What is kept:

- **Public quizzes**, without a link to the creator.
- **`consent_records` rows**, as proof of when consent was given and withdrawn.
- **`cookie_consents` rows**, the log of cookie choices.
- **`kratos.courier_messages` rows**, the emails Kratos has sent, for example to verify an address.

Running the command again is safe: deleted accounts are no longer found. If an account cannot be deleted, for example because Kratos is down, the others are still deleted, the command exits with code 1, and the next run tries that account again. The log names accounts by user ID, never by email.

The command does not look at `CONSENT_FLOW`. After the flow is turned off it still deletes accounts with an open withdrawal, because those users were told that their account will be deleted. If nobody ever withdrew, for example because the flow was never on, it deletes nothing.

## Turning It Off

1. Set `CONSENT_FLOW=disable`.
2. Restart the API and the web app.

jovVix then behaves as it did before the flow existed. The `consent_records` table is created by a normal migration, so it always exists. Its rows are kept, which means turning the flow back on later restores everyone's history.

**Turning the flow off does not pause deletions.** Keep the daily `delete-withdrawn` job running: withdrawals made while the flow was on still count, and those accounts are deleted 30 days after the withdrawal.

While the flow is off, people who withdrew can sign in and use jovVix, but they do not see the deletion date and cannot agree again, because the consent page needs the flow. So before you turn it off, check `consent_records` for people who withdrew and have not agreed again, and tell them that their account will still be deleted.

To pause deletions, stop the daily job. Before you start it again, run `delete-withdrawn --dry-run`: every account it lists is deleted on the next run. If it lists any, turn the flow on, tell those users, and wait 30 days before you start the job, so they have time to agree again.

## Upgrading When the Flow Is or Was On

Older versions did not delete accounts, and their withdraw pop-up did not mention it. If your flow is on, or was on earlier, when you upgrade to the version with `delete-withdrawn`, do not schedule the command yet:

1. After the upgrade, run `delete-withdrawn --dry-run`. It lists the accounts that withdrew 30 or more days ago. To see everyone who withdrew, read `consent_records`.
2. If anyone withdrew before the upgrade, tell them that their account will be deleted unless they agree again. They can agree only while the flow is on.
3. Schedule the command 30 days after you told them. If nobody withdrew, schedule it straight away.

## Releasing to Production

Release in this order. Every part must be live before the flow is switched on:

1. Deploy the Kratos schema with `consent_version`, then restart Kratos.
2. Deploy the API with `CONSENT_FLOW=disable` and `IS_DEVELOPMENT=false`, then run `migrate up`. With `IS_DEVELOPMENT=true`, the API accepts `http://` policy links and sends the cookie pop-up's cookies without `Secure`.
3. Set the consent keys and run `consent-check`.
4. Deploy the web app. While the flow is off it behaves exactly as before.
5. Switch to `CONSENT_FLOW=enable` at a quiet time (users are asked to agree straight away), then restart the API.
6. Run `delete-withdrawn --dry-run`, check the list, and schedule `delete-withdrawn` once a day. Do this on the same day as step 5.

Do not switch the flow on before the new web app is live. The old web app does not send consent, so while the flow is on every guest join and guest host would fail with `consent_required`, and new sign-ups would be saved without a consent record.

## Known Limits

- **Guests are not deleted automatically.** They have no withdraw button and no login, so `delete-withdrawn` covers registered accounts only.
- **Change the version outside live quizzes.** With the flow on, every signed-in API call checks the user's consent. A "yes" is remembered for 60 seconds, so a classroom answering questions does not query the database on every answer. If `CONSENT_POLICY_VERSION` changes while a quiz is running, everyone is sent to agree again on their next call or when the live connection drops. When the live connection drops, the page first asks `GET /consents/status`, so nobody sees a "problem connecting with server" message for this: the host goes straight to `/consent`, and a guest goes to `/join` (with the quiz code filled in) with the note "The privacy policy was updated. Please agree to continue." After agreeing, the guest joins again with the code. If that status check itself fails, the usual connection message is shown. So change the version at a quiet time.
- **Withdrawal on several API servers.** A withdrawal takes effect at once on the server that saved it. Another API server can keep its remembered "yes" for up to 60 seconds, but withdrawing also signs the user out.
- **Repeat clicks can add a second row.** Two "agree" calls at the very same moment (a double click or a retried request) can both save a `given` row. Both rows are true, so the history is still correct.
- **Rows are kept after an account is deleted.** `consent_records` has no foreign key to `users` on purpose: the record of when consent was given or withdrawn is kept as proof, even after the account is gone.
