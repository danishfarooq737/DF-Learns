# DF Learn — Instagram container poll fix (1 Dec 2026)

## Problem
The second Instagram publish failed with **"Media ID is not available"** (Instagram
error 9007), even though the first Instagram publish (12/1 4:48:54 PM, Post ID
18122702033604901) had worked. The Facebook publish in the same post kept failing
with `(#200) publish_actions` — that is a separate token problem (see below).

## Root cause (verified)
Instagram processes an uploaded image **asynchronously** after the media container
is created. `InstagramPublisher.publish` called `media_publish` immediately after
creating the container, with no status check. If the container was still
`IN_PROGRESS`, Instagram returns "Media ID is not available". The first post only
worked because the image happened to finish processing in time. This is the same
race documented in Instagram's own publishing flow: create → poll `status_code`
until `FINISHED` → publish.

## Fix (2 files, structure-preserving — replace in place)
- `backend/src/services/social/socialPublishers.ts`
  - New `graphGet` helper (GET against the Graph API).
  - `InstagramPublisher` now waits for the container before publishing:
    polls `GET /{container-id}?fields=status_code` every 2s, up to 30 attempts
    (60s), until `FINISHED`.
  - Terminal outcomes are reported clearly instead of publishing too early:
    - `ERROR` → "Instagram could not process the image — check the image URL and try again"
    - `EXPIRED` → "Instagram media container expired — try publishing again"
    - timeout → "Instagram is still processing the image — try again in a moment"
  - Poll delay is a constructor parameter (default 2000ms), mirroring the
    TikTok publisher — tests inject 0 to stay fast.
- `backend/src/tests/socialPublisher.test.ts`
  - Success mock now answers the status check with `FINISHED`.
  - New tests: waits while `IN_PROGRESS` then publishes; container `ERROR`
    is recorded as failed; container timeout is recorded as failed (direct
    publisher, 0ms poll delay).

## Verification
- Backend typecheck (`npx tsc --noEmit`): clean.
- Social Publisher tests: **29/29 passed** (was 26/26 before this fix).
- Full backend suite: run after the fix — result noted in the delivery message.

## Your steps
1. Replace the 2 files above in `C:\Users\pc\Desktop\LLM\`, preserving the paths.
2. `cd backend` → `npm run build` (only if you run `npm start`; `npm run dev` needs no build) → restart the backend.
3. Publish from the Social Publisher again — Instagram should now wait for the
   container and publish instead of failing with "Media ID is not available".

## Facebook publish_actions — NOT fixed by this change
The Facebook failure is a token problem, not a code problem: the code posts to
`/{page-id}/photos` with `META_PAGE_ACCESS_TOKEN`, and `publish_actions` appears
nowhere in the codebase. The split result (Instagram ✅ / Facebook ❌ on the same
post) proves the `.env` token was the **user token** — Instagram accepts user
tokens, Facebook Pages do not. Diagnose with the Access Token Debugger
(developers.facebook.com/tools/debug/accesstoken/): paste the `.env` token and
check **Type: Page** (not User) and that `pages_manage_posts` is in Scopes. If it
says User, take the Page token from the Graph API Explorer `me/accounts`
response (the `access_token` next to the DF Learnz Page — NOT the Explorer's top
"Access Token" box), put it in `META_PAGE_ACCESS_TOKEN`, restart the backend,
and test Facebook again.
