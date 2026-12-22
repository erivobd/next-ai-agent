# Automatic stock footage

The documentary workflow can automatically find up to six landscape MP4 clips from Pexels.

## Setup

1. Create a free Pexels account and request an API key from the Pexels API page.
2. In GitHub, open **Settings → Secrets and variables → Actions → New repository secret**.
3. Add `PEXELS_API_KEY` with the key from Pexels.
4. For best search quality with Bengali scripts, configure the existing `OPENROUTER_BASE_URL` and `OPENROUTER_API_KEY` repository secrets. These should point to the authenticated Next AI Cloudflare gateway. The model converts the title and narration into short English visual search queries. If the gateway is unavailable, the workflow falls back to the title.

## Run

Open **Actions → Next AI Documentary Render → Run workflow** and leave **Automatically find up to six matching free Pexels video clips** enabled.

Manual footage and image URLs take priority. When no manual media is supplied, the workflow downloads suitable Pexels MP4 clips and assigns them across the intro and narration scenes. Up to six clips are downloaded, each capped at 25 MB, with a total cap of 120 MB. If the Pexels key is missing, the API is unavailable, or no matching clips are found, the render continues with available AI images or the built-in background.

A `sources.json` manifest records the Pexels page URL, search query and creator profile for each clip. The rendered scenes display a small “Footage via Pexels” creator credit, and the manifest is included with the render artifact. Review the source manifest and the footage suitability before publishing. Pexels provides free-to-use media under its license; check the current [Pexels license](https://www.pexels.com/license/) and applicable restrictions before publication. The workflow uses the current `/v1/videos/search` API endpoint.

## Privacy and cost

The workflow sends the documentary title and up to 9,000 characters of narration to the configured model gateway only to produce search terms. It then sends those English search terms to Pexels. The Pexels API is free within its published rate limits; API availability and quotas are controlled by Pexels. No API key should be placed in the workflow inputs or committed to the repository.
