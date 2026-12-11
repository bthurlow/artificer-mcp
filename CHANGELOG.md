# Changelog

## [0.17.0](https://github.com/bthurlow/artificer-mcp/compare/v0.16.0...v0.17.0) (2026-12-11)


### Features

* **image:** masked edits keep everything outside the mask exactly (mask_composite, on by default) ([#131](https://github.com/bthurlow/artificer-mcp/issues/131)) ([8977a46](https://github.com/bthurlow/artificer-mcp/commit/8977a464d1f3f055d520275a5924f4879fa245a8))
* **image:** masked edits on Nano Banana 3 (mask tags reference_images[0] as the base image) ([#129](https://github.com/bthurlow/artificer-mcp/issues/129)) ([ab5c895](https://github.com/bthurlow/artificer-mcp/commit/ab5c8950d6fedb247662de61c95fdf4f83c3a513))
* **image:** Nano Banana 3 is the default; thinking_level, transparent background, upscale and 8K ([#126](https://github.com/bthurlow/artificer-mcp/issues/126)) ([fa0c217](https://github.com/bthurlow/artificer-mcp/commit/fa0c217550e62743e09467b4dc6e9b30e8df6bd1))


### Bug Fixes

* **image:** keep a paid Nano Banana image when the format conversion fails; 300 s for 8K conversions ([#128](https://github.com/bthurlow/artificer-mcp/issues/128)) ([223ce3e](https://github.com/bthurlow/artificer-mcp/commit/223ce3efecbc3ec48630f6bf469b8fdd6c11c902))

## [0.16.0](https://github.com/bthurlow/artificer-mcp/compare/v0.15.0...v0.16.0) (2026-12-06)


### ⚠ BREAKING CHANGES

* **catalog:** drop fal routes fal has scheduled to retire; Mirelo SFX 2.0 and ElevenLabs SFX v3 replace their predecessors ([#99](https://github.com/bthurlow/artificer-mcp/issues/99))
* **catalog:** drop fal routes fal marks deprecated or retired; remove 8 empty guides ([#94](https://github.com/bthurlow/artificer-mcp/issues/94))
* **catalog:** retire 22 dead fal route(s) + spec drift sync ([#91](https://github.com/bthurlow/artificer-mcp/issues/91))

### Features

* **catalog:** fal model check files issues to the "fal catalog upkeep" milestone; README covers the fal MCP ([#101](https://github.com/bthurlow/artificer-mcp/issues/101)) ([59ae811](https://github.com/bthurlow/artificer-mcp/commit/59ae8119429741e76b824ac6e9fa4d50fbc3b76f))
* **catalog:** read fal's live model catalog; add fal_model_info; remove spec snapshots ([#96](https://github.com/bthurlow/artificer-mcp/issues/96)) ([385edd4](https://github.com/bthurlow/artificer-mcp/commit/385edd4e3dbcfeff81847bdb000394b65c41bbf0))
* **guides:** every prompt guide ends with a live "Current models" section from fal ([#98](https://github.com/bthurlow/artificer-mcp/issues/98)) ([f31f1a0](https://github.com/bthurlow/artificer-mcp/commit/f31f1a01ab5dc03c3f8c32c903eeb77f1993ac0f))
* **video:** dissolve, dip, fades and tinted flash in video_assemble_edl ([#92](https://github.com/bthurlow/artificer-mcp/issues/92)) ([cb5269d](https://github.com/bthurlow/artificer-mcp/commit/cb5269d3f1d979aaeefda4dabf6f5661b54eeec0))


### Bug Fixes

* **catalog:** drop fal routes fal has scheduled to retire; Mirelo SFX 2.0 and ElevenLabs SFX v3 replace their predecessors ([#99](https://github.com/bthurlow/artificer-mcp/issues/99)) ([76bba10](https://github.com/bthurlow/artificer-mcp/commit/76bba100018183a2338ea87a65a16885cf2cdf79))
* **catalog:** drop fal routes fal marks deprecated or retired; remove 8 empty guides ([#94](https://github.com/bthurlow/artificer-mcp/issues/94)) ([886ad81](https://github.com/bthurlow/artificer-mcp/commit/886ad811859bfbb12caae534da42b00f5e571fe9))
* **catalog:** retire 22 dead fal route(s) + spec drift sync ([#91](https://github.com/bthurlow/artificer-mcp/issues/91)) ([a8eafe1](https://github.com/bthurlow/artificer-mcp/commit/a8eafe11c4f3232f7732c5a531ef238744df2fbe))
* **video:** EDL dips and fades land on their frames at 30 fps; no extra frame ([#97](https://github.com/bthurlow/artificer-mcp/issues/97)) ([83dc544](https://github.com/bthurlow/artificer-mcp/commit/83dc5449823028336f4ba087a80905f2dd10f952))

## [0.15.0](https://github.com/bthurlow/artificer-mcp/compare/v0.14.0...v0.15.0) (2026-11-12)


### ⚠ BREAKING CHANGES

* **catalog:** the 16 catalog slugs above and the nvidia_cosmos_prompt_guide tool are removed. See UPGRADING.md (0.14.x -> 0.15.0) for replacements.
* **catalog:** the 9 catalog slugs above and the cogvideox_prompt_guide and magi_prompt_guide tools are removed. See UPGRADING.md (0.14.x -> 0.15.0) for replacements.
* Node.js 24 or newer is required (was 22).
* **generation:** gemini_generate_video needs Vertex AI (GOOGLE_CLOUD_PROJECT + Application Default Credentials); GOOGLE_API_KEY alone no longer works for it (Google shut Veo down on the Gemini API). Its default model is veo-3.1-generate-001; an ARTIFICER_VEO_MODEL pinned to a Gemini API id must move to a Vertex id. See UPGRADING.md.
* **generation:** gemini_generate_image, gemini_edit_image, gemini_upscale_image and gemini_image_prompt_guide are removed, and ARTIFICER_IMAGEN_MODEL, ARTIFICER_IMAGEN_EDIT_MODEL and ARTIFICER_IMAGEN_UPSCALE_MODEL are no longer read. Use gemini_nanobanana_generate_image (with reference_images for edits) or a fal image.general / image.edit route, and a fal image.upscale route for upscaling. See UPGRADING.md.

### Features

* **audio:** audio_beat_grid, a beat grid with kick phase, downbeats and grid-to-attack offset ([#74](https://github.com/bthurlow/artificer-mcp/issues/74)) ([f718297](https://github.com/bthurlow/artificer-mcp/commit/f7182973cde7031863f8921322072d6047b47dad))
* **audio:** mvsep_separate_audio (one stem per singer of a duet) and audio_gate ([#78](https://github.com/bthurlow/artificer-mcp/issues/78)) ([c49743f](https://github.com/bthurlow/artificer-mcp/commit/c49743f6bad4c042d9771937a757194d181776fe))
* **fal:** enforced timeout that cancels, request_id on submit, fal_fetch_result and fal_cancel ([#72](https://github.com/bthurlow/artificer-mcp/issues/72)) ([0453b34](https://github.com/bthurlow/artificer-mcp/commit/0453b3472a6c397519c29e6b2884ebde67eb6227))
* **generation:** @google/genai 3.2; gemini_generate_video (Veo) runs on Vertex AI ([#82](https://github.com/bthurlow/artificer-mcp/issues/82)) ([3aacc5d](https://github.com/bthurlow/artificer-mcp/commit/3aacc5d5bba5011bea082d9ad0bb94018f8bbb09))
* **generation:** remove the Imagen tools (Google shut Imagen down) ([#81](https://github.com/bthurlow/artificer-mcp/issues/81)) ([2585357](https://github.com/bthurlow/artificer-mcp/commit/2585357c779a81d0ecf3526ee42360943c8fe544))
* **video:** element overlays in video_assemble_edl (fire, smoke, raven: screen and luma mattes) ([#76](https://github.com/bthurlow/artificer-mcp/issues/76)) ([035089b](https://github.com/bthurlow/artificer-mcp/commit/035089b75c9c7a84984f5e0b0eda550a7a1a975d))
* **video:** sweep wipe in video_assemble_edl (a still crossing the frame, the next shot revealed behind it) ([#77](https://github.com/bthurlow/artificer-mcp/issues/77)) ([b8bbd97](https://github.com/bthurlow/artificer-mcp/commit/b8bbd974245d39c80e314b448149339886aa6d04))
* **video:** video_assemble_edl, beat-synced music-video assembly from an edit list; per-cut transitions ([#75](https://github.com/bthurlow/artificer-mcp/issues/75)) ([c116510](https://github.com/bthurlow/artificer-mcp/commit/c11651045746305a9fa12c37d62e6641b4f35ebe))


### Bug Fixes

* **catalog:** retire 16 more fal routes culled upstream; remove nvidia_cosmos_prompt_guide ([#90](https://github.com/bthurlow/artificer-mcp/issues/90)) ([9902682](https://github.com/bthurlow/artificer-mcp/commit/9902682daac558e103d2194cc3fc99431ef78b16))
* **catalog:** retire 9 fal routes culled upstream; remove cogvideox and magi prompt guides ([#89](https://github.com/bthurlow/artificer-mcp/issues/89)) ([2f7d1cb](https://github.com/bthurlow/artificer-mcp/commit/2f7d1cbcf98893825a864360245cea6ea718ee50))
* **speech:** default TTS to gemini-3.8-flash-tts (gemini-2.5-flash-preview-tts shuts down 2026-11-17) ([#80](https://github.com/bthurlow/artificer-mcp/issues/80)) ([5c7ec49](https://github.com/bthurlow/artificer-mcp/commit/5c7ec49dfea53dc48ab68f633840d6fb158ece29))


### Build System

* require Node.js 24; CI and releases on Node 26 (Active LTS) ([#83](https://github.com/bthurlow/artificer-mcp/issues/83)) ([4916264](https://github.com/bthurlow/artificer-mcp/commit/491626474d4b01dc7f952eeba87de70be1e741cb))

## [0.14.0](https://github.com/bthurlow/artificer-mcp/compare/v0.13.0...v0.14.0) (2026-11-06)


### ⚠ BREAKING CHANGES

* **catalog:** the 16 catalog slugs above and the mochi_prompt_guide tool are removed. See UPGRADING.md (0.13.x -> 0.14.0) for replacements.

### Features

* **omni:** gemini-omni-1.2-flash default, with resolution, first/last frame, and video edit/extend ([#68](https://github.com/bthurlow/artificer-mcp/issues/68)) ([8edc486](https://github.com/bthurlow/artificer-mcp/commit/8edc486d0029e943fe3e7e02f7a464b47cd59875))


### Bug Fixes

* **catalog:** retire 16 fal routes culled upstream, and mochi_prompt_guide ([#67](https://github.com/bthurlow/artificer-mcp/issues/67)) ([1da6d8e](https://github.com/bthurlow/artificer-mcp/commit/1da6d8e4297ee75aeb1e9f4831f2f008b47ed489))
* **ci:** keep the drift PR body under GitHub's limit, and scale the retire cap ([#66](https://github.com/bthurlow/artificer-mcp/issues/66)) ([02de5b2](https://github.com/bthurlow/artificer-mcp/commit/02de5b2ae3b547b2e745ff4d8e8646a6e00bab7f))

## [0.13.0](https://github.com/bthurlow/artificer-mcp/compare/v0.12.0...v0.13.0) (2026-10-19)


### ⚠ BREAKING CHANGES

* **catalog:** the sora-2-* catalog slugs and the sora_video_prompt_guide tool are removed. See UPGRADING.md (0.12.x -> 0.13.0) for replacements.

### Features

* **ci:** drift cron retires routes that 404 on both fal surfaces ([#64](https://github.com/bthurlow/artificer-mcp/issues/64)) ([49f4695](https://github.com/bthurlow/artificer-mcp/commit/49f4695bb251db5b686c38187a28c88479f90abb))


### Bug Fixes

* **catalog:** retire the 4 dead Sora 2 routes and sora_video_prompt_guide ([#63](https://github.com/bthurlow/artificer-mcp/issues/63)) ([f38d75a](https://github.com/bthurlow/artificer-mcp/commit/f38d75a935eccc3718e449919f1240a166818f60))

## [0.12.0](https://github.com/bthurlow/artificer-mcp/compare/v0.11.0...v0.12.0) (2026-10-16)


### Features

* align_text_to_audio forced alignment, with LRC/SRT output (TODO [#7](https://github.com/bthurlow/artificer-mcp/issues/7)) ([#57](https://github.com/bthurlow/artificer-mcp/issues/57)) ([f3835bf](https://github.com/bthurlow/artificer-mcp/commit/f3835bfa88f641b070f128c4774088f4a648f75a))
* **fal:** fal_generate_image + image catalog (t2i, edit, upscale, cutout) ([#56](https://github.com/bthurlow/artificer-mcp/issues/56)) ([969532c](https://github.com/bthurlow/artificer-mcp/commit/969532c719ef6ab1a92196eb226430b9dbafe210))
* **fal:** stem separation + audio catalog refresh (music, SFX, TTS, dialogue, ASR) ([#54](https://github.com/bthurlow/artificer-mcp/issues/54)) ([abb4ed6](https://github.com/bthurlow/artificer-mcp/commit/abb4ed6a1bbe354b5565be4f8eac012996961e3f))
* **fal:** video-to-video input + video catalog refresh (upscale, edit, lip-sync, new flagships) ([#55](https://github.com/bthurlow/artificer-mcp/issues/55)) ([4e10709](https://github.com/bthurlow/artificer-mcp/commit/4e10709630097d251fe967d9347120f56478cb81))
* **video:** add video_make_loop for seamless loops and seam checks ([#51](https://github.com/bthurlow/artificer-mcp/issues/51)) ([f80747c](https://github.com/bthurlow/artificer-mcp/commit/f80747c424e2a2e88742663cf35444642d1c0a70))


### Bug Fixes

* **nanobanana:** write the format the extension promises, and add image_size ([#53](https://github.com/bthurlow/artificer-mcp/issues/53)) ([19d985f](https://github.com/bthurlow/artificer-mcp/commit/19d985fa3536102cb6df4a68cc6a5c1959d2fe49))
* **omni:** default to gemini-omni-1.1-flash before the preview's 2026-10-22 deprecation ([#59](https://github.com/bthurlow/artificer-mcp/issues/59)) ([b27b4b7](https://github.com/bthurlow/artificer-mcp/commit/b27b4b7d57e0a6c168412f63ffd508b0cd1d0cd0))

## [0.11.0](https://github.com/bthurlow/artificer-mcp/compare/v0.10.1...v0.11.0) (2026-09-24)


### ⚠ BREAKING CHANGES

* **catalog:** the hunyuan-video-lora-t2v, sana-video-t2v and lyra-2-zoom-i2v catalog slugs and the sana_prompt_guide tool are removed. See UPGRADING.md (0.10.x -> 0.11.0) for replacements.

### Bug Fixes

* **catalog:** retire 3 dead fal routes, and open a fresh drift PR once the last one merged ([#46](https://github.com/bthurlow/artificer-mcp/issues/46)) ([5f75a10](https://github.com/bthurlow/artificer-mcp/commit/5f75a10e01a386bbe626060248e59269bdc47f37))
* **catalog:** stable input-key order, and report schema drift the cron missed ([#42](https://github.com/bthurlow/artificer-mcp/issues/42)) ([9cc520f](https://github.com/bthurlow/artificer-mcp/commit/9cc520faad0b1a78642daee518428737fbc7c510))
* **ci:** run release-please in manifest mode so bump-minor-pre-major applies ([#48](https://github.com/bthurlow/artificer-mcp/issues/48)) ([1e79836](https://github.com/bthurlow/artificer-mcp/commit/1e798361d1e25668fd35db631ad150aebb4e9281))

## [0.10.1](https://github.com/bthurlow/artificer-mcp/compare/v0.10.0...v0.10.1) (2026-08-16)


### Bug Fixes

* **omni:** send the Gemini Files API key when downloading the result ([#39](https://github.com/bthurlow/artificer-mcp/issues/39)) ([bd29bba](https://github.com/bthurlow/artificer-mcp/commit/bd29bba9842578b3392318e2c014fbae6c9d8bdc))

## [0.10.0](https://github.com/bthurlow/artificer-mcp/compare/v0.9.1...v0.10.0) (2026-08-15)


### Features

* fal multi-provider implementation, model catalog, and model freshness pass ([#26](https://github.com/bthurlow/artificer-mcp/issues/26)) ([32740fe](https://github.com/bthurlow/artificer-mcp/commit/32740fefbee703a4a6ece517cc81c597c5182d67))
* **fal:** warn when extra_params keys the model does not accept ([#34](https://github.com/bthurlow/artificer-mcp/issues/34)) ([f9a3198](https://github.com/bthurlow/artificer-mcp/commit/f9a3198ba1e204a77b32bb31eac766702037d709))
* MiniMax H3 + Gemini Omni Flash video routes (unblocks the music-video pilot) ([#29](https://github.com/bthurlow/artificer-mcp/issues/29)) ([5c9ce54](https://github.com/bthurlow/artificer-mcp/commit/5c9ce54d2ca7832f8cf9a0b69ff85676830c2148))


### Bug Fixes

* **brand:** broaden nested brand spec and seal it, with actionable errors ([#33](https://github.com/bthurlow/artificer-mcp/issues/33)) ([c01c416](https://github.com/bthurlow/artificer-mcp/commit/c01c41636a7b3415e656e87345a34c02dc24a729))
* **compositing:** composite desaturation, plus extend-canvas and flood-fill background removal ([#28](https://github.com/bthurlow/artificer-mcp/issues/28)) ([4d610a0](https://github.com/bthurlow/artificer-mcp/commit/4d610a0acf02f3d93c477b48fc94c08a41583de6))
* **omni:** Gemini Omni Flash DOES generate native audio ([#37](https://github.com/bthurlow/artificer-mcp/issues/37)) ([44c04dc](https://github.com/bthurlow/artificer-mcp/commit/44c04dc4f4796d54f5d8c62f8b0f017133d281a6))

## [0.9.1](https://github.com/bthurlow/artificer-mcp/compare/v0.9.0...v0.9.1) (2026-04-22)


### Bug Fixes

* failing  format  check  on ci ([5b0b761](https://github.com/bthurlow/artificer-mcp/commit/5b0b761356ccdb4f3537f0b1f2c239f76282ff9a))
* replace non-null assertions with nullish coalescing to satisfy eslint ([79c6174](https://github.com/bthurlow/artificer-mcp/commit/79c6174d5522048b07cf33b60b5b27238d0ce340))
* route all input and output params through storage abstraction for remote URI support ([bc986da](https://github.com/bthurlow/artificer-mcp/commit/bc986daa8053b966b28edcf682614401bb36e96c))

## [0.9.0](https://github.com/bthurlow/artificer-mcp/compare/v0.8.0...v0.9.0) (2026-04-18)


### Features

* brand spec, speech/music generation, carousel+reel+explainer workflows ([914b4eb](https://github.com/bthurlow/artificer-mcp/commit/914b4ebbce354db81b1fed2c52565835db51b629))
* **video:** add transition option to video_concatenate ([4d09c23](https://github.com/bthurlow/artificer-mcp/commit/4d09c23f9c19cdc01ba76779c871ec896325056b))


### Bug Fixes

* **audio:** preserve video stream and pick correct codec when output is a video container ([bf8600d](https://github.com/bthurlow/artificer-mcp/commit/bf8600de6e1b5e6fa8bf12ca4f61ae813a0517fe))
* **generation:** route image + video writes through storage providers ([b74888c](https://github.com/bthurlow/artificer-mcp/commit/b74888c913fc20af5f37a0fee1c3ea4d3a12d785))
* **video:** force yuv420p pixel format on xfade-encoded output ([650c74e](https://github.com/bthurlow/artificer-mcp/commit/650c74e65cdfdf932b1dc2e998d6986645dc9065))

## [0.8.0](https://github.com/bthurlow/artificer-mcp/compare/v0.7.4...v0.8.0) (2026-04-17)


### Features

* **generation:** env-var model overrides and nano-banana tool ([3cda5fa](https://github.com/bthurlow/artificer-mcp/commit/3cda5fa4ef2c54812b6df06527f61c29dd8ba60f))
* **guides:** add gemini_nanobanana_prompt_guide ([c3d25b0](https://github.com/bthurlow/artificer-mcp/commit/c3d25b0bc09be38f0ace2d10b9f102cb7febefd4))


### Bug Fixes

* **generation:** authenticate Gemini Files API downloads with x-goog-api-key ([2fc9b24](https://github.com/bthurlow/artificer-mcp/commit/2fc9b24749212b4d9dee29f5b62355691f073f67))
* **generation:** omit config fields Gemini Dev API rejects by default ([46cfb49](https://github.com/bthurlow/artificer-mcp/commit/46cfb491af31f34f8b7bbfc04d99130b04a7530b))
* **generation:** omit enhance_prompt when false to satisfy Gemini API ([bba9887](https://github.com/bthurlow/artificer-mcp/commit/bba988757ce62ca21d0d4076824e3dc47b30505e))

## [0.7.4](https://github.com/bthurlow/artificer-mcp/compare/v0.7.3...v0.7.4) (2026-04-16)


### Bug Fixes

* **ci:** use Node 24 for publish (ships npm 11.x with OIDC support) ([ff143a5](https://github.com/bthurlow/artificer-mcp/commit/ff143a5cd0621e2b8b92bc393bd5082ff45f21e9))

## [0.7.3](https://github.com/bthurlow/artificer-mcp/compare/v0.7.2...v0.7.3) (2026-04-16)


### Bug Fixes

* **ci:** upgrade npm to ^11 for OIDC trusted publishing + enable npx install ([7cd7752](https://github.com/bthurlow/artificer-mcp/commit/7cd7752c21e4565e62e4e397b4e83a717ea13634))

## [0.7.2](https://github.com/bthurlow/artificer-mcp/compare/v0.7.1...v0.7.2) (2026-04-16)


### Bug Fixes

* **ci:** remove registry-url from setup-node for OIDC publishing ([e743bbd](https://github.com/bthurlow/artificer-mcp/commit/e743bbd1af3b6fc5ba55076307fa09bfc5d2ebc3))
* **publish:** apply npm pkg fix to bin path (remove leading ./) ([161b93e](https://github.com/bthurlow/artificer-mcp/commit/161b93e73e357696d1ace94768caf6b8e1eced58))

## [0.7.1](https://github.com/bthurlow/artificer-mcp/compare/v0.7.0...v0.7.1) (2026-04-16)


### Bug Fixes

* **ci:** clear NODE_AUTH_TOKEN for OIDC trusted publishing ([71edc10](https://github.com/bthurlow/artificer-mcp/commit/71edc10b7ed92bc505a405a854b140ee37aedbdf))
* **publish:** add files field to package.json to ship only dist + docs ([b4433aa](https://github.com/bthurlow/artificer-mcp/commit/b4433aad78173eb47d42fbdaa323b5031cefe944))

## [0.7.0](https://github.com/bthurlow/artificer-mcp/compare/v0.6.0...v0.7.0) (2026-04-16)


### Features

* **generation:** add AI generation tools + prompt guides (Imagen + Veo) ([7c09fa0](https://github.com/bthurlow/artificer-mcp/commit/7c09fa08624b37e450ee6edb8cf3fbd6f506cfda))
* **workflows:** add 4 opinionated workflow tools (brand pack, carousel, talking head, ads) ([daac3b4](https://github.com/bthurlow/artificer-mcp/commit/daac3b43e975ea107fa9c117093e35e310edd9e2))


### Bug Fixes

* **ci:** run CI on release-please branches ([25f1bb4](https://github.com/bthurlow/artificer-mcp/commit/25f1bb458f4e9c223651cd81cf9cf9b31566abb8))


### Reverts

* undo CI branch pattern change (GITHUB_TOKEN can't trigger workflows) ([80c0071](https://github.com/bthurlow/artificer-mcp/commit/80c007139cbe5c7ae7b4cfe36a7df53438f78c71))
