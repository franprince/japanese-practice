## [3.28.1](https://github.com/franprince/nihongo-renshuu/compare/v3.28.0...v3.28.1) (2026-12-19)


### Bug Fixes

* **practice:** replace active question card with session summary on completion ([#270](https://github.com/franprince/nihongo-renshuu/issues/270)) ([d164eeb](https://github.com/franprince/nihongo-renshuu/commit/d164eebd0db65c3e2d513ea3d1feefa7425120de))


### Performance Improvements

* **analyzer:** lazy-load post-submission views, feature helpers, and glyph normalization ([#228](https://github.com/franprince/nihongo-renshuu/issues/228)) ([18b2d7a](https://github.com/franprince/nihongo-renshuu/commit/18b2d7aa6a1741b1dabdce08e448a934cb21cc6e))

# [3.28.0](https://github.com/franprince/nihongo-renshuu/compare/v3.27.0...v3.28.0) (2026-12-18)


### Bug Fixes

* **a11y:** route transient status messages through root useAnnounce ([0906060](https://github.com/franprince/nihongo-renshuu/commit/0906060d15c2359808da4209d02a46b9d2914b78))
* **a11y:** use solid semantic border tokens with static contrast guard ([a617743](https://github.com/franprince/nihongo-renshuu/commit/a617743ad7729b7146a255a2ea5853380b4448df))
* **fonts:** version CJK assets by emitted CSS, not the scanned allowlist ([f37d489](https://github.com/franprince/nihongo-renshuu/commit/f37d4896fe24cca4ffdb1ca187f122633e4d3149))
* **idb:** keep the shared connection when request errors bubble up ([e7effd4](https://github.com/franprince/nihongo-renshuu/commit/e7effd48d88bb4a90326b8243c3d4d5117cda860))
* **kanji:** redraw the first question at hydration again ([43da1ef](https://github.com/franprince/nihongo-renshuu/commit/43da1ef77ba53780de7e5f8202dd4efc5055299f))
* **kanji:** reroll unanswered SSR question when background N5 prefetch resolves ([599a877](https://github.com/franprince/nihongo-renshuu/commit/599a8770651c146ef3b565d6d351cd1e27c49c4e))
* **kanji:** resolve fetched levels before the cache write commits ([a4f737e](https://github.com/franprince/nihongo-renshuu/commit/a4f737eb855a83034ddb5ce4370eca81675ea4fe))
* **reader:** drop the old track banner when a different Spotify link is entered ([599433f](https://github.com/franprince/nihongo-renshuu/commit/599433f0bcb22eb6a2a1b0c0905aee27178009fd))
* **reader:** move kanji save pill below header and toggle saved label ([906bbdf](https://github.com/franprince/nihongo-renshuu/commit/906bbdf28bce86df41d4699d34545a03633e4ad7))
* **reader:** never cache unverified dictionary bodies and reject on parse errors ([7adc7a1](https://github.com/franprince/nihongo-renshuu/commit/7adc7a13c8cd405dfc5c6aa342fe027073807bf4))
* **reader:** only map client aborts to the empty no-store response ([3c9936d](https://github.com/franprince/nihongo-renshuu/commit/3c9936d7877b27b86a984291f0dbabc09cf2fea0))
* **reader:** open the Redis circuit breaker only after repeated failures ([b8b3921](https://github.com/franprince/nihongo-renshuu/commit/b8b392165c3456e57523f196bc868ee6158bdb0b))
* **reader:** propagate client abort signals through DeepL routes and fetchDeepL ([998d822](https://github.com/franprince/nihongo-renshuu/commit/998d82273413e3a5e8848e028acce4cabadb7529))
* **reader:** reset a pending lyrics request when the same Spotify link is re-entered ([6186979](https://github.com/franprince/nihongo-renshuu/commit/618697944dfb3ad7f3bde5e9b75398f69e660d6c))
* **reader:** stop aborted requests instead of letting them skip the rate limit ([21ca4b3](https://github.com/franprince/nihongo-renshuu/commit/21ca4b3fbf9c52a889e30bc20204798525d34f5d))
* reconcile merged kanji and reader PRs on develop ([9d14856](https://github.com/franprince/nihongo-renshuu/commit/9d14856d63e959a331057fa564b936a4ec3a5c9f)), closes [#229](https://github.com/franprince/nihongo-renshuu/issues/229) [#232](https://github.com/franprince/nihongo-renshuu/issues/232)
* **spotify:** do not cache a lyrics miss that rests on a timed-out request ([64347b8](https://github.com/franprince/nihongo-renshuu/commit/64347b8c948c3397299f627bf97e5a552ca06932))
* **spotify:** fail a timed-out lyrics lookup instead of reporting a miss ([de48449](https://github.com/franprince/nihongo-renshuu/commit/de484496fbb390935b8d99e19632e7073af4928f))
* **spotify:** keep lyric lookup stages sequential under the deadline ([2d36d8b](https://github.com/franprince/nihongo-renshuu/commit/2d36d8b99ccdce6f92b0970e92b1b8e3ea61bdaf))
* **spotify:** show a timed-out lyrics miss as no lyrics without caching it ([2a7f377](https://github.com/franprince/nihongo-renshuu/commit/2a7f3774d98a74f932c76863c1f8849b5849aa92))
* **words:** drop block-end margin from idle wordset modal live regions ([0454384](https://github.com/franprince/nihongo-renshuu/commit/045438428330c10d76a3282696e1d91f3e7fc0b9))
* **words:** stamp wordset meanings with the dataset language ([c1535a8](https://github.com/franprince/nihongo-renshuu/commit/c1535a8cbf0bf72cc576a8239d8b3b6b12482381))


### Features

* **numbers:** add numeric reading generator with hiragana and romaji ([2bcfe4a](https://github.com/franprince/nihongo-renshuu/commit/2bcfe4ac0f71e12ea5b0bbea174f60141cf45cf4))
* **reader:** add Redis circuit breaker, abort propagation, and EVALSHA caching ([5465986](https://github.com/franprince/nihongo-renshuu/commit/54659868fe5a31faf5d10a673825f32e0dd3c379))
* **reader:** keep Spotify track banner persistent with staged lyrics action ([ce0d967](https://github.com/franprince/nihongo-renshuu/commit/ce0d96752f6d13e0f63275e401945b1e93399612))
* **reader:** pack translation chunks by stanza with per-chunk client cache ([3734951](https://github.com/franprince/nihongo-renshuu/commit/373495110f44e46d30d4a11317e4d5f3522dacc3))
* **wordsets:** retry the full-tier upgrade within the session ([0a52224](https://github.com/franprince/nihongo-renshuu/commit/0a522247d2fdff1e1c1dc04de554344afccd52f8))


### Performance Improvements

* **fonts:** split notebook CJK CSS into core and extended sheets ([5e409bc](https://github.com/franprince/nihongo-renshuu/commit/5e409bc7b0ec132ea15a2bab8f9572390bead7fd))
* **idb:** reuse shared IndexedDB connection and batch kanji transactions ([47175f2](https://github.com/franprince/nihongo-renshuu/commit/47175f225e891aac1989a930d97a5b6cba6fe0dd))
* **kanji:** send only the first question in SSR and prefetch N5 in background ([090b6d0](https://github.com/franprince/nihongo-renshuu/commit/090b6d028f2e9c26eb7eed598e0249c54c719cf9))
* **reader:** lazy-load dictionary with chunked indexing and on-demand gloss index ([4b05f85](https://github.com/franprince/nihongo-renshuu/commit/4b05f85ec408bdd81d0d6b6b39c1faa0f384773d))
* **reader:** use native DecompressionStream and IndexedDB cache for Kuromoji dictionaries ([e242292](https://github.com/franprince/nihongo-renshuu/commit/e2422920843de20dec7bdb1fbeb982a9e4e98e5e))
* **spotify:** enforce lyrics request deadline and race Stage 2 against NetEase ([7abc13b](https://github.com/franprince/nihongo-renshuu/commit/7abc13b895f78f728b7ab55b2e9cb1f5849c11fa))
* **wordsets:** optimize compact word lazy checks and transfer hydration ([8cde00a](https://github.com/franprince/nihongo-renshuu/commit/8cde00af0035bfa42493296c5c49adb651f65805))

# [3.27.0](https://github.com/franprince/nihongo-renshuu/compare/v3.26.0...v3.27.0) (2026-12-17)


### Bug Fixes

* **words:** keep typed input when the desktop upgrade follows the reroll ([741986c](https://github.com/franprince/nihongo-renshuu/commit/741986c451dd0adb6bb75e3e230bfe87f4dd6b0a))


### Features

* **practice:** draw a random first question after hydration ([8809a37](https://github.com/franprince/nihongo-renshuu/commit/8809a37e76cff3f99c07f3b6981b9c5eb86cc0fe)), closes [main#main-content](https://github.com/main/issues/main-content)

# [3.26.0](https://github.com/franprince/nihongo-renshuu/compare/v3.25.0...v3.26.0) (2026-12-17)


### Bug Fixes

* **fonts:** derive the CJK fonts version from the emitted CSS ([c2fc706](https://github.com/franprince/nihongo-renshuu/commit/c2fc706fc072f7152e0bbc99b7d63949aab40650))
* **i18n:** preload the saved language before hydration finishes ([8b95896](https://github.com/franprince/nihongo-renshuu/commit/8b958965d182ffcd154c5ba30112274efdde264f))
* **practice:** start ?review=1 deck review after hydration ([53fa316](https://github.com/franprince/nihongo-renshuu/commit/53fa31627e97b25d9fcb72c4714924ceef8f8106))
* **reader:** derive IME tuples on demand and resend them after failures ([d25c172](https://github.com/franprince/nihongo-renshuu/commit/d25c172f0cd95e782b5b1809499df038ad14901a))
* **reader:** do not cache Spotify track details missing their embed data ([7753d61](https://github.com/franprince/nihongo-renshuu/commit/7753d6128f2770865fb9cfe0ce478aecc5571304))
* **reader:** drop abandoned origin cache flights so new callers refetch ([2106baf](https://github.com/franprince/nihongo-renshuu/commit/2106bafccc0896d4fa0aef23d9130f56777bfe67))
* **reader:** keep track details missing their artist briefly in the client cache ([43a5656](https://github.com/franprince/nihongo-renshuu/commit/43a56563a49da4ab5d6c27be85dfed3e4ec5a99b))
* **wordsets:** apply the desktop tier upgrade silently and keep it when storage fails ([6465514](https://github.com/franprince/nihongo-renshuu/commit/64655140ff10068165a6bfecf28d11bf602e5863))
* **words:** keep a failed Toaster chunk from crashing the words page ([af7d2e5](https://github.com/franprince/nihongo-renshuu/commit/af7d2e5748dd4a3b27b0ff40b9a8e22ad64c6368))
* **words:** keep group matching lazy for prototype-inherited getters ([5568618](https://github.com/franprince/nihongo-renshuu/commit/55686187efe913dd0a3d56888cee199f40b71994))
* **words:** keep the server-rendered kana question out of the words deck ([4783092](https://github.com/franprince/nihongo-renshuu/commit/478309236a2fee329ebf623fa31706fe00038b03))


### Features

* **reader:** add layered browser, origin LRU, and client caching for Reader APIs ([100a49d](https://github.com/franprince/nihongo-renshuu/commit/100a49dee48faa4426c0bac170bb9351997b1afc))
* **ssr:** server-render all four practice routes with defaults ([9da981e](https://github.com/franprince/nihongo-renshuu/commit/9da981e277799a35fc472f6e273cd88819743d1c))


### Performance Improvements

* dynamically import closed modals, sliders, and toasts on first use ([36d5ad5](https://github.com/franprince/nihongo-renshuu/commit/36d5ad5f0409fb113e30ae165aff00e987b3d3b4))
* **fonts:** content-hash CJK CSS with immutable caching and Shippori Mincho subsetting ([4ec50b0](https://github.com/franprince/nihongo-renshuu/commit/4ec50b028e4a44aef83368e3bee95b23eda6a627))
* **i18n:** lazy-load English and split SEO and reader namespaces ([4819e41](https://github.com/franprince/nihongo-renshuu/commit/4819e41998a90f131700eb267a681d97387e754a))
* preload lazy settings dialogs and the kanji sheet before first use ([fab809f](https://github.com/franprince/nihongo-renshuu/commit/fab809f5921680294a0d45c5f22766dd501b72ba))
* **reader:** add lazy inverted kanji index to dictionary ([3e2a2fc](https://github.com/franprince/nihongo-renshuu/commit/3e2a2fce430592520d5beb412a8c6ef634eb14c0))
* **reader:** defer Kuromoji load, gate rest fetch, and pass compact IME tuples ([1eb09d3](https://github.com/franprince/nihongo-renshuu/commit/1eb09d3ccb69860f92fedab5892243684e865e82))
* **reader:** scope line selection and memoize lyrics subtrees ([a236509](https://github.com/franprince/nihongo-renshuu/commit/a236509dc758782159abfa38052b4ca75e6a4653))
* **spotify:** cache embed metadata and run staged lyrics lookup ([f5748f1](https://github.com/franprince/nihongo-renshuu/commit/f5748f155f3e9f79b64e8585e5d2d73caad63034))
* **wordsets:** bootstrap desktop with starter tier and upgrade in background ([1b23fdc](https://github.com/franprince/nihongo-renshuu/commit/1b23fdca6210bd583f1a6c2b4d9bbca1edead98d))
* **wordsets:** stream plain transfer words and hydrate via shared prototype ([bdce652](https://github.com/franprince/nihongo-renshuu/commit/bdce652ef05651dd7882b43a7a947fdddd66db2f))
* **words:** use lazy-safe group matching, bothForms bypass, and rejection sampling ([666c1cf](https://github.com/franprince/nihongo-renshuu/commit/666c1cf501e7d76d038926af61eca82d3da7d8d6))

# [3.25.0](https://github.com/franprince/nihongo-renshuu/compare/v3.24.3...v3.25.0) (2026-12-17)


### Bug Fixes

* **a11y:** align speak button and Jisho link names ([95720d1](https://github.com/franprince/nihongo-renshuu/commit/95720d158657a3a9ade6490f5e3c9c4e84e91d3a))
* **practice:** share review deck wiring and protect sessions ([c328f34](https://github.com/franprince/nihongo-renshuu/commit/c328f34d02272d7cd9a226279f8904f71490b0ae))
* **reader:** keep analyzer saves playable and accessible ([e72e81c](https://github.com/franprince/nihongo-renshuu/commit/e72e81c48d45ca9af6b388eab59eb9ea24c35f3d))
* **reader:** validate only the linked kanji against the dictionary ([cb676bb](https://github.com/franprince/nihongo-renshuu/commit/cb676bb0a3a86becb670de6394f3cedebcb5a747))
* **review-deck:** evict missed items before saved ones ([19d7b4e](https://github.com/franprince/nihongo-renshuu/commit/19d7b4e3174b3ee1387e1a2e5a0612309ded2d79))
* **review-deck:** keep saved items and saved play mode during reviews ([9b8ff8d](https://github.com/franprince/nihongo-renshuu/commit/9b8ff8da4f2f2349890e86bd49ccd4f50bc9025d))
* **test:** restore speechSynthesis property descriptor cleanly in speak-button.test.tsx ([96b7a20](https://github.com/franprince/nihongo-renshuu/commit/96b7a20ba269b6c74c06dca8b14256e3e93abc38))


### Features

* add closed-loop study bridge and persisted review deck ([d642ea9](https://github.com/franprince/nihongo-renshuu/commit/d642ea9074bca3d7be165adf19a60c6a29d3d162))

## [3.24.3](https://github.com/franprince/nihongo-renshuu/compare/v3.24.2...v3.24.3) (2026-12-17)


### Bug Fixes

* preserve session progress on pacing and locale changes ([c40d380](https://github.com/franprince/nihongo-renshuu/commit/c40d38017c0e582b6190903731a6f08e23ac0aac))
* **reader:** log unexpected errors before showing the generic message ([fd586d1](https://github.com/franprince/nihongo-renshuu/commit/fd586d17bc2c07faef88012aa52fee39b4b5e4be))
* **session:** restart on pacing edits during review or infinite-to-session ([bae6a3d](https://github.com/franprince/nihongo-renshuu/commit/bae6a3d5515298001eac250a65344b3eb7ddee2b))
* **words:** reload when a discarded request leaves the question pending ([88cf00b](https://github.com/franprince/nihongo-renshuu/commit/88cf00b53d404927017827c9f0c4981c2b01e596))

## [3.24.2](https://github.com/franprince/nihongo-renshuu/compare/v3.24.1...v3.24.2) (2026-12-17)


### Bug Fixes

* **a11y:** centralize round focus handoff and align SiteHeader order ([173604c](https://github.com/franprince/nihongo-renshuu/commit/173604c42a2ea45a53be18b0d66bc6e250848e5e))

## [3.24.1](https://github.com/franprince/nihongo-renshuu/compare/v3.24.0...v3.24.1) (2026-12-17)


### Bug Fixes

* **a11y:** add semantic soft-surface tokens, shared radio sublabels, and contrast guard ([9991f61](https://github.com/franprince/nihongo-renshuu/commit/9991f616a7d202d999b17b6527b4669ebfed201c))

# [3.24.0](https://github.com/franprince/nihongo-renshuu/compare/v3.23.1...v3.24.0) (2026-12-17)


### Bug Fixes

* **reader:** accept Spotify links without a scheme or with www. ([49a0bca](https://github.com/franprince/nihongo-renshuu/commit/49a0bcaca736ec81b62ab1003e2b27276f607c78))
* **reader:** tidy Spotify and empty-state announcements ([2d6fd2e](https://github.com/franprince/nihongo-renshuu/commit/2d6fd2e276788891775cba037649aa519ab83db8))


### Features

* **reader:** add inline Spotify validation and English lookup guidance ([24fc1a3](https://github.com/franprince/nihongo-renshuu/commit/24fc1a3a9c1f537d6a4350c4579c03bf63ff1f5d))

## [3.23.1](https://github.com/franprince/nihongo-renshuu/compare/v3.23.0...v3.23.1) (2026-12-17)


### Bug Fixes

* **header:** center the active module tab without scrolling the page ([a83e3c8](https://github.com/franprince/nihongo-renshuu/commit/a83e3c893645ffa34cde778c56b3d1279a655ae3))
* **header:** tighten mobile nav spacing and add edge scroll fade ([51237e7](https://github.com/franprince/nihongo-renshuu/commit/51237e7091c7e3c75bf0b096461473b212d49d71))

# [3.23.0](https://github.com/franprince/nihongo-renshuu/compare/v3.22.1...v3.23.0) (2026-12-17)


### Features

* unify shared keyboard shortcuts and mode-aware words subtitles ([ceaaa81](https://github.com/franprince/nihongo-renshuu/commit/ceaaa81dc3a8d09abb8000e4fa291017fda96cbb))

## [3.22.1](https://github.com/franprince/nihongo-renshuu/compare/v3.22.0...v3.22.1) (2026-12-17)


### Bug Fixes

* **dates:** drop aria-pressed from the month display toggle ([8b0bdda](https://github.com/franprince/nihongo-renshuu/commit/8b0bddaad6a7d9e9839c22c1227974038c81076e))
* **dates:** gate numeric toggle to months and align toggle and prompt labels ([d60f4ac](https://github.com/franprince/nihongo-renshuu/commit/d60f4ac3ea048b9a718c75f78e0ddf98200a05ae))
* **kanji:** describe the difficulty radio group with the active hint ([29a004c](https://github.com/franprince/nihongo-renshuu/commit/29a004c58812854b32eba1017eacafe432a48e4c))
* **kanji:** place feedback below compact options and show difficulty hints ([93956bf](https://github.com/franprince/nihongo-renshuu/commit/93956bfdfcc70f8fa4a9d7a0046ffcc1976c9e16))
* **reader:** keep SpeakButton's accessible name stable while speaking ([f939f37](https://github.com/franprince/nihongo-renshuu/commit/f939f37dcf4ebff789f6409815020aa048cc349d))
* **reader:** stop speech when clicking active SpeakButton ([7339222](https://github.com/franprince/nihongo-renshuu/commit/733922206ab55aafa261c4f60ecce31afb70ec77))

# [3.22.0](https://github.com/franprince/nihongo-renshuu/compare/v3.21.13...v3.22.0) (2026-12-17)


### Bug Fixes

* **reader:** keep valid list entries and longer shared queries ([24c7563](https://github.com/franprince/nihongo-renshuu/commit/24c7563eb2acc0f1daa54440e34ba1c1930d3c98))


### Features

* **reader:** add validated safe-storage helper and debounced URL sync manager ([390e9f2](https://github.com/franprince/nihongo-renshuu/commit/390e9f220ef5269e03c5e02d2f968ebbd89b2bc0))

## [3.21.13](https://github.com/franprince/nihongo-renshuu/compare/v3.21.12...v3.21.13) (2026-12-17)


### Bug Fixes

* **a11y:** add localized global error title and fix settings heading level ([2c5a9b0](https://github.com/franprince/nihongo-renshuu/commit/2c5a9b057fd09b019f04fe71a115dfe92afea82e))
* **a11y:** apply LangText across kanji, reader, and numbers ([29237be](https://github.com/franprince/nihongo-renshuu/commit/29237beda7ac74d13ae191c7220d9e5d06433b1e))
* **reader:** add dynamic scroll padding for sticky lyrics toolbar ([47e8201](https://github.com/franprince/nihongo-renshuu/commit/47e820106a3272336290d842fdcbf65be345c576))
* **reader:** use destructive tokens for errors and theme-agnostic IME shadows ([b293540](https://github.com/franprince/nihongo-renshuu/commit/b29354036789ef797253e62e0119e7f5a9c9fa8d))

## [3.21.12](https://github.com/franprince/japanese-practice/compare/v3.21.11...v3.21.12) (2026-12-17)


### Performance Improvements

* move hydration gating to session cards and enable SSR for ReaderApp ([8ca343c](https://github.com/franprince/japanese-practice/commit/8ca343cbcad119b93719c847270c1a915cd28687))

## [3.21.11](https://github.com/franprince/japanese-practice/compare/v3.21.10...v3.21.11) (2026-12-17)


### Bug Fixes

* **reader:** restore LOADING_TRANSLATION constant used on main ([2c3f67e](https://github.com/franprince/japanese-practice/commit/2c3f67e93afab9b88cb38b8908b7606265137165))
* **theme-switcher:** restore dialog semantics and focus handling ([bd58e5b](https://github.com/franprince/japanese-practice/commit/bd58e5b08b7092605235f9c7aea6af7ee5c1d276))


### Performance Improvements

* **theme-switcher:** replace Radix Popover with lightweight native popover ([4821df5](https://github.com/franprince/japanese-practice/commit/4821df5361eccdb0d4849b59e03e6f1c13fe82af))

## [3.21.10](https://github.com/franprince/japanese-practice/compare/v3.21.9...v3.21.10) (2026-12-17)


### Bug Fixes

* **fonts:** regenerate bun.lock from main and assert font faces load ([fbb29e1](https://github.com/franprince/japanese-practice/commit/fbb29e1362164fccf4a32a55d32e358fad9879f7))
* **fonts:** version CJK font URLs and start loading before hydration ([af8c9f6](https://github.com/franprince/japanese-practice/commit/af8c9f6de5b61883eb46ac284a09f93aab5d77f0))
* **reader:** restore LOADING_TRANSLATION constant used by main after merge ([af0e7dd](https://github.com/franprince/japanese-practice/commit/af0e7ddca19f2acffd30ad0c83eb633d5729575d))


### Performance Improvements

* load self-hosted CJK font stylesheets asynchronously for notebook themes ([be4bdde](https://github.com/franprince/japanese-practice/commit/be4bdde34763259b7234e23473e6e3b9c4b73c07))

## [3.21.9](https://github.com/franprince/japanese-practice/compare/v3.21.8...v3.21.9) (2026-12-17)


### Bug Fixes

* **reader:** never keep a finished gloss index pass as the shared promise ([52f6ae5](https://github.com/franprince/japanese-practice/commit/52f6ae5bbd547317525eae8b869ad1116e552ea4))
* **reader:** restore LOADING_TRANSLATION after main merge and stabilize slice test ([43d5a53](https://github.com/franprince/japanese-practice/commit/43d5a5311ee83f6688ba7e65554ced7ff8c50a44))


### Performance Improvements

* **reader:** build gloss index incrementally with time-sliced yielding ([a49673d](https://github.com/franprince/japanese-practice/commit/a49673d4adab2b0b11a4a8f82c7e9a438d22b100))

## [3.21.8](https://github.com/franprince/japanese-practice/compare/v3.21.7...v3.21.8) (2026-12-16)


### Bug Fixes

* **wordsets:** preserve lazy fields across worker transfer and retain valid cache on crashes ([9bdf0af](https://github.com/franprince/japanese-practice/commit/9bdf0af7a3fe6cb1ee3f7c511b5d1645a887359f))


### Performance Improvements

* **wordsets:** offload decoding and revalidation to a Web Worker ([0e3cec3](https://github.com/franprince/japanese-practice/commit/0e3cec343854af7ab59f61310c4f5e5b77e2f9b7))

## [3.21.7](https://github.com/franprince/japanese-practice/compare/v3.21.6...v3.21.7) (2026-12-16)


### Performance Improvements

* **reader:** byte-level lexicon indexing with cooperative worker chunking ([36bf6f7](https://github.com/franprince/japanese-practice/commit/36bf6f7df17f90891b162590c65d11dbbddd0615))

## [3.21.6](https://github.com/franprince/japanese-practice/compare/v3.21.5...v3.21.6) (2026-12-16)


### Bug Fixes

* **wordsets:** share lazy field descriptors and preserve draw-time filtering ([4a3ccf4](https://github.com/franprince/japanese-practice/commit/4a3ccf4981a4c21eaea0fd7be31a5370460e73d0))


### Performance Improvements

* **wordsets:** lazy-derive romaji, groups, and bothForms on access ([96e5383](https://github.com/franprince/japanese-practice/commit/96e538376187787397f15fc2f8dc1e377cfd8aab))

## [3.21.5](https://github.com/franprince/japanese-practice/compare/v3.21.4...v3.21.5) (2026-12-16)


### Bug Fixes

* **spotify:** prevent canceled requests from caching false misses ([e02f8c1](https://github.com/franprince/japanese-practice/commit/e02f8c1bc06818924d06b727e9b606fd0f4cbbb2))


### Performance Improvements

* **spotify:** short-circuit ordered lyrics lookups with hedged NetEase fallback ([ae33f5e](https://github.com/franprince/japanese-practice/commit/ae33f5ec75194ca9ad1238e1d64f5c85cbbbad0e))

## [3.21.4](https://github.com/franprince/japanese-practice/compare/v3.21.3...v3.21.4) (2026-12-16)


### Performance Improvements

* **wordsets:** throttle progress publications and gate desktop subscriptions ([d93a968](https://github.com/franprince/japanese-practice/commit/d93a9687124eae23bed34e352a62480dd9c077c4))

## [3.21.3](https://github.com/franprince/japanese-practice/compare/v3.21.2...v3.21.3) (2026-12-16)


### Bug Fixes

* **words:** keep the mobile sample bounded after rejecting invalid candidates ([c38660c](https://github.com/franprince/japanese-practice/commit/c38660caa138e9b5c1deff43aea82cf877fcfa23))


### Performance Improvements

* **words:** validate drawn words lazily on selection ([c476e40](https://github.com/franprince/japanese-practice/commit/c476e40dc06739d32dcd9285a68cd14b5236aa35))

## [3.21.2](https://github.com/franprince/japanese-practice/compare/v3.21.1...v3.21.2) (2026-12-16)


### Bug Fixes

* **words:** scope wordset services without removing global accessibility controls ([1c2da67](https://github.com/franprince/japanese-practice/commit/1c2da67acaeb6703405f37d8488cf3da983887ad))


### Performance Improvements

* **words:** scope CacheInvalidator and Toaster to words layout ([ce77941](https://github.com/franprince/japanese-practice/commit/ce7794165a9043bc1c8864ee8461204b382c2473))

## [3.21.1](https://github.com/franprince/japanese-practice/compare/v3.21.0...v3.21.1) (2026-12-16)


### Bug Fixes

* **reader:** cap nested translation requests across oversized lines ([c54471e](https://github.com/franprince/japanese-practice/commit/c54471e84041f124202d1b531f8b76992bd637bb))


### Performance Improvements

* **reader:** run multi-chunk DeepL translations with bounded concurrency ([0dcf7f4](https://github.com/franprince/japanese-practice/commit/0dcf7f4c31cb98e06440f4edb3443845497269b2))

# [3.21.0](https://github.com/franprince/japanese-practice/compare/v3.20.0...v3.21.0) (2026-12-16)


### Bug Fixes

* **a11y:** preserve concurrent announcements, focus and localized control names ([82edfa5](https://github.com/franprince/japanese-practice/commit/82edfa56f187afcc74dc4191c3b5a06bcc19bdc1))


### Features

* **a11y:** add shared LiveAnnouncerProvider and persistent LiveRegion component ([109145f](https://github.com/franprince/japanese-practice/commit/109145f741a902600d42680d97c00a08a6ab3fc1))

# [3.20.0](https://github.com/franprince/japanese-practice/compare/v3.19.1...v3.20.0) (2026-12-16)


### Bug Fixes

* **game:** preserve answer cues and keyboard editing after focus moves ([73eaad8](https://github.com/franprince/japanese-practice/commit/73eaad8a813ffc37a22c455a3594450a49d39f04))


### Features

* **a11y:** add coordinated focus handoff to game primitives and summary card ([1771237](https://github.com/franprince/japanese-practice/commit/177123749cd16f1c5586e572fde0cb9fcbc1e39c))

## [3.19.1](https://github.com/franprince/japanese-practice/compare/v3.19.0...v3.19.1) (2026-12-16)


### Bug Fixes

* **a11y:** render keyboard outlines immediately above utility styles ([c60ae47](https://github.com/franprince/japanese-practice/commit/c60ae47b498400a037101c51650152e1b08fd7b9))
* **a11y:** unify keyboard focus with layered CSS and shared outline primitives ([e5597cb](https://github.com/franprince/japanese-practice/commit/e5597cb0f8734a3af042e3f2ea871511898ba675))

# [3.19.0](https://github.com/franprince/japanese-practice/compare/v3.18.1...v3.19.0) (2026-12-16)


### Bug Fixes

* **dialog:** keep localized actions reachable on short screens ([0bfba42](https://github.com/franprince/japanese-practice/commit/0bfba42dfe356e2ea9a00478bcfb7f497c94c552))


### Features

* **a11y:** migrate MobileWordsetModal and KanjiSheet to shared Radix Dialog ([a4812c1](https://github.com/franprince/japanese-practice/commit/a4812c1dcab995dc20d0d8a0e0a96da045887a71))

## [3.18.1](https://github.com/franprince/japanese-practice/compare/v3.18.0...v3.18.1) (2026-12-16)


### Bug Fixes

* **a11y:** align SSR default lang and add shared language primitives ([7924c82](https://github.com/franprince/japanese-practice/commit/7924c82cdbd004c22e46fde7a3fe765adb8bbf3f))
* **i18n:** tag mixed-language content while preserving localized screens ([154a11d](https://github.com/franprince/japanese-practice/commit/154a11d9266cc71b95df48eabd680e5222383833))

# [3.18.0](https://github.com/franprince/japanese-practice/compare/v3.17.1...v3.18.0) (2026-12-16)


### Bug Fixes

* **a11y:** format OptionStateIndicator sr-only text parenthetically ([a949080](https://github.com/franprince/japanese-practice/commit/a9490808b13d920395c35f3f36e0bcf078c05ef2))
* **a11y:** share localized keyboard controls and preserve link targets ([e019717](https://github.com/franprince/japanese-practice/commit/e01971758e4d3b1fddab34b48ebb2429707ef465))


### Features

* **a11y:** add link underlines, shared option state cues, and Arrow-key radiogroup ([54bf901](https://github.com/franprince/japanese-practice/commit/54bf901c7bb72398e66f63240d6680145afa3222))

## [3.17.1](https://github.com/franprince/japanese-practice/compare/v3.17.0...v3.17.1) (2026-12-16)


### Bug Fixes

* **a11y:** enlarge interactive target boxes to 24x24px ([8e77853](https://github.com/franprince/japanese-practice/commit/8e77853f1951ab9772738489f91c92ba2934a496))
* **a11y:** retain solid focus rings on larger controls ([1ad6031](https://github.com/franprince/japanese-practice/commit/1ad6031043c12c704f983197dd56f86e8d02badd))

# [3.17.0](https://github.com/franprince/japanese-practice/compare/v3.16.2...v3.17.0) (2026-12-16)


### Bug Fixes

* **a11y:** integrate radio groups, progress summaries and skip targets with compact pages ([90d52a9](https://github.com/franprince/japanese-practice/commit/90d52a9b7666fe22c7f8069c55bcb26bdd153dcc))


### Features

* **a11y:** add shared SkipLink and RadioOptionGroup primitives with control label fixes ([c3a4409](https://github.com/franprince/japanese-practice/commit/c3a4409c884515aa1dd7ed9bcdbe958e0a371038))

## [3.16.2](https://github.com/franprince/japanese-practice/compare/v3.16.1...v3.16.2) (2026-12-16)


### Bug Fixes

* **a11y:** unify theme contrast tokens and base UI controls ([b0f81b3](https://github.com/franprince/japanese-practice/commit/b0f81b3be5af6cb857f21042cc37cf4991e9adbf))
* **theme:** keep responsive control sizes with contrasting borders and stable reader state ([7792017](https://github.com/franprince/japanese-practice/commit/779201729e2e2f914c7b2edda41829f59861fc53))

## [3.16.1](https://github.com/franprince/japanese-practice/compare/v3.16.0...v3.16.1) (2026-12-16)


### Bug Fixes

* **reader:** fix analyzer combobox ARIA structure, picker focus, and control labels ([5c97486](https://github.com/franprince/japanese-practice/commit/5c974866d5eb5528d8234f2b1072da57efc35c4a))
* **reader:** localize accessible names and isolate tokenizer and kanji test state ([b523298](https://github.com/franprince/japanese-practice/commit/b523298e8426c5cb2cf8f66193efbc0d88e02319))

# [3.16.0](https://github.com/franprince/japanese-practice/compare/v3.15.1...v3.16.0) (2026-12-16)


### Bug Fixes

* **reader:** localize recovery actions and preserve mixed-language lyric chunks ([01d0a3f](https://github.com/franprince/japanese-practice/commit/01d0a3fb64e7d740bb8ef381ee63cb9e48f6fc54))


### Features

* **reader:** add worker recovery, capability detection, and inline retry actions ([1bf62ee](https://github.com/franprince/japanese-practice/commit/1bf62ee01de5f0e1c75083135ba575095f51de87))

## [3.15.1](https://github.com/franprince/japanese-practice/compare/v3.15.0...v3.15.1) (2026-12-16)


### Bug Fixes

* **reader:** secure JMdict download with HTTPS, SHA-256 verification, and bounded gunzip ([1a5566c](https://github.com/franprince/japanese-practice/commit/1a5566c050d25d48351bd970fbde4a80af9ceeb0))
* **words:** surface retryable load errors instead of empty state or spinner ([82c0862](https://github.com/franprince/japanese-practice/commit/82c0862bfeb1471fb3df3e9cf7b7469d43c87cb0))

# [3.15.0](https://github.com/franprince/japanese-practice/compare/v3.14.0...v3.15.0) (2026-12-16)


### Bug Fixes

* **reader:** translate examples, input hints and language picker controls ([a065183](https://github.com/franprince/japanese-practice/commit/a065183b31fe404e0c9a727f738a1b16f9b3ef83))


### Features

* add inline labels, keyboard digits, and persistent examples ([b6ddd28](https://github.com/franprince/japanese-practice/commit/b6ddd28280c5bfaeab0388a62dcd1a2cef4f2b17))

# [3.14.0](https://github.com/franprince/japanese-practice/compare/v3.13.0...v3.14.0) (2026-12-16)


### Bug Fixes

* **i18n:** localize compact stats and retain isolated reader fixtures ([0c6b1e2](https://github.com/franprince/japanese-practice/commit/0c6b1e2269c755b45dcf949dcddd82e5132ff4de))


### Features

* **i18n:** unify Text Analyzer and shared UI on useI18n ([dcbc928](https://github.com/franprince/japanese-practice/commit/dcbc928220b173848bc612e779bfd4cc583bb13b))

# [3.13.0](https://github.com/franprince/japanese-practice/compare/v3.12.0...v3.13.0) (2026-12-16)


### Bug Fixes

* **layout:** retain shared cards, navigation and subtitles in compact layout ([9cbb7d9](https://github.com/franprince/japanese-practice/commit/9cbb7d91be9e59ec95e26ba32d87b48132e722ab))


### Features

* compact adaptive home launcher and ephemeral beginner preset ([b5a5bb4](https://github.com/franprince/japanese-practice/commit/b5a5bb4d2cf448d275cd00f88355dd72a032210f))
* compact responsive practice shell and adaptive exercise controls ([afee13a](https://github.com/franprince/japanese-practice/commit/afee13ad11cc93b649fb80d59e993f86cb4b6d08))

# [3.12.0](https://github.com/franprince/japanese-practice/compare/v3.11.0...v3.12.0) (2026-12-16)


### Bug Fixes

* **nav:** keep module navigation through hydration and analyzer recovery ([031d819](https://github.com/franprince/japanese-practice/commit/031d81970aa4c59577ccf30e0c01af822d8e2e46))


### Features

* add inline header module tabs, palette theme icon, and stacked page subtitles ([f786abe](https://github.com/franprince/japanese-practice/commit/f786abe4561a1316ce25a2a6722593fa66b4a405))

# [3.11.0](https://github.com/franprince/japanese-practice/compare/v3.10.0...v3.11.0) (2026-12-16)


### Bug Fixes

* **theme:** keep the localized loading shell with the shared practice card ([a7ccce4](https://github.com/franprince/japanese-practice/commit/a7ccce487a3cb5d769e4a0cb6080eaa692d48aea))


### Features

* add pre-paint theme script, sync toast theme, and stabilize loading shells ([eeccfcd](https://github.com/franprince/japanese-practice/commit/eeccfcd2381f07d56823243c79dfd027a5b86f3f))

# [3.10.0](https://github.com/franprince/japanese-practice/compare/v3.9.0...v3.10.0) (2026-12-16)


### Features

* standardize practice cards and settings on shared primitives ([b99a742](https://github.com/franprince/japanese-practice/commit/b99a742b09a7bb7025fae6110468bbebb42c858e))

# [3.9.0](https://github.com/franprince/japanese-practice/compare/v3.8.9...v3.9.0) (2026-12-16)


### Bug Fixes

* **wordsets:** verify mobile bytes and retain tier selection during cache updates ([833d9f9](https://github.com/franprince/japanese-practice/commit/833d9f905a0f99084531e870f49349e33e174e11))


### Features

* add themed error boundaries and custom 404 route ([5bbd147](https://github.com/franprince/japanese-practice/commit/5bbd147f650929312360d5bb14b87a8c98810300))


### Performance Improvements

* **wordsets:** store compact binary wordset envelopes in IndexedDB ([c9b3204](https://github.com/franprince/japanese-practice/commit/c9b320448180437551c2d977509297a5f3db9452))

## [3.8.9](https://github.com/franprince/japanese-practice/compare/v3.8.8...v3.8.9) (2026-12-16)


### Bug Fixes

* **wordsets:** preserve explicit lengths and integrate mobile assets with security headers ([d6654b4](https://github.com/franprince/japanese-practice/commit/d6654b4192648a39f244f6ca72fea4dbfc475fb5))


### Performance Improvements

* **wordsets:** use compact-v2 wire format and tiered mobile/full bundles ([6ece2f0](https://github.com/franprince/japanese-practice/commit/6ece2f08a5c9209f699db95899bba72c6cc33d4c))

## [3.8.8](https://github.com/franprince/japanese-practice/compare/v3.8.7...v3.8.8) (2026-12-16)


### Bug Fixes

* retain cache invalidation and isolate dictionary fixtures across test suites ([c569a32](https://github.com/franprince/japanese-practice/commit/c569a32db22a570c3e9d8c8e80e33b75a04086ee))

## [3.8.7](https://github.com/franprince/japanese-practice/compare/v3.8.6...v3.8.7) (2026-12-16)


### Bug Fixes

* **security:** add baseline HTTP security headers in Next.js config ([73f6308](https://github.com/franprince/japanese-practice/commit/73f6308208c26556bc85436810cd45db41dfd62f))

## [3.8.6](https://github.com/franprince/japanese-practice/compare/v3.8.5...v3.8.6) (2026-12-16)


### Performance Improvements

* **reader:** memoize reader child views and derived data ([7c629fb](https://github.com/franprince/japanese-practice/commit/7c629fb0560b780709d00f37ec7ade90bc347dae))

## [3.8.5](https://github.com/franprince/japanese-practice/compare/v3.8.4...v3.8.5) (2026-12-16)


### Bug Fixes

* **reader:** preserve indexed search and shared data caching for stroke shards ([89db1d2](https://github.com/franprince/japanese-practice/commit/89db1d293910bc14a229cc59b3b302865dd4287a))
* **reader:** replace backtracking romaji regex with linear-time scanner ([154645d](https://github.com/franprince/japanese-practice/commit/154645d4afe5e39afa5b3574b4af80b0e1f03e89))


### Performance Improvements

* **reader:** shard stroke data into 64 deterministic code-point buckets ([22b333b](https://github.com/franprince/japanese-practice/commit/22b333b00702b5a8b457b0c9dd9d063d137354bd))

## [3.8.4](https://github.com/franprince/japanese-practice/compare/v3.8.3...v3.8.4) (2026-12-16)


### Bug Fixes

* **words:** omit unanswerable entries from practice pools ([a08645f](https://github.com/franprince/japanese-practice/commit/a08645fb646bca6780b438b4b187482ba07cbf40))


### Performance Improvements

* **words:** sanitize wordsets once on load and remove full-array copies ([08d84c6](https://github.com/franprince/japanese-practice/commit/08d84c658d003031995da7b13d60d39bd19c56d3))

## [3.8.3](https://github.com/franprince/japanese-practice/compare/v3.8.2...v3.8.3) (2026-12-16)


### Bug Fixes

* **reader:** enforce both sliding quotas atomically and trust configured proxies only ([b49d88f](https://github.com/franprince/japanese-practice/commit/b49d88f52bee4f4951c8f668cd7f09fde35e9f2f))
* **reader:** rate limit and canonicalize reader API routes ([d9101af](https://github.com/franprince/japanese-practice/commit/d9101aff5756d8edac4cccb94c9560374206ff13))


### Performance Improvements

* **reader:** add bounded Cache-Control headers for static reader assets ([4eadd49](https://github.com/franprince/japanese-practice/commit/4eadd494924f8db1b11f9161e44030fb9a8a5446))

## [3.8.2](https://github.com/franprince/japanese-practice/compare/v3.8.1...v3.8.2) (2026-12-16)


### Performance Improvements

* **reader:** parallelize Spotify metadata and NetEase lyric fetches ([2524885](https://github.com/franprince/japanese-practice/commit/25248856b626aec8cfd0dd90bce9f4b4a167f130))
* **reader:** stop lexicon indexing at zero-padded tail and avoid redundant allocations ([2669d2c](https://github.com/franprince/japanese-practice/commit/2669d2c4e4f2164497aa24eb90f5e54229fe3a50))
* **wordsets:** single-pass compact validation and trusted persistence ([2a42e3b](https://github.com/franprince/japanese-practice/commit/2a42e3bd6100338658638454d2a8a222e3dd7ac5))

## [3.8.1](https://github.com/franprince/japanese-practice/compare/v3.8.0...v3.8.1) (2026-12-16)


### Performance Improvements

* **reader:** add lazy inverted token index for English gloss search ([9003ad5](https://github.com/franprince/japanese-practice/commit/9003ad527122408374f7d9c513e361c619e5706b))

# [3.8.0](https://github.com/franprince/japanese-practice/compare/v3.7.0...v3.8.0) (2026-12-09)


### Bug Fixes

* **assets:** move source datasets out of public and remove dead kanjiset route ([704038d](https://github.com/franprince/japanese-practice/commit/704038df5488bae73215f11e021fa3afed371170))
* **build:** drop --bun from next build to avoid Bun 1.3.14 SIGABRT on Vercel ([8b26abd](https://github.com/franprince/japanese-practice/commit/8b26abd321f1c765b1d030c430a343a659dc24d9))
* **build:** regenerate fresh Next route types during typecheck ([99b4f6a](https://github.com/franprince/japanese-practice/commit/99b4f6ab14c8b4b715bdd707d677302e0222ae03))
* **data:** preserve existing Spanish kanji meanings ([93878e8](https://github.com/franprince/japanese-practice/commit/93878e851b0e3cde88015dcd7c2b66d68cf67b4f))
* **dates:** normalize answer whitespace consistently ([71a7259](https://github.com/franprince/japanese-practice/commit/71a7259a52c3922d41f2860c4bbf91dcdb656d8c))
* **deploy:** include build-time wordset sources in Vercel upload ([ba1f5aa](https://github.com/franprince/japanese-practice/commit/ba1f5aaacadf22a72891cd552afcff7ebcb5775c))
* **deps:** patch framework security dependencies ([683b48e](https://github.com/franprince/japanese-practice/commit/683b48e97644982c7ab1abec0a2b901f327278ab))
* **e2e:** align browser tests with the notebook UI and fit stats at 320px ([ea76ee2](https://github.com/franprince/japanese-practice/commit/ea76ee224da4bf96b1d7caa07d9f7c4aff98a2f3))
* **e2e:** satisfy typecheck for textContent results ([5b997be](https://github.com/franprince/japanese-practice/commit/5b997be4822f6cd47d4ab37208c5db96e448cbe9))
* **kanji:** exclude ambiguous reading choices ([e9d1d37](https://github.com/franprince/japanese-practice/commit/e9d1d37b4f8c2e2af56d10bbdaa89a3e3f0c5a71))
* **kanji:** wait for durable IndexedDB transactions and close database connections ([79ddc5e](https://github.com/franprince/japanese-practice/commit/79ddc5efe6b75b46f9341ded29a08a4a58f3930c))
* **numbers:** keep the keypad's action labels inside their buttons ([03601d8](https://github.com/franprince/japanese-practice/commit/03601d8745fffea866a4861ea2b6017d6c0aa09f))
* **numbers:** validate numeral syntax before scoring ([46f5a59](https://github.com/franprince/japanese-practice/commit/46f5a5906bc2bd6273332069fc399706d81a0e4b))
* **reader:** find lyrics for songs Spotify names in romaji ([b7e4f07](https://github.com/franprince/japanese-practice/commit/b7e4f07645f16ab77af6ffb1b9d3b0ebe4cd93aa))
* **reader:** give kana-listed JLPT words their kanji entry's level ([f10e664](https://github.com/franprince/japanese-practice/commit/f10e66471ab75e72511183cc524b02b1ee70a7a5))
* **reader:** ignore stray shared words when aligning lyric translations ([889e3c9](https://github.com/franprince/japanese-practice/commit/889e3c97bd9ee219b6c519b9139e4e3638be0523))
* **reader:** line up words with and without furigana ([70f6c5b](https://github.com/franprince/japanese-practice/commit/70f6c5b83a7bb06186320a8bf192d21af7d5614b))
* **reader:** merge verb-stem noun compounds and preserve rendaku readings ([89c5c11](https://github.com/franprince/japanese-practice/commit/89c5c119914680eb1698187244cec739f219940b))
* **reader:** move the lyrics speaker to the row edge ([6d5c169](https://github.com/franprince/japanese-practice/commit/6d5c169f141e8d29201a4aa44832361cdf3f426f))
* **reader:** rank common verbs first among kana-to-kanji candidates ([6c2d429](https://github.com/franprince/japanese-practice/commit/6c2d42921a56bcac4a5ea3938ff761e5ee4b59ae))
* **reader:** read lyrics written with Chinese glyphs ([3b28082](https://github.com/franprince/japanese-practice/commit/3b28082a586ff2daa754a8269d6e3d506e6f79fe))
* **reader:** send multi-stanza lyrics as separate DeepL items to preserve line alignment ([5f77229](https://github.com/franprince/japanese-practice/commit/5f77229183fd515e89d6a0812aacdba2a1a5443f))
* **reader:** time out DeepL calls after 10s ([891f991](https://github.com/franprince/japanese-practice/commit/891f991bad5ca3c7073fc006fa08a95704b1826a))
* **seo:** version the twitter:image URL so X refetches the new card ([67b7c3d](https://github.com/franprince/japanese-practice/commit/67b7c3de23f956a5cafef59a5cb9c7ec557edcd8))
* **telemetry:** harden performance logging API, client monitor, and page url resolution ([66ca6be](https://github.com/franprince/japanese-practice/commit/66ca6be93f04b941c3e8e6ec8370245f462ffdea))
* **ui:** keep the theme selector readable on hover ([0f6a217](https://github.com/franprince/japanese-practice/commit/0f6a2176fbe4b9e7d4d3dba5fc57b78db64ae284))
* **words:** isolate custom filters from explicit subjects ([110dcc9](https://github.com/franprince/japanese-practice/commit/110dcc90e9a43ff6cc57a966591e8bbfea530f18))
* **words:** sample both scripts in custom practice ([77615a2](https://github.com/franprince/japanese-practice/commit/77615a24b57dc5bca23dbec41a6672bd01c6467f))
* **words:** scope particle pronunciation exceptions ([6039f9e](https://github.com/franprince/japanese-practice/commit/6039f9e36bc531979e252437e28a6dbe38b3f5ac))


### Features

* **reader:** add a romaji input method toggle ([4c2fd6a](https://github.com/franprince/japanese-practice/commit/4c2fd6a8b3f5afcb040870257342737411c0c6e1))
* **reader:** add the Nihongo Rubi reader as a tool ([8a6f4e3](https://github.com/franprince/japanese-practice/commit/8a6f4e38bfddde58fade2efa37465daff93dff8b))
* **reader:** allow folding the kanji panel in song mode and stick lyrics toolbar to top ([ba3d79d](https://github.com/franprince/japanese-practice/commit/ba3d79d520494126f7fe65397c38e0d8e9b11898))
* **reader:** convert kana to kanji with the IPADIC dictionary ([1f4c798](https://github.com/franprince/japanese-practice/commit/1f4c798abfaace6980b62c4753eb6a3704850fd7))
* **reader:** fetch song lyrics when a Spotify track link is pasted ([67d4559](https://github.com/franprince/japanese-practice/commit/67d4559b5df7e514ff2572fc79e2fffcc4a5a5ef))
* **reader:** full-width input and reading, kanji panel beside the words ([c940e94](https://github.com/franprince/japanese-practice/commit/c940e94a0a6534d9b8805193eeeacecb6ac1a38f))
* **reader:** identify the app to LRCLIB ([bdc799c](https://github.com/franprince/japanese-practice/commit/bdc799c92ad570f085eb38c2781b688456bbfc5c))
* **reader:** load Spotify lyrics on request and tighten the lookup ([57b9dce](https://github.com/franprince/japanese-practice/commit/57b9dceeedb539937ba658d0409340caf92d4ded))
* **reader:** open conversions with the down arrow and hint at them ([26abda4](https://github.com/franprince/japanese-practice/commit/26abda46759ff5163a7249e6ec98a620fba8b45b))
* **reader:** pick kanji spellings from a candidate list ([7e896e4](https://github.com/franprince/japanese-practice/commit/7e896e46458a9e1b00e09e46017c1d5eb914a004))
* **reader:** translate with DeepL only and show a skeleton while it loads ([6fd9234](https://github.com/franprince/japanese-practice/commit/6fd9234cd5c2afa19675d36956ac5af2ddfc2c69))
* rename the reader to Text Analyzer ([c01d183](https://github.com/franprince/japanese-practice/commit/c01d183a8e44eb409f5b09b9e2bdc59a1d25a712))
* **seo:** restyle social image, icon and theme colors to the notebook design ([ce3da0e](https://github.com/franprince/japanese-practice/commit/ce3da0e5cb52d33059c616e1596dfcbb467f2848))


### Performance Improvements

* **i18n:** eliminate initial English flash for default Spanish locale ([dc13924](https://github.com/franprince/japanese-practice/commit/dc1392462685c12e59c21c15daf99bb3788046c4))
* **kanji:** minify level datasets and add HTTP cache headers ([16df247](https://github.com/franprince/japanese-practice/commit/16df2477083578604de9b6204a2c6b376a2dc932))
* **wordsets:** publish lossless compact-v1 tuple payloads (~50% smaller) ([25ebae0](https://github.com/franprince/japanese-practice/commit/25ebae0b1d4ae25668e01c0c4fb58adf2511c724))
* **words:** optimize word pool filtering, mobile sampling, and cache hot path ([7e29c68](https://github.com/franprince/japanese-practice/commit/7e29c68fd2ec2a19c656d1700d83ab545de31ae0))

# [3.7.0](https://github.com/franprince/japanese-practice/compare/v3.6.0...v3.7.0) (2026-10-27)


### Bug Fixes

* **e2e:** align browser tests with the notebook UI and fit stats at 320px ([1af27f8](https://github.com/franprince/japanese-practice/commit/1af27f868d808c4d60887ac1db318b2a9548e0fe))
* **e2e:** satisfy typecheck for textContent results ([d69c7ec](https://github.com/franprince/japanese-practice/commit/d69c7ece6f283184e4e28d37c1a1afa443754245))


### Features

* **ui:** match canvas layout and add Notebook Dark / Indigo themes ([4360435](https://github.com/franprince/japanese-practice/commit/4360435eaa9c5d8f645e445ba82be2b9445e6f4a))
* **ui:** modern notebook pass across all practice games ([19d0a22](https://github.com/franprince/japanese-practice/commit/19d0a22a19dfb00d447ff32403839baca46627a4))
* **ui:** notebook (genkō yōshi) theme and practice UX refresh ([0ddbd3d](https://github.com/franprince/japanese-practice/commit/0ddbd3d39abf3700f8aff8359187e760f3d2f673))

# [3.6.0](https://github.com/franprince/japanese-practice/compare/v3.5.0...v3.6.0) (2026-09-06)


### Bug Fixes

* **words:** handle synchronous cache request failures ([c6f71d1](https://github.com/franprince/japanese-practice/commit/c6f71d17eb3ce19c4866b2cfe332084bb4d39fb2))
* **words:** make wordset acquisition reliable ([8ed71c8](https://github.com/franprince/japanese-practice/commit/8ed71c8b155324872348b418974ca76e26f6881c))


### Features

* **practice:** add saved settings and missed-question review state ([9e170c1](https://github.com/franprince/japanese-practice/commit/9e170c1c3ed030fd0b588d3312e5f899c7f692ad))


### Performance Improvements

* **words:** deliver wordsets as immutable static assets ([a5945fe](https://github.com/franprince/japanese-practice/commit/a5945fecc293f944021cdeb508e1ca0c08ef8c95))

# [3.5.0](https://github.com/franprince/japanese-practice/compare/v3.4.0...v3.5.0) (2026-09-05)


### Bug Fixes

* currentQuestion possibly undefined type error ([571dc11](https://github.com/franprince/japanese-practice/commit/571dc115911d19a4112a600fe61722cf64e2c61f))
* **dates:** decouple display toggle from question generation ([37bd2d2](https://github.com/franprince/japanese-practice/commit/37bd2d257e78041ad97fa31565a83cbf2d59a795))
* explicit type import for CurriculumUnit in selector ([2d641d8](https://github.com/franprince/japanese-practice/commit/2d641d8886ff5a35325ce999d70126952226c3b6))
* explicit type import for DbQuizQuestion on practice page ([0893ee8](https://github.com/franprince/japanese-practice/commit/0893ee89096f1756ec03b6c14d8852e896367164))
* final possibly undefined type error in total score logic ([cb31e7f](https://github.com/franprince/japanese-practice/commit/cb31e7f8180785c9256471be8a4ee7af51d93971))
* **furigana:** recognize chōonpu (ー) in bracketed readings ([b552c1e](https://github.com/franprince/japanese-practice/commit/b552c1e5bab8c0f31a2d67b00787c8c7c0106f0f))
* **input:** stop nn-collapse from accepting dropped-letter typos ([dceab6a](https://github.com/franprince/japanese-practice/commit/dceab6a027f423d60d34dacf35a6ae2f337205db))
* **kanji:** prevent getRandomKanji from hanging ([4542e4c](https://github.com/franprince/japanese-practice/commit/4542e4cd140783036bd5fdc82fa9af6c69a3369a))
* **quiz:** add bun:test imports and required fixture fields to quiz tests ([aa7a249](https://github.com/franprince/japanese-practice/commit/aa7a249bf1639db873fc1e0cdac4f1c65c805fbe))
* **quiz:** gate the Ollama practice tile behind an explicit opt-in flag ([ff790d6](https://github.com/franprince/japanese-practice/commit/ff790d6dd498fd20d9aa03bc74ca4268d25db889))
* **quiz:** narrow speakerMatch instead of speaker before indexing ([388ded1](https://github.com/franprince/japanese-practice/commit/388ded1e82bd180b07e6ab71db9373813bb293ad))
* remove unused type import in quizzes route ([ca574b5](https://github.com/franprince/japanese-practice/commit/ca574b560baa3ceea90fc06b36e6adcf5b1f7c13))
* repetitive possibly undefined type error in render map ([f0dc84e](https://github.com/franprince/japanese-practice/commit/f0dc84e828afdd0b28c5b86709d9dca658a91875))
* safe access to opt-in parts in checkAnswer ([6023ed0](https://github.com/franprince/japanese-practice/commit/6023ed0a6da3b057036e666b5d6c5c122515d2e5))
* **words:** discard stale loadNewWord responses ([d739090](https://github.com/franprince/japanese-practice/commit/d739090ca3611b6f24e2f3f53fde6788bc5b0314))


### Features

* **quiz:** decouple multi-blank selections and enforce redundant furigana ([7525a25](https://github.com/franprince/japanese-practice/commit/7525a25568eb47bbdd4e65fe097651efd5d4f50b))
* **quiz:** exclude katakana from furigana rules ([14eadcd](https://github.com/franprince/japanese-practice/commit/14eadcd539eb05545b75fe62d64a8a90ae5e51e6))
* **quiz:** implement premium dialogue UI with structured speaker rows ([b9fd2fc](https://github.com/franprince/japanese-practice/commit/b9fd2fc414537136bbeefd6838ae52b10ecf478d))
* **quiz:** implement robust japanese quiz generator with multi-blank and themed logic ([6ab4604](https://github.com/franprince/japanese-practice/commit/6ab46040030b555831bfe8edd4aeadb7ffe22def))
* **seo:** publish search and social metadata ([f5c602f](https://github.com/franprince/japanese-practice/commit/f5c602f5051f26abbf99a3430b50839a194bd167))

# [3.4.0](https://github.com/franprince/japanese-practice/compare/v3.3.0...v3.4.0) (2026-03-28)


### Bug Fixes

* **game:** add data-testid to guess options for more robust testing ([d5d642d](https://github.com/franprince/japanese-practice/commit/d5d642dcba42a2d11e2768d13788d46dfa457e40))
* **game:** add Escape key support to settings popover ([3d546f2](https://github.com/franprince/japanese-practice/commit/3d546f2cb68f79c2dc9dc2ef5e95ceee764501c8))
* **game:** update QuestionDisplay props and fix type error ([0f5927b](https://github.com/franprince/japanese-practice/commit/0f5927b8f31c104bbcf61364dfdab993dcd5b4ef))
* **hooks:** allow character practice mode to honor length settings ([01fc16e](https://github.com/franprince/japanese-practice/commit/01fc16eacf685bf00e46488e7a96e61d76c41e85))
* **i18n:** internationalize game settings menu, theme switcher, and UI labels ([7eada87](https://github.com/franprince/japanese-practice/commit/7eada87312efb92b35de02f5b6380df4cff7ff65))
* **layout:** move Footer inside I18nProvider to fix context error ([88660dd](https://github.com/franprince/japanese-practice/commit/88660ddf8ca605a1146c724d296b7e302efa93e0))
* **ui:** harden Slider component to prevent pointer capture runtime errors ([cbb7cdb](https://github.com/franprince/japanese-practice/commit/cbb7cdbbfe9d14b0d16cf0b21c144731a27fa46f))
* **words:** resolve settings overlay pointer capture and component runtime errors ([425b232](https://github.com/franprince/japanese-practice/commit/425b232072159e9e71b8c943199df0b94f24d054))


### Features

* **game:** added support for multiple-choice Guess mode in hooks ([710e150](https://github.com/franprince/japanese-practice/commit/710e150ef0c50f205ca09a84dd0fbb31910aa55c))
* **game:** implemented one-line Japanese scaling and reactive glows ([d2cb860](https://github.com/franprince/japanese-practice/commit/d2cb860e8c9c2eacdaef2a03c88c49f96547c644))
* **layout:** centralized game focus and redesigned stats HUD ([5ad4e2c](https://github.com/franprince/japanese-practice/commit/5ad4e2cc1cca8903ca8f320fb07cd658d2f65f16))
* **layout:** implement responsive sticky footer with mobile auto-hide ([dfde4ba](https://github.com/franprince/japanese-practice/commit/dfde4bad0c2c98dba594466fee77a55726ed2f8a))
* **nav:** redesigned topbar into minimalist Zen Nav ([d7422eb](https://github.com/franprince/japanese-practice/commit/d7422ebfbecf7105b464cd50dcdb5a62b9d88a4f))
* **settings:** implemented premium Zen Command Center overlay ([d0eecce](https://github.com/franprince/japanese-practice/commit/d0eecce872183de85237d6d589678f93b6b48b9f))
* **theme:** overhauled design system with solid OKLCH glassmorphism ([c3dcea5](https://github.com/franprince/japanese-practice/commit/c3dcea5899a14d8e77c689ffecfa376bae5e4fbd))
* **words:** enhance feedback display and cleanup deprecated components ([8abb8d4](https://github.com/franprince/japanese-practice/commit/8abb8d4e98dd891b9859bed160cc67801754eeed))
* **words:** integrated Zen Command Center and updated e2e tests ([d3dd500](https://github.com/franprince/japanese-practice/commit/d3dd500f7a24e3870b0602f13bc183ee8d0ebc2c))


### Performance Improvements

* **game:** preload kana dictionary and optimize UI transitions for lag reduction ([13e8cd3](https://github.com/franprince/japanese-practice/commit/13e8cd33ec02b10678ab1125855a47678c11d9a8))

# [3.3.0](https://github.com/franprince/japanese-practice/compare/v3.2.0...v3.3.0) (2026-03-05)


### Features

* optimize project for coolify deployment on vps ([c2cae12](https://github.com/franprince/japanese-practice/commit/c2cae12fd9482ff9f25fbfb7cdf5336d2acfe8b0))

# [3.2.0](https://github.com/franprince/japanese-practice/compare/v3.1.0...v3.2.0) (2026-02-03)


### Features

* add mobile safeguards and fix 304 handling in loader ([ae0bb99](https://github.com/franprince/japanese-practice/commit/ae0bb99c5abcacc64d45062bce75a2105b7e4d16))
* add sonner toaster component ([c9af7c8](https://github.com/franprince/japanese-practice/commit/c9af7c8a4e389a1208cf08cc07cde27b9b5e92c5))
* enhance input validation, word logic, and add tests ([64706e9](https://github.com/franprince/japanese-practice/commit/64706e92691be629409d5f89811166e57fcee9de))
* implement cache invalidator component and hook ([a14cee2](https://github.com/franprince/japanese-practice/commit/a14cee2cd6f34bbd03a0c8f92402e6287c8706a3))
* integrate cache invalidator and toaster ([1308dfb](https://github.com/franprince/japanese-practice/commit/1308dfb9d12fce8c3acbc0f63c2b0590f15c4773))
* **japanese:** enhance chouonpu handling and macron validation ([034f4d2](https://github.com/franprince/japanese-practice/commit/034f4d20b7c462def24be3d80ca72e7462399192))
* **japanese:** refine chōonpu and macron error detection logic ([ca8a871](https://github.com/franprince/japanese-practice/commit/ca8a8711b9c5e5fe58a22c1c182c5c8f37757437))
* **words:** update romaji conversion and random generation logic ([af18745](https://github.com/franprince/japanese-practice/commit/af187459ef20f3b0c0bd53d995269690a20fda40))

# [3.1.0](https://github.com/franprince/japanese-practice/compare/v3.0.0...v3.1.0) (2026-02-02)


### Bug Fixes

* **i18n:** prevent language flash on page reload ([da7bbf1](https://github.com/franprince/japanese-practice/commit/da7bbf190512d9b6f696234491ab0631080cc0da))
* **i18n:** suppress hydration warning in language switcher ([da49aff](https://github.com/franprince/japanese-practice/commit/da49affd5bee4fe8e37e21a9aa0ef247cdb784a9))
* **i18n:** use client-only rendering for language switcher ([7350e58](https://github.com/franprince/japanese-practice/commit/7350e58261f2fcf5161675c6556c00baed58caa4))
* **kanji:** don't reset question when clicking same difficulty ([d348fed](https://github.com/franprince/japanese-practice/commit/d348fed6135978da4ad0f15bbf052c6daa6590b6))
* **kanji:** preload kana dictionary for romaji conversion ([89bc1aa](https://github.com/franprince/japanese-practice/commit/89bc1aa5256be65012235514513c8efba4538ff3))
* **kanji:** use module-level promise cache for romaji conversion ([7125fac](https://github.com/franprince/japanese-practice/commit/7125fac9fc90131c2c96b43bd17eb96217783bea))


### Features

* add padding to kanji answer card ([eae3b87](https://github.com/franprince/japanese-practice/commit/eae3b87509b9b5b47b77ffc981a664adb0ce757b))
* **japanese:** implement strict chouonpu vowel extension logic ([48d93c8](https://github.com/franprince/japanese-practice/commit/48d93c8da5f919ff31f321079f751c33c004bf7a))

# [3.0.0](https://github.com/franprince/japanese-practice/compare/v2.2.0...v3.0.0) (2026-01-22)


### Bug Fixes

* **kanji:** romaji display and language ssr issues ([#44](https://github.com/franprince/japanese-practice/issues/44)) ([df58fca](https://github.com/franprince/japanese-practice/commit/df58fcafe757e79418fd15592104f33d199c4759))


### Code Refactoring

* **lib:** reorganize by domain into core, i18n, japanese, theme modules ([#39](https://github.com/franprince/japanese-practice/issues/39)) ([0cfe5f2](https://github.com/franprince/japanese-practice/commit/0cfe5f254d3aca4872417fc11660d2d514f0fe4b))


### BREAKING CHANGES

* **lib:** Internal lib structure reorganized

- Created domain-based directory structure:
  * core/ - Infrastructure (db, utils, game-registry, font-sizing, random)
  * i18n/ - Internationalization (i18n, translations, language-context)
  * japanese/ - Japanese domain modules:
    - words/ (words, loader)
    - dates/ (dates)
    - numbers/ (numbers)
    - kanji/ (data)
    - shared/ (input, error-detection, kana-dictionary-loader, kanaDictionary.json, blacklist)
  * theme/ - Theme management (theme-context)

- Added barrel exports (index.ts) for each module
- Updated ~50+ import statements across:
  * Components (~20 files)
  * Hooks (~5 files)
  * Pages (~5 files)
  * Lib files (~15 files)
  * Tests (~5 files)
  * Build scripts (1 file)

- Renamed files for clarity:
  * japanese-words.ts → words/words.ts
  * japanese-dates.ts → dates/dates.ts
  * japanese-numbers.ts → numbers/numbers.ts
  * japanese-input.ts → shared/input.ts
  * kanji-data.ts → kanji/data.ts
  * words-loader.ts → words/loader.ts

Benefits:
- Clear module boundaries by domain
- Improved code discoverability
- Follows domain-driven design principles
- Easier to maintain and extend

Tests: 51 unit tests pass, build successful

# [2.2.0](https://github.com/franprince/japanese-practice/compare/v2.1.3...v2.2.0) (2026-01-19)


### Bug Fixes

* gate mobile fetch until confirmed ([db6db54](https://github.com/franprince/japanese-practice/commit/db6db54ddc61e3e3bb454bfd3e775cf1f89810cd))
* gate mobile wordset fetch until confirmed ([e12212a](https://github.com/franprince/japanese-practice/commit/e12212a81c2618003b58a0784ebc8f5eef247628))
* improve mobile wordset progress reporting ([dda5bb7](https://github.com/franprince/japanese-practice/commit/dda5bb7fb35d7a708dfc0be6015ce8647e11307e))
* improve mobile wordset progress reporting ([bc20d15](https://github.com/franprince/japanese-practice/commit/bc20d158496b1bf6eec8f5c8e08569fac7b0480a))
* improve mobile wordset progress reporting ([b32db56](https://github.com/franprince/japanese-practice/commit/b32db5630d5daf0caf4a983d7c424fd18a8460e3))


### Features

* add mobile wordset confirmation flow ([a3015f6](https://github.com/franprince/japanese-practice/commit/a3015f62fa6d7843fe48b368e049119915048091))
* optimize mobile word filtering ([94c5421](https://github.com/franprince/japanese-practice/commit/94c54214b031af582cbd59917061ca141096869c))

## [2.1.3](https://github.com/franprince/japanese-practice/compare/v2.1.2...v2.1.3) (2026-01-19)


### Bug Fixes

* **cache:** centralize indexeddb management to prevent schema race conditions ([c07b11e](https://github.com/franprince/japanese-practice/commit/c07b11e839d2e5d7ca5a983505ac231d49e52728))
* **cache:** check IndexedDB before network fetch for wordsets ([a57e42d](https://github.com/franprince/japanese-practice/commit/a57e42dc2d4e220d2451bf7b2d460af20eb56335))

## [2.1.2](https://github.com/franprince/japanese-practice/compare/v2.1.1...v2.1.2) (2026-01-18)


### Bug Fixes

* **kanji:** output kanji datasets to public directory ([9f427ea](https://github.com/franprince/japanese-practice/commit/9f427ea54a1bf1d90113cc5175fc26392949a88f))
* **scripts:** prioritize previous kanji dataset during build ([5367e77](https://github.com/franprince/japanese-practice/commit/5367e7794abd61a97cc34d99e0d9da12872d3664))

## [2.1.1](https://github.com/franprince/japanese-practice/compare/v2.1.0...v2.1.1) (2026-01-18)


### Bug Fixes

* **home:** improve light theme compatibility and semantics ([fbda166](https://github.com/franprince/japanese-practice/commit/fbda1661dbef45dc3369f79bdc111ac72a30e3eb))
* **layout:** remove excessive footer margin ([e5b6f50](https://github.com/franprince/japanese-practice/commit/e5b6f507c2ea435f9416a3da9a958393ec7866af))

# [2.1.0](https://github.com/franprince/japanese-practice/compare/v2.0.2...v2.1.0) (2026-01-18)


### Features

* **game-card:** add glassmorphism design for light themes ([4e418da](https://github.com/franprince/japanese-practice/commit/4e418da62c8e89030eafe5393dae89a9f3b4c6c9))
* **theme-switcher:** group themes by dark/light with icons ([387dea7](https://github.com/franprince/japanese-practice/commit/387dea7713056f687fa0433112ec966169092bc7))
* **theme:** add daylight, lavender, and mint light themes ([7f52d1d](https://github.com/franprince/japanese-practice/commit/7f52d1dce6da5f539900481e93195b36113ffd78))

## [2.0.2](https://github.com/franprince/japanese-practice/compare/v2.0.1...v2.0.2) (2026-01-18)


### Bug Fixes

* enforce strict Hepburn romanization for じゃ/じゅ/じょ ([8c1c682](https://github.com/franprince/japanese-practice/commit/8c1c68246037b0368676846777c7625a7758ec30))

## [2.0.1](https://github.com/franprince/japanese-practice/compare/v2.0.0...v2.0.1) (2026-01-17)


### Bug Fixes

* mix hiragana and katakana in both character mode ([fe33581](https://github.com/franprince/japanese-practice/commit/fe335816dbee0b318f112f33a6b5f2a861fd2b20))

# [2.0.0](https://github.com/franprince/japanese-practice/compare/v1.6.0...v2.0.0) (2026-01-17)


### Bug Fixes

* add onRequestOpenSettings handler for better UX ([ce2ac54](https://github.com/franprince/japanese-practice/commit/ce2ac54d8f4bc260c1464a2e766d17679e15a06a))
* improve character selection accuracy in random mode ([598c421](https://github.com/franprince/japanese-practice/commit/598c42165aae48234b1b1a33eca8d0cfe3dc6f2a))


### Features

* add new wordsets ([bae6389](https://github.com/franprince/japanese-practice/commit/bae6389b6b8dda17b8e77a81d0341d217163c711))
* embed version in wordset JSON and simplify file naming ([7def370](https://github.com/franprince/japanese-practice/commit/7def370c49f145d7a325266257ba57cb0af34866))
* implement version-based cache invalidation for wordsets ([6fa5cfe](https://github.com/franprince/japanese-practice/commit/6fa5cfef8b37c7238ab70bdd73c3b121876a5943))
* update wordset API to use embedded version for ETags ([b43230f](https://github.com/franprince/japanese-practice/commit/b43230fa6d0f827994e8af79d14989a88e9e7394))


### BREAKING CHANGES

* Wordset file naming convention changed from wordset-{lang}-v{n}.json to wordset-{lang}.json

# [1.6.0](https://github.com/franprince/japanese-practice/compare/v1.5.0...v1.6.0) (2026-01-17)


### Features

* add lang='ja' tags to all game components for proper font rendering ([4206eca](https://github.com/franprince/japanese-practice/commit/4206ecac87af8411846c0f214e1124e75f068ac7))

# [1.5.0](https://github.com/franprince/japanese-practice/compare/v1.4.0...v1.5.0) (2026-01-17)


### Features

* add reusable utility functions ([5c703f1](https://github.com/franprince/japanese-practice/commit/5c703f1986b3190c11a69af9149e0663a157d90a))
* add useGameScore hook for centralized scoring ([f84d643](https://github.com/franprince/japanese-practice/commit/f84d6432001736cc4bc995c6cd78ab0c92f0181d))
* add useKeyboardNavigation hook ([d252ff4](https://github.com/franprince/japanese-practice/commit/d252ff4ba9fd5e969c53a132a577f5bbf41486f7))

# [1.4.0](https://github.com/franprince/japanese-practice/compare/v1.3.0...v1.4.0) (2026-01-17)


### Features

* add lang='ja' to Japanese text in game components ([56bd292](https://github.com/franprince/japanese-practice/commit/56bd29227543ea14e0e06743f40a08e340a7361d))
* add lang='ja' to Japanese text in UI components ([99b932c](https://github.com/franprince/japanese-practice/commit/99b932c666be0d0c6d6f55a829d1e6e94f6243e6))
* add lang='ja' to Japanese text on home page ([a6a61d1](https://github.com/franprince/japanese-practice/commit/a6a61d10b27154ed89029ee698bda87ea5cfd717))
* sync HTML lang attribute with app language ([8dfd354](https://github.com/franprince/japanese-practice/commit/8dfd3546a8e45ffa81ffc6918581736d53367f2c))

# [1.3.0](https://github.com/franprince/japanese-practice/compare/v1.2.0...v1.3.0) (2026-01-16)


### Features

* add i18n for incorrect characters table ([e49410a](https://github.com/franprince/japanese-practice/commit/e49410a515ff34d1999791d0f9644d1467537af1))
* display top 3 incorrect chars in session summary ([1c2f381](https://github.com/franprince/japanese-practice/commit/1c2f381cf1d5bf5397e59a856927e30c60a7e05a))
* track incorrect characters with romaji in session ([33273f3](https://github.com/franprince/japanese-practice/commit/33273f34fc8fd2fb4615bea4413cae4c7eb04442))
* wire incorrect chars to session summary ([44324f3](https://github.com/franprince/japanese-practice/commit/44324f3db7de101b00c03402956b21ccab17ab5d))

# [1.2.0](https://github.com/franprince/japanese-practice/compare/v1.1.0...v1.2.0) (2026-01-16)


### Features

* add error detection ([ca2d184](https://github.com/franprince/japanese-practice/commit/ca2d184b4fc9bd365de021ee9afb4b7b796a33f7))

# [1.1.0](https://github.com/franprince/japanese-practice/compare/v1.0.0...v1.1.0) (2026-01-15)


### Features

* close custom menu on click outside ([f0b02f2](https://github.com/franprince/japanese-practice/commit/f0b02f21a86add044bf67a16bd101b7267117a35))

# 1.0.0 (2026-01-15)


### Bug Fixes

* correct JSON syntax errors in kanaDictionary ([7483656](https://github.com/franprince/japanese-practice/commit/7483656ff46ff35a846334437c34c9f274fad918))
* **game:** prevent word reload on language switch when session complete ([2164855](https://github.com/franprince/japanese-practice/commit/2164855ba6643079d996564ef41eed3e9279cbeb))
* preload character groups in word game components ([a350f38](https://github.com/franprince/japanese-practice/commit/a350f382195adcaee5e5df7571fdf2836ab1fb00))
* **test:** configure bun test scripts and pre-push hook ([2c74760](https://github.com/franprince/japanese-practice/commit/2c74760199983bdb5e1f966b5cffdf9e23a56ff2))
* **ui:** suppress hydration warning in root layout ([50642be](https://github.com/franprince/japanese-practice/commit/50642be42ba37846fa482a5191a747b806204a2d))


### Features

* add analytics ([7d6e92f](https://github.com/franprince/japanese-practice/commit/7d6e92f151e00d4adda52675b6288b76ef957900))
* add blacklist feature ([6c4cc57](https://github.com/franprince/japanese-practice/commit/6c4cc57fbf4590ef16a66367a8ec2e01f16c195e))
* add dates game ([4409e35](https://github.com/franprince/japanese-practice/commit/4409e35e8db93d51c20b81be02b39cbd73d0683a))
* add english dictionary ([2f7114c](https://github.com/franprince/japanese-practice/commit/2f7114c364a4099825e65beddb4a4f20b3b1af96))
* add footer ([943a53d](https://github.com/franprince/japanese-practice/commit/943a53d6f3d49ae4758d65e7755def9423644839))
* add home button on each page ([e34ca51](https://github.com/franprince/japanese-practice/commit/e34ca512fbec89256e7e019606633e2598231d29))
* add home button on each page ([342052b](https://github.com/franprince/japanese-practice/commit/342052ba87ef80289d88d5e606f37538fdbb8525))
* add i18n ([ef49d34](https://github.com/franprince/japanese-practice/commit/ef49d34b30a9212f087b7c0ff36a8e7f3adbb378))
* add i18n for round counter ([366b1b4](https://github.com/franprince/japanese-practice/commit/366b1b434698621447ee281e5119224a3758ee73))
* add IndexedDB caching for kanji data ([7e35587](https://github.com/franprince/japanese-practice/commit/7e355871826bd227ca6182f945fed1737509fd8d))
* add kanji game ([1f1246e](https://github.com/franprince/japanese-practice/commit/1f1246e41ff5dc7e4b1f969040cf65536bd07696))
* add kanji practice page ([43e65b0](https://github.com/franprince/japanese-practice/commit/43e65b0fce5118db27a06457b2428f9954b398db))
* add lazy loading for kana dictionary ([b0eb9db](https://github.com/franprince/japanese-practice/commit/b0eb9db8cb69dd1cc5730efb1912e9d0e1316384))
* add new dataset ([c7de5de](https://github.com/franprince/japanese-practice/commit/c7de5deab49337493700bc9a97037c7c6aaeffc9))
* add new kanji page to home ([af45e9d](https://github.com/franprince/japanese-practice/commit/af45e9db958ae74779c42e3aa65c5b36077e4f35))
* add new menu on words game ([2ce0498](https://github.com/franprince/japanese-practice/commit/2ce049896349517f7020bf1bae8b361dd589d86d))
* add new numbers game mode ([4b12f57](https://github.com/franprince/japanese-practice/commit/4b12f572b1357492cfbd500520bb2111506fa5fd))
* add new rule to accept は as particle in word game ([8c821d6](https://github.com/franprince/japanese-practice/commit/8c821d615df5fe04287c08d0c2bb42c57ce454a5))
* add pages for each game ([1fe3f3e](https://github.com/franprince/japanese-practice/commit/1fe3f3ee0312737e6360171676c0eb605cc44f6a))
* add semantic release workflow ([26e7f84](https://github.com/franprince/japanese-practice/commit/26e7f84895aa68415e090bb7adcbb0eab3ad5563))
* add session and infinite mode on each game ([c1f310f](https://github.com/franprince/japanese-practice/commit/c1f310ff0fb861c70066567986fdf151ebb5b0c0))
* add shuffle checkbox for number keypad ([379508d](https://github.com/franprince/japanese-practice/commit/379508dfbeba9ad473ffa399b34c825568131c04))
* add speed insights ([d539c27](https://github.com/franprince/japanese-practice/commit/d539c27c1d0d16a03a8578850699d60a985649dc))
* add speed insights ([ffc4539](https://github.com/franprince/japanese-practice/commit/ffc45392efe94a31329c91c40e6e9d3818774cb9))
* add theme switcher ([3b62e56](https://github.com/franprince/japanese-practice/commit/3b62e56c8404451061c87a70c69848cf7ae72786))
* add tooltip with disclaimer when a spanish translation is missing ([38e937d](https://github.com/franprince/japanese-practice/commit/38e937d21de8903aa6ea9111aa207a5a1b8d4691))
* add workers to load words ([28c954d](https://github.com/franprince/japanese-practice/commit/28c954d4e6b5c3c891c1cd846c8b82e1ca12b580))
* adjust dataset selection logic ([fca0b70](https://github.com/franprince/japanese-practice/commit/fca0b70e37086957c4d6296cc065c312aed3ec30))
* adjust gh actions ([79f780f](https://github.com/franprince/japanese-practice/commit/79f780f7057385e2be0ed16c209aea3acc0bf906))
* adjust gh actions node version ([eb13e53](https://github.com/franprince/japanese-practice/commit/eb13e531d95783dc45ec9a6932721033e4f3691f))
* adjust kanji difficulty based on level ([1a822f7](https://github.com/franprince/japanese-practice/commit/1a822f7052704c3b37aa277045e7b39117f2764f))
* adjust kanji level depending difficulty ([d9c8e70](https://github.com/franprince/japanese-practice/commit/d9c8e704daeaedbbc6ebc5eb065a1300eadb0c09))
* adjust kanjiset loading logic ([1ec5247](https://github.com/franprince/japanese-practice/commit/1ec524768d3717d4175b158e728ee6a3adb7e9b0))
* adjust translations ([8612723](https://github.com/franprince/japanese-practice/commit/86127231cd4bcea4492f3b8afe0dbfb70bb993ce))
* allow multi language datasets ([e1e545b](https://github.com/franprince/japanese-practice/commit/e1e545b9a19713a5c318ed331d5dde61949a4d54))
* avoid building wordsets in CI ([e2598ba](https://github.com/franprince/japanese-practice/commit/e2598ba255fa5da973227959be249e0f43c07a44))
* componentize game pages ([5b310b9](https://github.com/franprince/japanese-practice/commit/5b310b93c3a0fe76523546a41a627deb5a329513))
* create remaining rounds component ([36ee27b](https://github.com/franprince/japanese-practice/commit/36ee27bb3ac2f52ce077977117294ece9909f322))
* create session progress hook ([ff2f8e7](https://github.com/franprince/japanese-practice/commit/ff2f8e77936a333e7ec5aa28593d4aca459cd291))
* **dates:** implement hybrid week days mode and fix game logic ([d8b1a8a](https://github.com/franprince/japanese-practice/commit/d8b1a8a6719277b77952abc8f4b4bff49d99287a))
* **e2e:** implement comprehensive Words Game test suite with visual documentation ([5177c9c](https://github.com/franprince/japanese-practice/commit/5177c9ce45da0a9af8c82d3f0f758e5cc67b0670))
* enhance japanese input validation with particle and romaji support ([2566347](https://github.com/franprince/japanese-practice/commit/256634705fe92a501a166f6c721a40d9fc515226))
* get words with both hiragana and katakana ([5e0fd8b](https://github.com/franprince/japanese-practice/commit/5e0fd8bab9ac2d5150af30af06914eef2de3a8fe))
* handle sokuon ([3d554b2](https://github.com/franprince/japanese-practice/commit/3d554b2bdb576d009179143dff6f6dc328a25932))
* implement character mode with toggle and random generator ([23de74d](https://github.com/franprince/japanese-practice/commit/23de74d85cd9d9a588573f0a4be989523fe99139))
* implement ETag caching for wordset API ([7761eff](https://github.com/franprince/japanese-practice/commit/7761eff38d79c924b8b458b9e5303d577de70a79))
* improve date game ([18c0326](https://github.com/franprince/japanese-practice/commit/18c0326fed80c7dfab79576f4c2ed69246fbc54d))
* improve mobile ui ([478e4fa](https://github.com/franprince/japanese-practice/commit/478e4faae5dc463f0dd6b2eaa6ba9705528d0938))
* improve numbers game UI ([50cc359](https://github.com/franprince/japanese-practice/commit/50cc359d81d334d2fd049d42faaac3de0966feb9))
* improve ui ([f5d49f3](https://github.com/franprince/japanese-practice/commit/f5d49f341bbbb95f01709469633c77f8b50762ba))
* kanji game improvements ([11ab3a3](https://github.com/franprince/japanese-practice/commit/11ab3a310dbdc4802238f2d2328d51211fcef6a3))
* minor improvements ([254c901](https://github.com/franprince/japanese-practice/commit/254c90179c88d1dc15964be3cb277c146a831fef))
* mobile ui fixes ([46da1ed](https://github.com/franprince/japanese-practice/commit/46da1edab296322ea8ba46f5af54db5eca8c32f6))
* new features ([9102ddb](https://github.com/franprince/japanese-practice/commit/9102ddb85f1f1c41f50b5bf49e2d5c6d07891382))
* prebuild wordset ([55326f1](https://github.com/franprince/japanese-practice/commit/55326f114f656291628d8e1fd4b18923756a08e4))
* quality of life improvements ([d230166](https://github.com/franprince/japanese-practice/commit/d230166f42a91a51c48d6cb114376f5d75793423))
* refactor app ([46ce3cd](https://github.com/franprince/japanese-practice/commit/46ce3cd22eed55644c271239f51d2c35151f3c49))
* refactor home page ([b2f042a](https://github.com/franprince/japanese-practice/commit/b2f042acaa529c4eb0a12f4bcdc568058aa3af86))
* refactor scaffolding ([519510d](https://github.com/franprince/japanese-practice/commit/519510db5f06adae9d108775d89c556b7d2a0b66))
* show all definitions on the dictionary ([783b05d](https://github.com/franprince/japanese-practice/commit/783b05d8be0a7d92f2decc00da6b2f355962888f))
* show mode names on date game mobile ([f5d7cfc](https://github.com/franprince/japanese-practice/commit/f5d7cfc638449fd3d25363f17aa7153deeb5d118))
* show round number on game page ([aff4ce1](https://github.com/franprince/japanese-practice/commit/aff4ce156a08667673aedae2b0d823a904210762))
* show translated mode labels on mobile ([b9bab1f](https://github.com/franprince/japanese-practice/commit/b9bab1fa6c72f79ff002f19230b9d621e4581342))
* smart wordset generation and english support ([b0e1aa9](https://github.com/franprince/japanese-practice/commit/b0e1aa9b9969dd2d2d30660c69f8beeab7662416))
* store dictionary using git lfs ([fe338f3](https://github.com/franprince/japanese-practice/commit/fe338f3fca97af833a162bd8cdb03fc297c6df9c))
* ui rework ([1545bc8](https://github.com/franprince/japanese-practice/commit/1545bc825d3bf1901aac2d15fed4b3ac054cb5cc))
* update dataset creation scripts ([3edc8b3](https://github.com/franprince/japanese-practice/commit/3edc8b33514c8687740e262829b45f93e10d593e))
* word game improvements ([497c4eb](https://github.com/franprince/japanese-practice/commit/497c4eb655af645b5954f29003ba671a1862a59a))


### Performance Improvements

* add cache-control headers to API routes ([2a84a5a](https://github.com/franprince/japanese-practice/commit/2a84a5a52ce6dc01c27974b047b1210689408003))
* optimize kanji data loading by splitting dataset into chunks ([281a654](https://github.com/franprince/japanese-practice/commit/281a654e790d2dc32f8bd5c5a79014b13024ac8a))
