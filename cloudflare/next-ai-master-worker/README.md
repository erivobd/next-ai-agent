# Next AI Master Worker

One Cloudflare Worker is the control plane for the Android app. It accepts authenticated render/upload requests, dispatches the existing documentary-render GitHub Actions workflow, and reads the matching workflow status. Video rendering remains on GitHub Actions, not inside the Worker.

## Required Cloudflare setup

1. Create or use an R2 bucket named `next-ai-media`. The deploy workflow attempts to create it if it does not exist.
2. Enable public access for that bucket using an R2.dev URL or a custom domain. Set `R2_PUBLIC_BASE_URL` in `wrangler.toml` to that public base URL. Without it, uploaded media URLs and finished-video links cannot be returned.
3. Add these GitHub repository Actions secrets:
   - `CLOUDFLARE_API_TOKEN`: Cloudflare API token with Workers Scripts edit and R2 edit permissions.
   - `CLOUDFLARE_ACCOUNT_ID`: Cloudflare account ID.
   - `NEXT_AI_APP_ACCESS_TOKEN`: a long random app-to-Worker bearer token. Never put this in the Android source.
   - `NEXT_AI_GITHUB_TOKEN`: a GitHub token with permission to dispatch workflows in this repository (classic PAT needs `repo` and `workflow`; fine-grained token needs Actions read/write and repository metadata access).
4. Add these repository Actions secrets if R2 MP4 publishing is wanted:
   - `R2_ACCOUNT_ID`
   - `R2_ACCESS_KEY_ID`
   - `R2_SECRET_ACCESS_KEY`
   Add repository Actions variable `R2_BUCKET_NAME=next-ai-media`.
5. In the repository, open **Actions → Deploy Next AI Master Worker → Run workflow**. The deployment is deliberately manual so it will not fail repeatedly before secrets are configured.

## Routes

- `GET /health`: public health check.
- `POST /render`: authenticated JSON request with `topic`, `script`, and optional media URLs. Returns a job ID.
- `GET /status?id=<job_id>`: authenticated status lookup.
- `POST /upload?kind=voiceover|music|footage|image`: authenticated media upload to R2.

The Android app still needs to be pointed at the deployed Worker URL after the first deployment. Do not remove its current token field or replace the endpoint until the Worker URL and app authentication flow have been verified. For a production multi-user release, replace the shared app token with per-user identity/authentication and rate limits.
