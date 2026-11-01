---
name: architecture
description: Analyzes existing modules, dependencies, database relationships, API contracts, and architectural trade-offs before changes.
---
# Architecture Review

1. Inspect the repository before proposing an architecture.
2. Map existing modules, entry points, data flow, and dependencies.
3. Preserve working behavior and existing architectural boundaries.
4. Keep the modular monolith unless a concrete requirement justifies another approach.
5. Keep PostgreSQL authoritative for transactional business data.
6. Explain at least two viable approaches when a meaningful trade-off exists.
7. Recommend one approach with explicit reasons and costs.
8. Do not implement changes unless explicitly authorized.
