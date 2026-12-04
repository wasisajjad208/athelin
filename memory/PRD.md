# Athlen — Yes Coach!

> Current status: October12,2026 batch is verified. The latest sections below supersede historical Pro limits, event pricing, and email-throttling notes.

**Tagline:** Yes Coach!
**Market:** Pakistan-first (Karachi & Lahore), globally scalable
**Type:** Expo React Native mobile app + FastAPI/MongoDB backend

## Vision
Athlen is a fitness marketplace + personal branding platform that connects gym
trainers with clients for online and in-person training. The platform controls
communication and monetises bookings, visibility, and contact access.

## Feature Set
1. **Auth** — Email/password JWT (Bearer) with role selection (Client / Trainer) and an in-field password eye toggle.
2. **Trainer onboarding wizard** — 5-step flow.
3. **Client discovery** — Home feed with Featured + Nearby + Events banner; Search via top bar (filters: city, type, budget).
4. **Trainer detail** — Hero, stats, certifications, pricing, gated contact, reviews.
5. **Booking flow** — Type, day, hour, notes → pending → accepted → completed.
6. **Controlled communication** — In-app threads (4-s polling). Phone/WhatsApp gated until an accepted booking exists.
7. **Reviews & ratings** — Only on completed bookings.
8. **Favorites** — Heart toggle.
9. **Trainer dashboard** — Pending requests, active clients, earnings.
10. **Subscription (MOCKED)** — Free vs Pro (Rs. 1,499/mo).
11. **Community feed** — Public timeline of posts (text), like + comment, COACH badge for trainers.
12. **Events** — Curated meetups & launches; one-tap RSVP.

## Monetization Model
- **Trainer subscriptions** — Rs. 1,499/mo Pro tier (featured badge, unlimited requests, higher ranking, analytics).
- **Client paywall** — 3 free bookings / 30 days, then Pro to unlock unlimited.
- **Featured listings** — Pro trainers float to top.
- **Booking commission** — Phase 2 (planned 10–15%).
- **Sponsored events** — Phase 2.

## Architecture
- **Backend** — FastAPI + Motor + MongoDB; all routes prefixed `/api`; JWT auth.
- **Frontend** — Expo Router 6, AsyncStorage for tokens, StyleSheet theming, react-native-safe-area-context for adaptive bottom tab bar (fixes Samsung Z Flip 6 button collision).

## Z Flip / Android Safe Area Fix
Tab bar now uses `useSafeAreaInsets()` and adds `Math.max(insets.bottom, 16)` extra padding on Android, guaranteeing minimum 16dp clearance above the gesture/nav bar on any device.

## Moderation & Admin (v1.4)
- **Curse word filter** — English + Urdu/Hindi transliteration + leetspeak normalisation (@→a and @→u, symbol-stripped variants). Applied to POST /messages, /posts, /posts/{id}/comments and rejected names on register.
- **Reserved names** — "ATHLEN", "admin", "moderator", "staff", "support" cannot be used as user names (register 400).
- **Admin identity** — Admin posts and comments render `user_name = "ATHLEN"` server-side.
- **Admin dashboard** — /admin (stats, engagement, pending payments, recent bookings, idle trainers). Links to /admin-users.
- **Admin users** — /admin-users lists ALL users with role tabs. Trainer rows show completed_sessions / gross_pkr / platform_fee_pkr (10%) / net_pkr. Client rows show paid_sessions / spent_pkr. Admin rows cannot be deleted; trainer/client rows have a trash button with cascade confirm.
- **DELETE cascade** — Removing a user wipes their trainer profile, bookings, threads, messages, posts, comments, favorites, and reviews.
- **Admin post/comment moderation** — Admin trash icon on each community post; admin can delete any comment (not just their own).
- **Rules & Code of Conduct** — /rules screen with 6 sections, linked from every profile.
- **Booking labels** — Unpaid → Confirmed after payment; 10% platform fee kept on trainer earnings.
- **Send request icon** — Chat + community comment submit buttons now use `paper-plane`.

## Known Limitations
- Payments MOCKED (`/api/subscription/upgrade` and `/api/bookings/{id}/pay` — no real billing).
- Google social login scoped but not in MVP.
- Urdu localisation is Phase 2.

## Latest continuation — deletion, button reliability, verification (2026-09-20)

