#!/bin/sh
set -eu

escape_sed_replacement() {
  printf '%s' "$1" | sed -e 's/[\\/&|]/\\&/g'
}

escape_js_double_quoted_string() {
  printf '%s' "$1" | tr -d '\r\n' | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g'
}

OSM_API_KEY_ESCAPED="$(escape_sed_replacement "${OSM_API_KEY:-}")"
TILE_RATE_ESCAPED="$(escape_sed_replacement "${TILE_RATE:-100r/s}")"
TILE_BURST_ESCAPED="$(escape_sed_replacement "${TILE_BURST:-200}")"

mkdir -p /etc/nginx/conf.d /etc/nginx/templates

write_cors_map_conf() {
  cors_allow_origins="${CORS_ALLOW_ORIGINS:-*}"
  cors_allow_origins="$(printf '%s' "$cors_allow_origins" | tr '\n' ' ' | sed -e 's/[[:space:]]\+$//')"

  {
    printf '%s\n' 'map $http_origin $cors_allow_origin {'
    if [ "$cors_allow_origins" = "*" ] || [ -z "$cors_allow_origins" ]; then
      printf '%s\n' '  default "*";'
    else
      printf '%s\n' '  default "";'
      old_ifs="$IFS"
      IFS=,
      for item in $cors_allow_origins; do
        origin="$(printf '%s' "$item" | sed -e 's/^[[:space:]]\+//' -e 's/[[:space:]]\+$//')"
        [ -z "$origin" ] && continue
        if [ "$(printf '%s' "$origin" | cut -c1)" = "~" ]; then
          printf '  %s $http_origin;\n' "$origin"
        elif printf '%s' "$origin" | grep -Eq '^https?://'; then
          escaped="$(printf '%s' "$origin" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g')"
          printf '  "%s" $http_origin;\n' "$escaped"
        else
          escaped_re="$(printf '%s' "$origin" | sed -e 's/[][(){}.+*?^$|\\]/\\&/g')"
          printf '  ~^https?://%s$ $http_origin;\n' "$escaped_re"
        fi
      done
      IFS="$old_ifs"
    fi
    printf '%s\n' '}'
  } > /etc/nginx/conf.d/00-cors-map.conf
}

write_cors_map_conf

sed \
  -e "s|__OSM_API_KEY__|${OSM_API_KEY_ESCAPED}|g" \
  -e "s|__TILE_RATE__|${TILE_RATE_ESCAPED}|g" \
  -e "s|__TILE_BURST__|${TILE_BURST_ESCAPED}|g" \
  /etc/nginx/templates/default.conf.template \
  > /etc/nginx/conf.d/default.conf

exec nginx -g 'daemon off;'
