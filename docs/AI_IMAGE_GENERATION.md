# AI image generation for documentary renders

The manual **Next AI Documentary Render** workflow can generate up to four 1920×1080 still backgrounds from prompts supplied one per line. It uses Cloudflare Workers AI model \`@cf/black-forest-labs/flux-2-klein-4b\`. Generated images are used across the intro and script scenes and included in the render artifact.

## One-time setup

In the GitHub repository, open **Settings → Secrets and variables → Actions** and add:

- \`CLOUDFLARE_ACCOUNT_ID\`: your Cloudflare account ID.
- \`CLOUDFLARE_API_TOKEN\`: a Cloudflare API token with the account-level **Workers AI Read** permission (Cloudflare's API also accepts Workers AI Write). The official Workers AI API-token template is the simplest choice.

Never put the token in workflow inputs or source code. If no AI prompts are supplied, generation is skipped and these secrets are not needed. Supplying prompts without the secrets stops the workflow with a setup error.

## Run

Open **Actions → Next AI Documentary Render → Run workflow**. Enter the usual topic and script, then paste up to four image prompts into **AI image prompts**, one prompt per line. Example:

\`\`\`text
Aerial view of a deep ocean trench, stormy blue sea, cinematic documentary photography
An ancient Roman city street at sunrise, historically accurate architecture
A deep-sea anglerfish in its natural habitat, realistic underwater documentary photography
\`\`\`

AI images are generated only when neither a footage URL nor a normal image URL is supplied. Footage and an explicitly supplied image take precedence. Each image is capped at 20 MB; each prompt is capped at 1,800 characters.

Cloudflare documents a free Workers AI allocation of 10,000 Neurons per day. This allowance is shared with other Workers AI usage on the account, so it is not unlimited. Model pricing and limits can change; check [Cloudflare Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) before large batches.

Prompts are currently supplied manually; the system does not yet derive image prompts automatically from narration. Generated images are still backgrounds, not moving stock footage.
