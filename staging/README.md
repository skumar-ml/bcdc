# Staging Webflow scripts

These files are the staging copies for Memberstack 2.0 testing. Production root scripts stay on Memberstack 1.0 until the staging cutover is approved.

Upload this folder to the staging S3/CDN path, then point the staging Webflow site at those URLs. Load `bdc-auth.js` before the other scripts.

Staging API host: `https://staging.api.bergendebate.com`
