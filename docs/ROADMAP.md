# Next AI Agent roadmap

## Phase 0 — foundation
- [x] Repository and API skeleton
- [x] Configurable OpenAI-compatible model endpoint
- [x] Health check and task-planning endpoint
- [x] CI test workflow

## Phase 1 — coding agent foundation
- [x] Structured tool-planning protocol and allowlist
- [x] Workspace text-file read/write tools
- [x] Path traversal, symlink and file-size protections
- [x] Persistent SQLite job records and status retrieval
- [x] Plan-hash-bound approval endpoint and audit events
- [ ] Isolated execution worker with command allowlists, network controls and resource limits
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

## Current safety boundary

The API can plan work, persist jobs, record approval, and read/write confined UTF-8 workspace files. Approval does not execute code. Do not enable arbitrary shell commands, generated-code execution, tests, or video rendering on the API process. Those capabilities must run in a separately isolated worker.
