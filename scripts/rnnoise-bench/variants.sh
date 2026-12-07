#!/bin/sh
# Builds RNNoise-little as scripts/build-rnnoise.sh does, in variants, to compare their speed and output
# (scripts/rnnoise-bench/bench.mjs, .github/workflows/rnnoise-bench.yml). Needs emcc on the PATH (the emsdk image, or
# emsdk installed) and a checkout of xiph/rnnoise at build-rnnoise.sh's commit with its models downloaded, in $1.
# Writes $2/<variant>.wasm.
#   avx:     RNNoise's x86 AVX code, which emscripten turns into 128-bit wasm SIMD (what ships, ticket 26)
#   neon:    its ARM NEON code, which emscripten turns into wasm SIMD too
#   generic: its plain C, which the compiler may vectorise itself (-msimd128)
#   scalar:  its plain C, no SIMD at all (a browser without wasm SIMD)
#   -float:  the network on the float copies of its weights ("debug float", which upstream's configure turns off)
#   -int8:   the network on its 8-bit weights, as upstream builds it (DISABLE_DEBUG_FLOAT)
set -e
SRC=$1
OUT=$2
mkdir -p "$OUT"
OUT=$(cd "$OUT" && pwd)
rm -rf /tmp/rnnoise-variants && cp -r "$SRC" /tmp/rnnoise-variants && cd /tmp/rnnoise-variants
cp src/rnnoise_data_little.h src/rnnoise_data.h
build() {
  name=$1; shift
  emcc -O3 -DNDEBUG -Iinclude -Isrc "$@" \
    -sSTANDALONE_WASM --no-entry -sALLOW_MEMORY_GROWTH=1 -sMALLOC=emmalloc -sSTACK_SIZE=1048576 \
    -sEXPORTED_FUNCTIONS=_rnnoise_create,_rnnoise_destroy,_rnnoise_process_frame,_malloc,_free \
    src/denoise.c src/rnn.c src/pitch.c src/kiss_fft.c src/celt_lpc.c src/nnet.c src/nnet_default.c \
    src/parse_lpcnet_weights.c src/rnnoise_tables.c src/rnnoise_data_little.c \
    -o "$OUT/$name.wasm" 2>/tmp/rnnoise-variants/build.log || { tail -20 /tmp/rnnoise-variants/build.log; exit 1; }
  echo "$name $(wc -c < "$OUT/$name.wasm")"
}
build avx-float -msimd128 -mavx
build avx-int8 -msimd128 -mavx -DDISABLE_DEBUG_FLOAT
build neon-float -msimd128 -mfpu=neon
build neon-int8 -msimd128 -mfpu=neon -DDISABLE_DEBUG_FLOAT
build generic-float -msimd128
build generic-int8 -msimd128 -DDISABLE_DEBUG_FLOAT
build scalar-float
build scalar-int8 -DDISABLE_DEBUG_FLOAT
