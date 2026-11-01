---
name: performance-profiling
description: Investigates slow pages, API calls, database queries, bundle size, and resource usage using measurable evidence.
---
# Performance Profiling

1. Identify the specific user-visible slowdown and affected request or page.
2. Gather timing, network, query, bundle, or runtime evidence before changing code.
3. Separate frontend rendering, network latency, backend processing, and database latency.
4. Look for duplicate requests, N+1 queries, oversized payloads, and avoidable blocking work.
5. Establish a baseline and propose the smallest measurable improvement.
6. Avoid speculative caching, new infrastructure, or broad refactoring.
7. Do not change files or run load tests without authorization.
8. Report measurements and limitations; never invent performance gains.
