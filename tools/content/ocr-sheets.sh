#!/bin/bash
# OCR the scanned sheets in <dir>/sources (text layer under 2500 chars): first 4 pages at 200 dpi into <dir>/ocr,
# the OCR text appended to <slug>.txt after a "TEXT BELOW" line (anything after an earlier such line is replaced).
dir="$1"; ocr="$(dirname "$0")/bin/ocr"; mkdir -p "$dir/ocr"
for pdf in "$dir"/sources/*.pdf; do
  slug=$(basename "$pdf" .pdf); txt="$dir/sources/$slug.txt"
  base=$(sed '/^TEXT BELOW: OCR/,$d' "$txt")
  [ "$(printf '%s' "$base" | wc -c)" -ge 2500 ] && continue
  pages=$(pdfinfo "$pdf" 2>/dev/null | awk '/^Pages/{print $2}'); last=$(( pages < 4 ? pages : 4 ))
  ls "$dir/ocr/$slug-200-"*.png >/dev/null 2>&1 || pdftoppm -r 200 -f 1 -l "$last" -png "$pdf" "$dir/ocr/$slug-200"
  lang="en-US"; case "$slug" in 6n1p*|6c33c*|6c45p*|6n6p*|6n13s*|6c41c*|6s*-*ru*) lang="ru-RU,en-US";; esac
  imgs=(); for p in $(seq 1 "$last"); do f=$(ls "$dir/ocr/$slug-200-"*"$p.png" 2>/dev/null | grep -E -- "-0*$p\.png$" | head -1); [ -n "$f" ] && imgs+=("$f"); done
  { printf '%s\n\n' "$base"; echo "TEXT BELOW: OCR by macOS Vision from 200 dpi images of pages 1-$last (ocr/$slug-200-<page>.png); check doubtful numbers against those images."; "$ocr" --lang="$lang" "${imgs[@]}"; } > "$txt.new" && mv "$txt.new" "$txt"
  printf '%-15s pages=%-3s ocr=%-2s images=%-2s chars=%s\n' "$slug" "$pages" "$last" "${#imgs[@]}" "$(wc -c <"$txt")"
done
