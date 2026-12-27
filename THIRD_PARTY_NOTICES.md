# Third-party notices

## Desktop status window

The bundled Assistant and Virgil fonts are distributed under the SIL Open Font License 1.1. Copyright notices and the license text are in [build/status/FONT-LICENSE.txt](build/status/FONT-LICENSE.txt). Agent icons identify their respective products.

## Oh My Pi word predictor

Drawsy Companion integrates the open-source Oh My Pi Rust word predictor for optional local autocomplete in non-OMP harness sessions. The predictor is built from the [upstream crate at `e5aad2d`](https://github.com/can1357/oh-my-pi/tree/e5aad2d8d30f89590a32a4471abc35252e0aaada/crates/predict). Oh My Pi sessions use their installed harness's predictor for words already being typed. Drawsy's staged helper applies a patch that lets the upstream ranker also suggest a whole word after a space.

The upstream code is licensed under MIT.

- Copyright (c) 2025 Mario Zechner
- Copyright (c) 2025-2026 Can Bölük
- Copyright (c) 2026 Stencil Labs, Inc.

See the [upstream MIT license](https://github.com/can1357/oh-my-pi/blob/e5aad2d8d30f89590a32a4471abc35252e0aaada/LICENSE). Builds that include the predictor carry the full license as `LICENSE-OMP` beside the helper executable.

The embedded English frequency data comes from Peter Norvig's published counts, derived from the Google Web 1T corpus, and a system word list. The MIT notice covers the upstream code. Redistribution permission for the embedded data is tracked separately and has not been verified. [Upstream data build script](https://github.com/can1357/oh-my-pi/blob/e5aad2d8d30f89590a32a4471abc35252e0aaada/crates/predict/scripts/build-web-prior.ts) · [Norvig data provenance](https://www.norvig.com/ngrams/)
