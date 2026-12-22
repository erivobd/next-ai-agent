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
- [ ] Real unit/integration test execution in a hardened disposable sandbox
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

The API can plan work, persist jobs, bind approval to both the plan and exact file-change payload, and queue jobs for a separate worker. The worker can create/update confined UTF-8 text files and validate Python syntax without executing code. Docker Compose disables worker networking and applies container resource/security settings. It does not run shell commands, generated programs, test suites, or video renders. Real code/test execution must wait for a hardened disposable sandbox.
