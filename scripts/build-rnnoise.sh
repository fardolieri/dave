#!/bin/sh
# Builds RNNoise with its "little" model as two standalone wasm modules with SIMD, in src/client/rnnoise/:
#   rnnoise-little.wasm  Full (ticket 26): the network on the float copies of its weights ("debug float")
#   rnnoise-int8.wasm    Light (ticket 106): the same network on its 8-bit weights, as upstream's own build runs it
#                        (its configure sets DISABLE_DEBUG_FLOAT); 1.6 MB instead of 5.7, the same work a frame
# The output is committed, so neither CI nor a deploy needs emscripten; run this only to change the builds. With the
# pinned emcc on the PATH (emsdk, version as IMAGE's tag) it builds right here; otherwise in emscripten's image, with
# podman or docker. Needs network for the source and the models (about 60 MB).
#
# SIMD comes from RNNoise's own x86 AVX code path, which emscripten translates to 128-bit wasm SIMD. Measured in the
# noise spike (branch prototype/noise-spike): about 4x faster than @shiguredo/rnnoise-wasm with the full model; -mavx2
# and -mrelaxed-simd were no faster, plain -msse4.1 does not compile (vec_avx.h needs __m256i). Its NEON path, built
# the same way, is the fastest on ARM (0.21 ms a frame with 8-bit weights against 0.24) and slower on x86, but its output
# strays from this one's: its gate agrees on 93 percent of frames (ticket 106, scripts/rnnoise-bench/). The default 64 KB stack
# overflows inside RNNoise, hence 1 MB.
set -e
ROOT=$(cd "$(dirname "$0")/.." && pwd)
OUT="$ROOT/src/client/rnnoise"
WORK=${WORK:-$HOME/.cache/dave-rnnoise-build} # some 300 MB: not in a /tmp that lives in memory
COMMIT=70f1d256acd4b34a572f999a05c87bf00b67730d # xiph/rnnoise main, 2025-02-22; its model_version pins the weights
IMAGE=docker.io/emscripten/emsdk:6.0.10 # with emcc on the PATH, the same version: `emsdk install 6.0.10`

mkdir -p "$WORK" "$OUT"
[ -d "$WORK/rnnoise" ] || git clone -q https://github.com/xiph/rnnoise.git "$WORK/rnnoise"
git -C "$WORK/rnnoise" checkout -q "$COMMIT"
(cd "$WORK/rnnoise" && { [ -f src/rnnoise_data_little.c ] || sh download_model.sh >/dev/null; })

cat > "$WORK/inner.sh" <<'EOF'
set -e
SRC=$1 OUT=$2
# The sources include rnnoise_data.h by name; the little model has a header of its own, so build in a copy where it takes that name.
L=$(dirname "$SRC")/little
rm -rf "$L" && cp -r "$SRC" "$L" && cd "$L" && cp src/rnnoise_data_little.h src/rnnoise_data.h
build() {
  out=$1; shift
  emcc -O3 -DNDEBUG -Iinclude -Isrc -msimd128 -mavx "$@" \
    -sSTANDALONE_WASM --no-entry -sALLOW_MEMORY_GROWTH=1 -sMALLOC=emmalloc -sSTACK_SIZE=1048576 \
    -sEXPORTED_FUNCTIONS=_rnnoise_create,_rnnoise_destroy,_rnnoise_process_frame,_malloc,_free \
    src/denoise.c src/rnn.c src/pitch.c src/kiss_fft.c src/celt_lpc.c src/nnet.c src/nnet_default.c \
    src/parse_lpcnet_weights.c src/rnnoise_tables.c src/rnnoise_data_little.c \
    -o "$OUT/$out" 2>/dev/null
}
build rnnoise-little.wasm
build rnnoise-int8.wasm -DDISABLE_DEBUG_FLOAT
EOF
# Another emscripten builds other bytes, Full's included: only the pinned one builds here.
if command -v emcc >/dev/null && emcc --version | head -1 | grep -q " ${IMAGE##*:} "; then
  sh "$WORK/inner.sh" "$WORK/rnnoise" "$OUT"
else
  ENGINE=$(command -v podman || command -v docker) || { echo "needs emcc ${IMAGE##*:} on the PATH, or podman or docker" >&2; exit 1; }
  "$ENGINE" run --rm -v "$WORK:/work:Z" -v "$OUT:/out:Z" "$IMAGE" sh /work/inner.sh /work/rnnoise /out
fi
cp "$WORK/rnnoise/COPYING" "$OUT/COPYING"
ls -la "$OUT"
