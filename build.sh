#!/bin/bash
# src/ の4ファイルを1枚の index.html にまとめる（公開ページはこの1ファイル）
set -e
cd "$(dirname "$0")"
{ cat src/head.html src/shaders.html; echo "<script>"; grep -v "typeof module" src/hydro.js; cat src/main.js; echo "</script>"; echo "</body>"; echo "</html>"; } > index.html
echo "index.html: $(wc -c < index.html) bytes"