### User request / scope
Fix admin comment deletion and favorites removal for admin/client/trainer; fix related button failures; finish paused email verification; reduce ATHLEN extra-bold to ordinary bold and tighten YES COACH spacing. Discuss broader aesthetics afterward, without automatically redesigning. Desktop responsiveness remains queued, not part of this batch.

### Implemented and verified
- **Reliable confirmations**: `src/confirm.ts` + `src/components/DialogHost.tsx` render in-app RN Modal dialogs on web (no suppressed window.confirm/alert); native keeps system Alert. Reused across all previous alert call sites, including admin, account, booking and community actions.
- **Favorites**: idempotent authenticated `DELETE /api/favorites/{trainer_id}`, cancel/confirm, busy protection, X/swipe removal, refresh on focus, stale detail-heart prevention. All roles passed UI and API tests.
- **Admin/community**: delete any comment/post with immediate count update and persistence. Native-compatible inline comment editor with Save/Cancel, moderation on edits, draft retention on errors. Smaller screens have bounded, keyboard-aware sheets and accessible 44pt controls.
- **Other buttons**: enabled booking “Request Sent · View”, return-focus booking/inbox refresh; visible login/account/action errors; chat send loading stability, inline rejection next to composer, retained drafts, no duplicate send on repeated taps. Pro tier included in UserOut so monthly-plan selection is not permanently blocked. Password reset expiry timezone comparison corrected.
- **Email frontend**: `/verify-email`, signup continuation (client home/trainer onboarding), code validation, wrong/expired errors, resend countdown, verified success + current-user refresh. Reminders on home/profile/community/bookings/booking/inbox/chat; clear verify-before-post/book/message/comment navigation. Verify-later keeps browsing available.
- **Email backend**: authenticated identity-based verification, HMAC-hashed new OTPs, 30-minute expiry, atomic five-guess cap/single-use consumption, atomic resend reservation, persistent delivery status and provider cooldown, no false success on failed sends. Legacy issued plaintext OTPs can verify once; new OTPs never persist plaintext. Public registration restricted to client/trainer.
- **Typography only**: welcome ATHLEN uses LeagueSpartan_700Bold (was900), YES COACH letterSpacing0.8 (was3); community/events tagline0.8. Computed CSS weight400 on an explicitly named700 font family is not a glyph-weight bug.

### Verification evidence
- Reports: `/app/test_reports/iteration_4.json`, `iteration_5.json`, `iteration_6.json`; final self-check `/app/test_reports/final_self_check.md`.
- All-role favorites, admin comment/post/user deletion, comment inline editing, verified/unverified flows, trainer onboarding continuation, booking View navigation: tested in mobile web preview.
- Non-live-email backend regression:6/6 passed; isolated provider-failure/OTP tests:5/5 passed. Full TypeScript compile and JS/Python lints pass.
- Iteration6 sheet and chat findings resolved; normal-tap self-checks pass at390x844 and360x700 (no forced or JS clicks), including save→delete, cancel/confirm, count update, both close buttons and visible chat profanity error with retained draft.
- No physical iOS/Android device run in this session. Components remain React Native and native alert paths preserved.

### Remaining priorities
- **Resolved October12**: managed email accepted live requests with202 during iteration7. Earlier429 was not reproduced. This confirms provider acceptance, not receipt/read in a person's inbox. Regression tests now avoid live sending by default.
- **P1 next**: discuss aesthetic improvements with user before changing design; desktop-responsive Option A remains queued.
- **P2**: Football/Cricket/Basketball onboarding specializations; Claude matching/bio assistance.
- **P3**: real payment gateway, user-deferred full security audit, native push.

