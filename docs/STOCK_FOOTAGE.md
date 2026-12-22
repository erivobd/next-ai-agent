# Automatic stock footage

The documentary workflow searches more than one source when automatic footage is enabled:

- **Pixabay**: free stock videos through its official video API.
- **Wikimedia Commons**: videos whose metadata identifies a reusable public-domain or permissive Creative Commons licence (CC0, CC BY, or CC BY-SA). Non-commercial and no-derivatives licences are excluded.

This is a curated multi-source pipeline, not an unrestricted crawler. Each provider's API, licence, attribution, rate-limit and reuse rules are respected. More sources can be added through the same provider interface after their terms and metadata can be verified.

## Visual quality gate

Search keywords and filenames are not treated as proof that a clip matches. Before a candidate is accepted, FFmpeg samples four frames spread across the clip. The configured vision model checks the frames together for topic relevance, prominent watermarks, stock-site/channel logos, promotional slates, advertisements and unrelated scenes. Candidates that fail, score below the relevance threshold, or cannot be scanned are rejected; the downloader tries another result. The scan decision, model, sampled-frame count and reason are saved in `sources.json` alongside the provider, source page, creator and licence details.

The vision check is an automated filter, not a guarantee. Small or subtle logos, brief content between sampled frames, and model mistakes can still escape detection. Always review the final edit and source manifest before publishing. The pipeline never promises that every available video on the internet has been searched.

## Setup

1. Create or sign in to a free Pixabay account and open the [Pixabay API page](https://pixabay.com/api/docs/).
2. Add the Pixabay API key in GitHub **Settings → Secrets and variables → Actions → New repository secret** as `PIXABAY_API_KEY`.
3. Keep the existing `OPENROUTER_BASE_URL` and `OPENROUTER_API_KEY` Actions secrets configured for the Next AI Cloudflare gateway. They are used for Bengali-to-English search terms and visual screening.
4. Optionally set the GitHub Actions repository variable `STOCK_VISION_MODEL` to a vision-capable model supported by the configured gateway. The default is `openrouter/free`; if it cannot process images, candidates fail closed and are not used.

Wikimedia Commons search does not require an API key. Pixabay footage is skipped when `PIXABAY_API_KEY` is not configured; Commons can still supply clips.

## Run

Open **Actions → Next AI Documentary Render → Run workflow** and leave automatic stock footage enabled. Up to six accepted clips are prepared across providers, with per-clip and total size limits. Manual footage and image URLs currently take priority over automatic provider search.

Each clip's attribution and licence details are included in `video/out`'s `sources.json` artifact. Follow the [Pixabay Content License](https://pixabay.com/service/license-summary/) and the individual Commons file licence. CC BY and CC BY-SA require appropriate attribution and compliance with their terms.

## API usage and caching

Pixabay's API documentation currently states a default limit of 100 requests per 60 seconds and requires API responses to be cached for 24 hours. The workflow caches Pixabay search responses and deliberately limits requests and downloads per manually triggered render. Do not use it for bulk harvesting or systematic scraping. See the official [Pixabay API documentation](https://pixabay.com/api/docs/) for current terms and limits.

## Privacy

The workflow sends the documentary title and narration excerpt to the configured model gateway to create search terms. Sampled video frames are also sent to the configured vision model for quality screening. The API keys are read from GitHub Actions secrets and are not written into the rendered video or source manifest.
