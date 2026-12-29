#!/usr/bin/env bash
#
# Deploy Webflow JS/CSS/assets to S3 and invalidate CloudFront.
#
#   ./deploy.sh --prod     # deploys to PRODUCTION
#   ./deploy.sh --dev      # uploads only dev/*.js to <prod CDN>/dev/ for testing
#   ./deploy.sh --stage    # deploys to STAGING, once that bucket exists
#
# Config (buckets + distribution IDs) is read from a gitignored .deploy.env
# file. Copy .deploy.env.example to .deploy.env and fill it in.
#
# There is no build step — this repo is the static source Webflow loads.

set -euo pipefail

# --- Parse args ---------------------------------------------------------------
STAGE=""
case "${1:-}" in
  --stage) STAGE="stage" ;;
  --prod)  STAGE="prod" ;;
  --dev)   STAGE="dev" ;;
  *)
    echo "Usage: ./deploy.sh --stage | --prod | --dev"
    exit 1
    ;;
esac

# --- Load config --------------------------------------------------------------
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [[ ! -f "$SCRIPT_DIR/.deploy.env" ]]; then
  echo "Missing .deploy.env — copy .deploy.env.example to .deploy.env and fill it in."
  exit 1
fi
# shellcheck disable=SC1091
source "$SCRIPT_DIR/.deploy.env"

# Bucket region for the Webflow CDN (prod bucket is in us-east-1).
AWS_REGION="${AWS_REGION:-us-east-1}"

if [[ "$STAGE" == "prod" || "$STAGE" == "dev" ]]; then
  ENV_NAME="production"
  [[ "$STAGE" == "dev" ]] && ENV_NAME="dev"
  S3_BUCKET="${PROD_S3_BUCKET:-bcdc-webflow-cdn-prod}"
  DISTRIBUTION_ID="${PROD_CLOUDFRONT_DISTRIBUTION_ID:-}"
  CDN_BASE_URL="${PROD_CDN_BASE_URL:-https://cdn.bergendebate.com}"
else
  ENV_NAME="staging"
  S3_BUCKET="${STAGE_S3_BUCKET:-bcdc-webflow-cdn-stage}"
  DISTRIBUTION_ID="${STAGE_CLOUDFRONT_DISTRIBUTION_ID:-}"
  CDN_BASE_URL="${STAGE_CDN_BASE_URL:-https://cdn-dev.bergendebate.com}"
fi

if [[ -z "$DISTRIBUTION_ID" || "$DISTRIBUTION_ID" == EXXXXXXXXXXXXX || "$DISTRIBUTION_ID" == EYYYYYYYYYYYYY ]]; then
  echo "Missing CloudFront distribution ID for '$ENV_NAME' in .deploy.env."
  echo "Copy .deploy.env.example to .deploy.env and set STAGE_CLOUDFRONT_DISTRIBUTION_ID / PROD_CLOUDFRONT_DISTRIBUTION_ID."
  exit 1
fi

# Fail early if the target bucket is missing (staging may not exist yet).
if ! aws s3api head-bucket --bucket "$S3_BUCKET" --region "$AWS_REGION" 2>/dev/null; then
  echo "S3 bucket '$S3_BUCKET' was not found in $AWS_REGION."
  echo "Create the bucket (and CloudFront distribution) before deploying $ENV_NAME."
  exit 1
fi

# --- Confirm before touching production --------------------------------------
if [[ "$STAGE" == "prod" ]]; then
  read -r -p "You are about to deploy to PRODUCTION ($S3_BUCKET). Continue? [y/N] " reply
  [[ "$reply" =~ ^[Yy]$ ]] || { echo "Aborted."; exit 1; }
fi

echo "==> Deploying to $ENV_NAME (bucket: $S3_BUCKET, region: $AWS_REGION)"
cd "$SCRIPT_DIR"

