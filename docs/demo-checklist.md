# Submission and demonstration

Use the live [PlaceUp site](https://yellow-forest-0a632340f.6.azurestaticapps.net) with a Microsoft account belonging to the configured directory. The sample places do not contact real venues or accept payment.

## Recording outline - target 9 minutes 40 seconds

| Time | Show |
| --- | --- |
| 00:00-00:40 | Project purpose and Azure frontend / AWS backend architecture |
| 00:40-02:10 | Microsoft sign-in, create reservation, refresh to prove persistence, cancel and show the reopened slot |
| 02:10-03:30 | My photos: upload, processing state, generated preview, refresh |
| 03:30-04:20 | Private S3 access, upload-only event prefix, separate Lambda and DynamoDB processing record |
| 04:20-05:10 | Secrets Manager metadata and runtime secret ARN, then download a signed reservation confirmation; do not reveal the secret value |
| 05:10-06:00 | Allow usage statistics, trigger a real reservation/upload, show both custom event names in GA4 Realtime |
| 06:00-07:20 | Terraform stacks, separate private state keys, no-change/reviewed plan and scoped runtime roles |
| 07:20-08:30 | Successful PR plans and main-merge deployment in GitHub Actions; OIDC identity, no saved cloud access keys |
| 08:30-09:20 | Region/usage cost estimate and actual cost screenshots; team contributions |
| 09:20-09:40 | Teardown order and retained evidence; do not destroy the live demo during the recording |

Sign in to cloud consoles before recording so passwords and MFA are not captured. Show vault metadata instead of its value. The video must remain at most ten minutes.

To prepare a clean reservation list, cancel unwanted test reservations, then choose **Clear cancelled history**, review the selected count and confirm **Yes, clear history**. This permanently removes only the selected cancelled history; active reservations stay. The account holder verified on 2026-11-29 that cleared records remained absent after a page refresh. Create the demonstration reservation during recording so persistence and cancellation can be shown clearly.

For a clean photo panel, use **My photos → Clear photos → Yes, clear photos** and refresh. The account holder verified persistent removal on 2026-11-29. Wait for any in-progress preview before clearing. Photo deletion does not reset the ten daily upload authorizations; keep an upload available for the recording.

The simplified frontend uses only three main destinations: **Places**, **My reservations** and **My photos**. Sign-in/sign-out is in the header. Start on Places and choose Reserve directly on either venue. Favorites, separate discovery/search pages, profile editing and the local demo login are no longer part of the demonstration.

## Required evidence

- Live application URL: recorded above.
- Actual PR-plan and main-deployment run URLs: verified in [CI/CD evidence](ci-cd.md).
- GA4 measurement ID configured and published; both Realtime event names verified by the account holder on 2026-11-29. Preserve screenshots for submission; keep uBlock Origin Lite set to No filtering for the demo site while showing opted-in analytics.
- Actual cost API snapshot: [available](evidence/costs-2026-11-29.json); fresh console screenshots: pending.
- Final video URL: pending account-holder recording/upload.
- Team member names and individual contributions: pending account-holder details; do not invent names.
- Runtime signed-confirmation download: account holder confirmed successful file download on 2026-11-29.

## Teardown after evidence

Export anything needed for submission. Review the AWS application destroy plan, empty only the versioned photo bucket, then destroy AWS application resources. Destroy the Azure application stack next, CI identities after application cleanup, and budget/state bootstrap last using its documented state-recovery sequence. Keep state storage and administrator sessions available until managed application resources are gone. Check remaining resources and actual charges afterward.
