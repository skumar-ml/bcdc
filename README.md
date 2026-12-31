# BCDC Scripts

This folder contains utility scripts used by BCDC, including checkout customizations, abandoned cart modals, portal management, class listings, and reward system integrations.

Keep one file per page job. Checkout, dashboard, attendance, and family members stay in separate files. Shared Head helpers live in `bdc-auth.js` and must load before any feature script.

## CDN layout

Production files are served from `https://cdn.bergendebate.com/<file>` after the S3/CloudFront deploy. Until Webflow is switched, the live site still pins jsDelivr commit URLs.

Publish only the root `.js` / `.css` / image files Webflow loads. Leave `archive/`, `README.md`, and `*_selftest.js` out of the bucket. A live Webflow filename that is missing from this branch will 403 on the CDN.

## Deploy

Copy `.deploy.env.example` to `.deploy.env`. Production upload:

```bash
./deploy.sh --prod
```

That syncs the root assets, then invalidates CloudFront. Staging CDN is not created yet.

To try a change before it goes live, copy the script into `dev/`, edit the copy, and run:

```bash
./deploy.sh --dev
```

This uploads only `dev/*.js` to `https://cdn.bergendebate.com/dev/<file>`. Point the Webflow tag at that URL to test and back at the root URL to revert. `--prod` leaves `dev/` alone. Once a change is approved, copy it over the root file.

## Used File and Description
- `bdc-auth.js` – Shared Memberstack auth helpers (`getMemberstackToken`, `window.BDC_API`, `bdcFetch`, `isStaging`) that attach `Authorization: Bearer <token>` to protected AWS API calls. Load this first in the Webflow site-wide Head.
- `family-members.js` – Family members list, create/edit modals, and DOB validation for the portal family page.
- `free_class.js` – Free class page behavior.
- `make_up_session.js` – Make-up session list and Acuity booking links. Live `/portal/make-up-session` still loads this file.
- `program.js` – Semester programs page behavior.
- `summer_overview.js` – Summer overview page behavior.
- `abandoned-cart-modal.js` – Client-side modal logic that detects stale checkout data and nudges members to recover their cart. Also fills the header cart with the latest semester and summer checkouts.
- `announcement.js` – Handles announcement display and management within the portal interface.
- `bdc-programs-checkout.css` – Styling for BCDC program checkout pages and components.
- `brief-checkout.js` – Checkout flow for briefs that fetches topic details, handles previews, and processes payments. Also boots `/briefs-checkout` and the login modal.
- `briefs.js` – Public `/briefs` catalog that loads topic cards and PDF previews. Replaces the old Webflow inline Briefs script.
- `check-member.js` – Lightweight membership verifier that hits the checkMemberExist API and fills status fields.
- `checkout_summer_bundle.js` – Full checkout experience for summer bundle programs with session selection, location filtering, and Stripe payment integration.
- `class-catalog-by-location.js` – Renders the per-location class catalog (Fort Lee, Westchester, Online, Livingston, Glen Rock) by fetching class details for one location (`window.CATALOG_LOCATION_ID`) and filling in CMS catalog cards.
- `class-details-boot.js` – Starts semester checkout from Webflow CMS `level-id` and `deposit-price`. Load after `class_details_stripe_bundle.js`.
- `class_details_stripe_bundle.js` – Class detail page handler for bundle purchases with Stripe payment processing.
- `class_details_stripe_staging.js` – Staging version of class details page with Stripe integration for testing.
- `class_list.js` – Dynamic class listing that fetches class details from API and renders times, days, and locations on the class list page.
- `class_overview.js` – Class overview page that loads catalog cards for the selected program.
- `credit_points.js` – Credit balance manager that displays member credit balance, transaction history, and credit point details.
- `dd_invoices.js` – Invoice management handler for direct debit invoices and payment processing.
- `instructor-attendance.js` – Instructor-facing attendance tracking system for managing student check-ins.
- `millions-coach.js` – Coach-facing interface for managing millions program transactions and data.
- `millions.js` – Renders millions transaction data, displays transaction history, and manages millions program UI.
- `notification-count.js` – Fetches unread notifications and injects the badge count beside the bell icon.
- `notification.js` – Full notification center with filtering, pagination, and read/unread tracking.
- `payment_confirmation_v2.js` – Success-page logic that reads query params, shows supplementary upsells, and resets checkout UI states.
- `payment_history.js` – Displays member payment history with transaction details and status.
- `portal_admin_peek.js` – Admin peek helper that lets an allowlisted staff member open a member portal without that member's login.
- `portal_dashboard_boot.js` – Starts the dashboard Portal after peek or Memberstack login. Safe on other portal pages because those pages do not load Portal.
- `portal_new_ui.js` – Primary BCDC portal experience that aggregates forms, invoices, briefs, class details, and supplementary data with modern UI.
- `portal.js` – Legacy Members Template script that defines `ApiClient`, `portalForm`, and `PortalTabs`. Restored from `e33e365` because that template still loads this filename.
- `portal_staging.js` – Staging version of the portal for testing new features and updates.
- `portal_upsell_program.js` – Supplementary program carousel/slider that fetches offerings, handles payments, and updates student pricing.
- `portal-briefs.js` – Portal component for managing brief downloads, previews, and subscription upsells from API data.
- `progessbar.css` – Dedicated CSS for the onboarding progress bar widget.
- `progressbarDenver.css` – Denver-specific styling for progress bar components.
- `referrals_modal.js` – Modal handler for referral program interactions and code sharing.
- `referrals.js` – Referral program manager that displays referral codes, tracks referrals, and manages referral rewards.
- `reward-store.js` – Reward store interface that displays millions transactions and redeemable items with filtering and pagination.
- `sidebar.js` – Sidebar navigation component for portal menu and navigation controls.
- `signInActivity.js` – Simple logger that posts member sign-in activity to the backend.
- `student_journey.js` – Renders the grade/semester "student journey" catalog circle UI, fetching class level data and wiring up prev/next navigation and grade/semester selects.
- `summer-catalog.js` – Public `/summer-catalog` grade circles, class-level labels, grade/semester selects, and prev/next navigation.
- `trial_class_details.js` – Trial class detail page handler that displays trial class information and handles registration.
- `utils.js` – Utility functions and helper methods used across BCDC scripts.
