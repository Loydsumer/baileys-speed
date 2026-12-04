#!/bin/sh
set -eu
pbjs -t static-module -w commonjs -o ./WAProto/index.js ./WAProto/WAProto.proto
pbts -o ./WAProto/index.d.ts ./WAProto/index.js
