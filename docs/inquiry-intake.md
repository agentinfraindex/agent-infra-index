# Hosted inquiry intake

The community site accepts listing changes through issues and pull requests. The helpers in `site/src/lib/inquiry-*.mjs` are available to sites that operate their own provider and sponsor forms. A hosted integration supplies the HTTP handlers, private review interface, schedule and mail transport.

## Configure a hosted site

Bind D1 as `SUBMISSION_LIMITS` for every handler, reviewer and digest sender that shares a queue. Bind KV as `SUBMISSIONS` for ordinary inquiry records. Apply `0001_submission_limits.sql` and then `0002_inquiry_admission.sql`. A database with the first migration already recorded needs only the second.

Supply `INQUIRY_HMAC_KEY` and `TURNSTILE_SECRET_KEY` as secrets. Supply the public `TURNSTILE_SITE_KEY` to the browser component. Configure the exact allowed request hostnames and the expected widget hostname for each environment. Use separate storage and credentials for preview. Keep the HMAC key stable across instances, routes and scheduled jobs. Changing it starts new client counters and fingerprints.

| Setting | Values | Initial behavior |
| --- | --- | --- |
| `INTAKE_MODE` | `open`, `hold` | Open accepts requests. Hold returns a retry and contact response before parsing. |
| `TURNSTILE_MODE` | `off`, `observe`, `enforce` | Off skips verification. Observe checks tokens and allows requests through. Enforce requires a verified token on browser forms. |
| `INQUIRY_RULE_MODE` | `observe`, `quarantine` | Observe records reason codes on ordinary admissions. Quarantine diverts matches into private D1 review. |
| `INQUIRY_MAIL_MODE` | `off`, `digest` | Off leaves the queue available for review. Digest enables one transport attempt per nonempty six-hour UTC slot. |

## Accept a request

1. Check the configured host and intake switch. Keep GET and HEAD discovery in the provider adapter. For a POST, call `checkRequest(request, kind)` with `provider` or `sponsor` to check the method, exact media type and declared length.
2. Call `retryAfter(db, edgeIp, Date.now(), hmacKey)` using only the trusted edge-provided client address. All three submission paths share five attempts per fixed ten minutes. A positive result is the delay in seconds. Respond with HTTP 429, a `Retry-After` header and an accessible explanation. Missing edge identity or a database failure calls for a service error. Validate the HMAC secret when configuring the handler. The Node test runner can omit the key to use a random process-local fallback. Hosted requests require an injected key.
3. Call `parseInquiry(request, kind)`. It limits the actual stream to 32 KiB. Browser forms accept URL-encoded or multipart text. Provider JSON follows the published submission schema, including the authorized role and vendor-domain email. The provider browser form keeps pricing and email optional. Sponsor contact may use a separate domain, and paid research requires a message. An `InquiryRequestError` carries an HTTP `status` and a field or transport error message.
4. For a browser form, call `verifyTurnstile({ mode, token, secret, hostname, action })`. Take the token from the parser and the expected hostname from configuration. Use `submit` for providers and `sponsor` for sponsors. The helper accepts an injected `fetch` and `timeoutMs` (3,000 by default). Use the returned decision as the third argument to admission. Count verification outcomes by route during observation. Keep tokens and raw client addresses out of records and logs.
5. Call `admitInquiry(options, inquiry, verification)`. For JSON, omit verification. Supply `db`, `kv`, `hmacKey`, `intakeMode` and `ruleMode` from configuration. Optional `country` and `userAgent` populate the existing KV record fields. The returned `id` is an opaque review reference.

Only `ready` and `quarantine` warrant the queued acknowledgment. These outcomes include duplicates of a reviewable record. A `reviewed` repeat already has a recorded disposition. Return a separate acknowledgment of prior review. For `challenge`, request a fresh widget response. For `invalid`, show the field error. For `hold`, `capacity`, `unavailable`, `pending_kv`, `needs_review` or a binding exception, give a retry or private contact response. Use the returned `retryAfter` in seconds when available. A capacity delay points to the next UTC day. A full unresolved queue also requires a review decision to free space.

