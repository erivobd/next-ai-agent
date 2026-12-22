# Next AI Agent roadmap

## Phase 0 — foundation
- [x] Repository and API skeleton
- [x] Configurable OpenAI-compatible model endpoint
- [x] Health check and task-planning endpoint
- [x] CI test workflow

## Phase 1 — coding agent foundation
- [x] Structured tool-planning protocol and allowlist
- [x] Confined workspace text-file read/write
- [x] Path traversal, symlink and file-size protections
- [x] Persistent SQLite job records and plan-hash approval
- [x] Exact file-change payload hash approval
- [x] Separate worker process with network disabled in Docker Compose
- [x] Resource limits, non-root identity and dropped Linux capabilities
- [x] Approved file creation/update and Python syntax validation
- [x] Coding-model generation of reviewable file patches
- [x] Opt-in pytest execution in disposable, network-disabled gVisor (`runsc`) containers with resource/time/file limits\n- [x] GitHub-hosted ephemeral cloud runner for branch/PR tests, using a network-disabled Docker test container
- [ ] Per-user identity, quotas and authorization

## Phase 2 — video agent
- [ ] Documentary brief and scene-plan schema
- [ ] Remotion project template and project generator
- [ ] Asset manifest with licensing metadata
- [ ] Isolated render worker and progress events
- [ ] Audio/video QA and bounded repair loop

## Phase 3 — integrations
- [ ] Provider health checks, usage budgets and improved semantic routing
- [ ] GitHub branch/PR integration with explicit approval
- [ ] Cloudflare job queue and object storage
- [ ] Android client and job coordination
- [ ] Multi-user authentication and quotas

## Current execution boundary

The API can plan work, persist jobs, bind approval to both the plan and exact file-change payload, and queue jobs for a separate worker. The worker can create/update confined UTF-8 text files and validate Python syntax without executing code. Docker Compose disables worker networking and applies container resource/security settings. It does not run arbitrary shell commands or video renders. Test execution is available in two forms: the opt-in gVisor runner on a dedicated Docker host, and the GitHub-hosted ephemeral VM workflow for code committed to a branch/PR. The latter does not yet accept arbitrary workspaces directly from a deployed API.


## v0.9 disposable test execution

Python-bearing jobs can optionally run pytest in a fresh container created by the worker. The sandbox image is built separately from `Dockerfile.sandbox`. The runner requires `SANDBOX_ENABLED=true` and the Docker `runsc` runtime; it fails closed if gVisor is not selected. Each container has no network, no host mounts, a read-only root, a non-root UID, no Linux capabilities, no-new-privileges, tmpfs-only writable paths, and fixed memory/CPU/PID/time/file-count/file-size limits. It is forcibly removed after completion.

The worker's Docker socket access is privileged. Run it only against a dedicated sandbox Docker host/VM with gVisor installed. Do not use a shared/public Docker host. This implementation is not a multi-tenant security guarantee. Test failures do not roll back files already written to the project workspace. Test dependencies must already exist in the sandbox image; network/package installation is intentionally unavailable.


## v0.9 cloud runner addition

The `.github/workflows/cloud-sandbox.yml` workflow runs for pull requests targeting `main` and supports manual dispatch. It uses a temporary GitHub-hosted VM and runs the repository test suite inside a Docker container with network disabled, no secrets, no persisted checkout credentials, read-only source mount, non-root UID, dropped capabilities, no-new-privileges and fixed resource/time limits. The VM is discarded after the workflow. This is VM-backed isolation, not gVisor. GitHub Actions quotas and terms apply.

Remaining integration: a deployed API must securely upload or publish an approved project snapshot, dispatch the workflow, and retrieve its result. The current SQLite job queue and local workspace are not remotely accessible to GitHub-hosted runners. Do not claim arbitrary API jobs can already be run in the cloud.
