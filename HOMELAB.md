# Homelab fork of StealthHumanizer

This repository is upstream [`rudra496/StealthHumanizer`](https://github.com/rudra496/StealthHumanizer)
plus a small deployment patch. The patch makes the app talk **only** to the
in-cluster LiteLLM proxy. Everything else in this repo is upstream's code.

## Deployment contract

| Item | Value |
| --- | --- |
| Image | `ghcr.io/wrightbuilt/stealth-humanizer` (`X.Y.Z`, `sha-<commit>`, `edge` = main) |
| Port | 3000, runs as UID 1000, works with `readOnlyRootFilesystem` + writable `/tmp` |
| Probe | `GET /api/healthz` returns 200 `{"status":"ok"}` |
| `STEALTHHUMANIZER_PROVIDER_API_KEY` | LiteLLM key (required; requests fail with 500 without it) |
| `STEALTHHUMANIZER_PROVIDER` | default provider slot, `openai` (or `vllm`) |
| `GOOGLE_TRANSLATE_API_KEY` | optional; enables Stealth Pro Academic via Google Cloud Translation (Basic v2) |
| Egress | `litellm.ai-proxy.svc.cluster.local:4000`; plus `translation.googleapis.com:443` only if `GOOGLE_TRANSLATE_API_KEY` is set |

Provider slots (ids kept from upstream so config stays stable):

- `openai`: LiteLLM role alias `chat-extract`
- `vllm`: LiteLLM role alias `chat-synth`

Any API key sent by the browser is ignored. Every other provider is rejected
with 400.

Stealth Pro Academic (`pro-academic`) is the one exception, and it is opt-in.
When `GOOGLE_TRANSLATE_API_KEY` is set, the server accepts it and the UI offers
it. It runs upstream's in-process academic inversion. Its cross-lingual pivot
calls only `https://translation.googleapis.com/language/translate/v2`, with the
key in the `X-Goog-Api-Key` header and redirects refused. If translation fails,
it falls back to local transforms. When the key is unset, `pro-academic` is
rejected with 400 and hidden.

## Where the patch lives

- `lib/providers.ts`: `LITELLM_CHAT_URL`, `LITELLM_PROVIDER_IDS`, the two slot
  entries, `PROVIDERS` filtered to them, and `fetchWithRetry` refusing every
  other origin.
- `lib/server/resolve-provider.ts`: server-side provider and key resolution,
  used by every LLM route.
- `lib/server/providers-runtime.ts`: refuses disabled providers before the
  CLI-runner (`claude-code`, `codex`) branches.
- `lib/server/rudra-free.ts`, `lib/gptzero.ts`: external engines turned into
  no-network stubs (same exports as upstream).
- `lib/academic-inversion.ts`: the translation pivot uses Cloud Translation v2
  (opt-in, see above) instead of upstream's unofficial GTX endpoint.
- `app/page.tsx` (server) passes `academicEnabled` to `components/HomePage.tsx`
  (upstream's client `app/page.tsx`, moved).
- `lib/postprocess.ts`: `scrubAIText` keeps only its cliché scrub. Upstream's
  pronoun-transform list (I -> "the writer", you -> "readers", ...) is removed:
  it broke grammar ("The writer'm") and erased the author's person.
  `tests/unit/scrub-ai-text.test.ts` pins this; re-check it on upstream syncs.
- UI: `components/Humanizer.tsx`, `BatchHumanizer.tsx`, `Settings.tsx`,
  `Footer.tsx`, `app/page.tsx`; CSP in `next.config.js` (`connect-src 'self'`).
- `tests/unit/homelab-lock.test.ts`, `tests/unit/academic-translate.test.ts`: the contract as tests.
- `Dockerfile`, `.dockerignore`, `app/api/healthz`, `.github/workflows/ci.yml`.

## Syncing upstream

`git fetch upstream && git merge upstream/master`, take upstream's side for app
code, then re-check the files above. `tests/unit/homelab-lock.test.ts` and the
CI smoke test (a `rudra-free` request must get 400) catch most regressions.
Also grep for new `fetch(` call sites and external URLs.

## Releasing

1. Set `version` in `package.json` (and the lockfile: `npm version X.Y.Z --no-git-tag-version`) and merge.
2. Push tag `stealth-humanizer@X.Y.Z` on that commit (not `vX.Y.Z`: this repo carries
   upstream's `v*` tags). CI checks the tag matches `package.json`,
   publishes `:X.Y.Z` and `:sha-<commit>`, and creates the GitHub release with
   the image index digest.