Place `<InquiryGuard sitekey={sitekey} action="submit" />` inside the provider form and use `action="sponsor"` on the sponsor form. When supplying a sitekey, load the Turnstile client script once in the surrounding page. The widget requests automatic refresh on expiry. For a failed challenge, retain the entered fields and reset the widget in the form handler. Provide a visible private contact option, including for visitors using a keyboard or browsing without JavaScript. The hidden trap is outside the accessibility tree and tab order. Absent fill timing is neutral.

## Admission and recovery

Budgets reset at midnight UTC. Pass integer overrides in `options.limits`. All writers sharing the database should use the same configuration.

| Limit | Default |
| --- | ---: |
| `provider` ordinary admissions | 80/day |
| `json` within ordinary provider admissions | 20/day |
| `sponsor` ordinary admissions | 20/day |
| `quarantine_provider` and `quarantine_sponsor` | 30/day and 10/day |
| `kv` put attempts, including repairs and promotions | 120/day |
| `unresolved` quarantine records across days | 560 |
| `reviewMs` review period | 14 days |
| `fingerprintMs` duplicate window | 24 hours |
| `fastFillMs` classification threshold | 2,000 milliseconds |
| `leaseMs`, `maxClaims`, `repairAgeMs` | 30 seconds, five claims, 24 hours from staging |

Classification records a rule version and reasons. Rules recognize a narrow directory-contact pattern, exact disposable domains, and a verified filled trap. The timing rule requires a tracking-tagged website, the same normalized pricing URL and a fast completion together. The `inbox` category carries no penalty.

The keyed fingerprint covers the endpoint and substantive fields. URL comparison folds host case and default ports, removes fragments and UTM parameters, and preserves meaningful path and query differences. A website group can bring related records together for review. Distinct contacts, pricing evidence, corrections and workloads retain separate references.

D1 reserves the applicable counters, fingerprint, stable KV key and staged bytes in one transaction. Ordinary records enter `pending_kv`. After a successful put they become `ready` and D1 clears their payload. KV keeps the existing `sub:` and `sponsor:` keys with the date, validated fields, country and bounded user agent. Quarantine retains the original validated fields in D1 and uses zero KV puts.

Schedule bounded pages of expired writer leases and call `repairInquiry(options, id)` for each. It compares KV with the staged bytes, finalizes a matching value, or reserves a put for a missing value. A conflicting value calls for private review. Lease spacing bounds same-key retries. The duplicate window starts again when a delayed repair makes an ordinary record ready. Stale or repeatedly failing reservations retain their payload for reconciliation. A recently written value may briefly be invisible to another KV reader. Writing the same bytes to the same key keeps the record recoverable.

Review quarantine daily, oldest first. Warn at day ten of the default review period using `created` and `review_due`. Overdue records remain available. Use `reviewQuarantine(db, id, 'held')` to hold or `'dismissed'` to dismiss. `promoteInquiry(options, id)` reserves ordinary and KV capacity and uses the original key. Escape all submitted text when displaying it. You can override the limiter using the fifth argument to `retryAfter` with `secondsPerWindow` and `attempts`. Pass the same window length as the third argument to `cleanExpiredLimits`. Schedule `cleanExpiredLimits` and `cleanInquiryRecords` for bounded counter, fingerprint and dismissed-body cleanup. Set a retention period for decision metadata and ordinary KV records according to the site's published policy.

## Digest delivery

Run `sendInquiryDigest({ db, mode, send })` on a schedule. The helper claims the current UTC slot and attaches at most ten of the oldest eligible references in one D1 transaction. Set `batchSize` to an integer from one to ten. The injected `send(digest)` renders one plain-text message using the provider count, sponsor count, quarantine count, oldest age in seconds and references. Counts describe the attached batch. Remaining items carry forward.

The transport should attempt delivery once and return `true` only on confirmed acceptance. An exception, other return value or interruption leaves a `needs_review` receipt. The slot and attached records stay claimed for reconciliation. A `delivered` receipt records transport acceptance. Empty slots incur no send. Across all senders using the ledger, a UTC day has four slots.

When moving an existing queue, reconcile its receipts and outstanding work at a recorded cutover time. Seed outstanding items in bounded batches, keep uncertain deliveries held for review and arrange one sender for each interval. Start with mail off, test the capped transport against a mail sink, then enable digest mode. Introduce browser verification in observe mode before enforcing it. Review classification matches before enabling quarantine. During a rollback, keep staged records and slot receipts accessible.
