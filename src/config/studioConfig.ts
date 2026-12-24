export const STUDIO_CONFIG = {
  appVersion: import.meta.env.VITE_APP_VERSION || '1.0.0',
  repoOwner: 'erivobd',
  repoName: 'next-ai-agent',
  renderWorkflowUrl:
    'https://github.com/erivobd/next-ai-agent/actions/workflows/render-video.yml',
  releasesApiUrl:
    'https://api.github.com/repos/erivobd/next-ai-agent/releases/latest',
  // Set VITE_RENDER_BRIDGE_URL in GitHub Repo Variables once Cloudflare Worker is deployed
  renderBridgeUrl: (import.meta.env.VITE_RENDER_BRIDGE_URL || '').trim().replace(/\/+$/, ''),
};