## Current batch — October 12, 2026 (implemented and verified)
- Latest user priority: fix admin launch RSVPs; launch “coming soon”, date revealed at100 guests, PKR5000 ticket; **first25 RSVPs receive25% off (PKR3750)**. User superseded previous10% instruction.
- Added `backend/event_routes.py` with preserved legacy RSVP order, atomic/idempotent RSVP assignment, admin guest list with search/paging/price eligibility, admin confirmed-date publication locked until100 guests. No invented date and no event payment flow introduced.
- Added backend-source versioned rules (`rules_content.py`), read/accept screen, explicit per-user version/timestamp receipt, frontend gate and server enforcement for authenticated business endpoints. Accept once initially and only again aftercontentversion changes. Saved receipt displayed in Profile and at bottom of Rules.
- Standard unlimited booking requests; disabled subscription-upgrade endpoint and removed all Pro buttons/promos/badges. Monthly training page now shows training frequencies rather than unsupported fixed-price packages.
- Added venue name/address editing with safe existing-profile prefill; show venue before in-person request and retain snapshot on booking. Trainers without a real venue/address must add them to accept new in-person requests. No invented addresses added.
- Any working email supported, Gmail example/help copy. Email-only status does not claim phone/profile verification.
- Previously queued responsive OptionA work included: wide-web sidebar,2/3-column trainer grids, constrained reading widths for feed/chat/new screens; native/mobile navigation unchanged.
- Football/Cricket/Basketball specializations already exist in onboarding and search, verified by inspection.
- **SMS explicitly on hold**: user chose “Discuss options first”. TwilioVerify or a selected Pakistani gateway require provider selection/credentials; noSMSOTP flows yet.
- **WhatsApp instructions unavailable**: shared assets are logos only; cannot inspect user’s private WhatsApp chats. User must paste/upload missinginstructions before completeness can bechecked.
- AI matching/biohelper, real payments, native push and deferred audit remain future items; not silently added or charged during this batch.
- No new testusers createdby mainagent. Existing testclient `test_ui_fav2_1789899795443_64goag@athlen.pk` explicitlyacceptedcurrentrules during UItest.

### Final verification and cleanup
- Iteration7 backend suite13/13 passed. After fixes, final regression rerun12/12 passed, live-email test deliberatelyexcluded. Lints and TypeScript compilation pass.
- Verified initial/current-version rule gate, read/checkbox acceptance, persistedreceipt, no repeatprompt afterlogin, admin guest list/search, existing RSVP preservation, first25/26 concurrent price boundary, idempotent cancellation/rejoin, standard4+ bookings, unavailable upgrade endpoint, venue snapshot persistence, and responsive layout.
- Fixed price fallback `999999`: missing rates now render “Rates not set”, with unavailable booking button. Original actualtrainer data (including Hina's missing rates) not overwritten.
- Trainer setup and identity verification are separate fields: `trainer_profile_complete` is based on an existing trainerprofile with at least one positive rate; `profile_verified` requires email+phone. PhoneOTP is NOT enabled until user selects provider.
- Fixed auth navigation so new/incomplete trainers reach onboarding afterrules, existingcomplete trainers do not repeatsetup. Login/signup/splash respect rulesflag; stale in-flight403 cannot regate an alreadyacceptedversion.
- Self UI passes at390px/360px: trainer outdatedrules→accept→setup→save→dashboard; editprepopulatesvenue; profileacceptancereceipt; monthlycoachselection withnoPro; clientseesvenuebeforebooking andafterRequestSentView; missingratefallback/disabledCTA; rulesnotrepeated.
- Fixed narrow bookingheader (longname/status no longer squeeze text) and sidebar minimumwidth/theme. Final1440px preview has220px sidebar/three-column trainergrid withnohorizontaloverflow. Native bottomtabs unchanged.
- Removed tester-created venue trainer, generated booking, strayUIsignup, and ONLY newlyaddedtestRSVP. Preserved five original launch attendees/order and20 remainingearlyoffers. Do not change actualusers/seedtrainer rates to make testslookbetter.
- Artifacts: `/app/test_reports/iteration_7.json`, `/app/test_reports/final_oct12_check.md`; regression `/app/backend/tests/test_iteration7_launch_rules_access.py` nowloadsprotectedenv and avoids emails infixturecreation.

### Next user discussion
1. SMS provider selection: TwilioVerify (managedOTP, usagecharges) or a chosen PakistaniSMSgateway (confirmdelivery/pricing/senderapproval andAPIcredentials). NoSMSkeyrequested orcharged yet.
2. Ask user to paste/upload WhatsAppinstructions; cannotverify unseen privatechats. Currentattachedassets arelogosonly.
3. Optional AI CoachMatch/BioPolisher, realpaymentgateway, nativepush, and user-deferred securityaudit remainfuturebacklog, notsilently implemented during thisbatch.
