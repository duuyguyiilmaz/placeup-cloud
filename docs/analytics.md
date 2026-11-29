# GA4 custom events

On 2026-11-29 the account holder supplied the GA4 web-stream measurement ID. It is configured in the ignored local environment and the public GitHub Actions variable, and the [successful activation deployment](https://github.com/duuyguyiilmaz/placeup-cloud/actions/runs/46270975423) published it. A live HTTPS check confirmed the expected ID and both event names in the compiled app and the exclusion of Analytics from the Microsoft callback. Actual event reception in the account-holder Realtime report is still pending verification.

## Account-holder setup

Follow [Google's GA4 setup](https://support.google.com/analytics/answer/9304153): create the PlaceUp account/property, choose the Turkey reporting time zone, and create a **Web** stream for `https://yellow-forest-0a632340f.6.azurestaticapps.net`. Copy the stream's `G-...` Measurement ID. Account/terms and property setup happen in the account holder's Google session; this is separate from Terraform-managed AWS/Azure resources. The measurement ID is public configuration, not a secret. A Google API key or Measurement Protocol secret is not needed.

Set the ignored `frontend/.env.local` value `VITE_GA_MEASUREMENT_ID=G-...` for local testing and the public GitHub Actions variable `GA_MEASUREMENT_ID` for deployment. Rebuild/redeploy after changing it. The existing cloud workflow can be manually dispatched on `main` after updating a public variable. `VITE_GA_DEBUG=true` is an optional local DebugView setting; production CI defaults to false.

## Visitor choice and event boundaries

The main app offers **Allow statistics** or **No thanks**. Until opt-in, it neither loads the Google tag nor queues custom events. **Privacy preferences** in the footer reopens the choice. Withdrawal removes this app's GA cookies and reloads without the tag. Microsoft callbacks do not import analytics code.

Only these successful real operations call the event helper; the browser-only demo does not:

| Event | Trigger | Explicit parameters |
| --- | --- | --- |
| `reservation_created` | Authenticated reservation POST succeeds | `place_id`, `party_size` |
| `photo_uploaded` | Signed S3 POST succeeds | `place_id`, `file_type` |

Custom parameters exclude names, email, notes, booking references, dates, original filenames and signed URLs. Google signals/ad personalization are disabled and automatic initial page view is disabled in code. Stream-level Enhanced Measurement settings are managed in GA4; turn them off if the demonstration should collect only explicitly instrumented operations. Analytics errors do not interrupt successful bookings or uploads.

## Required actual verification

On the published app, opt in, sign in with Microsoft and create a real sample reservation, then upload a valid small photo. In the corresponding property's **Realtime** report, verify both exact event names. Save screenshots and show this during the demo video. Unit tests and seeing the tag in a built file do not prove Google received an event. General instructions: [GA4 events](https://developers.google.com/analytics/devguides/collection/ga4/events), [Google consent setup](https://developers.google.com/tag-platform/security/guides/consent).