# Test copies live under dev/ in the same bucket and never touch the root files
if [[ "$STAGE" == "dev" ]]; then
  compgen -G "dev/*.js" > /dev/null || { echo "No dev/*.js files to deploy."; exit 1; }
  aws s3 sync dev/ "s3://${S3_BUCKET}/dev/" \
    --region "$AWS_REGION" \
    --exclude "*" \
    --include "*.js" \
    --exclude "*_selftest.js" \
    --content-type "application/javascript; charset=utf-8" \
    --cache-control "public, max-age=60, must-revalidate"
  aws cloudfront create-invalidation \
    --distribution-id "$DISTRIBUTION_ID" \
    --paths "/dev/*" \
    --query "Invalidation.Id" \
    --output text
  echo "==> Done. Example: ${CDN_BASE_URL}/dev/bdc-auth.js"
  exit 0
fi

# Path filters applied after each --include.
PATH_EXCLUDES=(
  --exclude "archive/*"
  --exclude "dev/*"
  --exclude ".git/*"
  --exclude ".docs/*"
  --exclude "docs/*"
  --exclude ".DS_Store"
  --exclude "deploy.sh"
  --exclude ".deploy.env"
  --exclude ".deploy.env.example"
  --exclude "README.md"
  --exclude ".gitignore"
  --exclude "*_selftest.js"
)

# Sync one content type at a time so Content-Type / Cache-Control are correct.
# Do not pass --delete here: a CSS-only sync would wipe the JS objects already uploaded.
# Short browser cache so unfingerprinted Webflow URLs pick up changes quickly.
# CloudFront invalidation below clears the CDN edge cache after upload.
sync_assets() {
  local include_glob="$1"
  local content_type="$2"
  local cache_control="$3"

  aws s3 sync . "s3://${S3_BUCKET}/" \
    --region "$AWS_REGION" \
    --exclude "*" \
    --include "$include_glob" \
    "${PATH_EXCLUDES[@]}" \
    --content-type "$content_type" \
    --cache-control "$cache_control"
}

# Local publish list: root JS/CSS/images, minus selftests and deploy files.
local_publish_files() {
  local file
  for file in *.js *.css *.png *.gif *.svg; do
    [[ -e "$file" ]] || continue
    case "$file" in
      *_selftest.js|deploy.sh) continue ;;
    esac
    printf '%s\n' "$file"
  done
}

# Drop bucket keys that are no longer in the publish list.
delete_removed_assets() {
  local remote
  local_publish_files | sort > /tmp/bcdc-cdn-local-files.txt
  aws s3api list-objects-v2 \
    --bucket "$S3_BUCKET" \
    --region "$AWS_REGION" \
    --query "Contents[].Key" \
    --output text | tr '\t' '\n' | sed '/^None$/d;/^$/d' | sort > /tmp/bcdc-cdn-remote-files.txt

  while IFS= read -r remote; do
    [[ -z "$remote" ]] && continue
    # Leave test copies published by --dev in place
    [[ "$remote" == dev/* ]] && continue
    if ! grep -Fxq "$remote" /tmp/bcdc-cdn-local-files.txt; then
      echo "Deleting removed object: $remote"
      aws s3 rm "s3://${S3_BUCKET}/${remote}" --region "$AWS_REGION"
    fi
  done < /tmp/bcdc-cdn-remote-files.txt
}

# --- Upload -------------------------------------------------------------------
echo "==> Syncing JavaScript..."
sync_assets "*.js" \
  "application/javascript; charset=utf-8" \
  "public, max-age=60, must-revalidate"

echo "==> Syncing CSS..."
sync_assets "*.css" \
  "text/css; charset=utf-8" \
  "public, max-age=60, must-revalidate"

echo "==> Syncing PNG images..."
sync_assets "*.png" \
  "image/png" \
  "public, max-age=300, must-revalidate"

echo "==> Syncing GIF images..."
sync_assets "*.gif" \
  "image/gif" \
  "public, max-age=300, must-revalidate"

echo "==> Syncing SVG images..."
sync_assets "*.svg" \
  "image/svg+xml" \
  "public, max-age=300, must-revalidate"

echo "==> Removing bucket files that are no longer published..."
delete_removed_assets

# --- Invalidate ---------------------------------------------------------------
echo "==> Invalidating CloudFront ($DISTRIBUTION_ID)..."
aws cloudfront create-invalidation \
  --distribution-id "$DISTRIBUTION_ID" \
  --paths "/*" \
  --query "Invalidation.Id" \
  --output text

echo "==> Done. Deployed to $ENV_NAME."
echo "    Example: ${CDN_BASE_URL}/bdc-auth.js"
