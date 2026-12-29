#!/usr/bin/env bash
set -euo pipefail

: "${WUD_WEBHOOK_URL:?WUD_WEBHOOK_URL is required}"
: "${WUD_API_TOKEN:?WUD_API_TOKEN is required}"
: "${CF_ACCESS_CLIENT_ID:?CF_ACCESS_CLIENT_ID is required}"
: "${CF_ACCESS_CLIENT_SECRET:?CF_ACCESS_CLIENT_SECRET is required}"
: "${IMAGE_NAME:?IMAGE_NAME is required}"

if [[ "$WUD_WEBHOOK_URL" != https://*/api/containers/watch ]]; then
  echo 'WUD_WEBHOOK_URL must end with /api/containers/watch' >&2
  exit 1
fi

containers_url=${WUD_WEBHOOK_URL%/watch}
response=$(mktemp)
trap 'rm -f "$response"' EXIT

wud_request() {
  local status
  status=$(curl --fail --silent --show-error --output "$response" \
    --proto '=https' --connect-timeout 10 --max-time 120 \
    --request "$1" --header "Authorization: Bearer $WUD_API_TOKEN" \
    --header "CF-Access-Client-Id: $CF_ACCESS_CLIENT_ID" \
    --header "CF-Access-Client-Secret: $CF_ACCESS_CLIENT_SECRET" \
    --write-out '%{http_code}' -- "$2")
  if [[ "$status" != 2?? ]]; then
    echo "Unexpected WUD response: HTTP $status" >&2
    return 1
  fi
}

wud_request GET "$containers_url"
container_ids=$(jq -r --arg image "$IMAGE_NAME" '
  .[] | select(.image.name == ($image | ascii_downcase)
    and (.image.registry.name // "" | startswith("ghcr.")))
  | .id | select(type == "string" and length > 0) | @uri
' "$response")

if [[ -z "$container_ids" ]]; then
  echo "No WUD containers found for $IMAGE_NAME" >&2
  exit 1
fi

while IFS= read -r container_id; do
  wud_request POST "$containers_url/$container_id/watch"
  echo "Requested WUD update check for $IMAGE_NAME"
done <<< "$container_ids"
