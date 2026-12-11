# PotholeWatch development checklist

- [x] Inspect the workspace and initialize the React/Vite and Flask applications.
- [x] Create Supabase schema, private storage policies, trusted administrator provisioning and SQL transactions.
- [x] Implement the authenticated API and isolated SQLite demo provider.
- [x] Implement RDD2022 conversion, YOLOv8n training, Colab workflow, evaluation and model installation handling.
- [x] Implement image review, background video processing and live camera capture.
- [x] Implement GPS association, severity estimates, short-session tracking, nearby review and idempotent saves.
- [x] Implement dashboard, map with marker clustering, filtered records and repair management.
- [x] Implement operational analytics, separate model metrics, CSV and PDF reports, settings and configuration validation.
- [x] Add setup scripts and architecture, API, database, user and deployment documentation.
- [x] Run backend tests, frontend tests, frontend lint and production build.
- [x] Run local browser demonstration and local PostgreSQL migration and transaction smoke checks.
- [x] Render and visually inspect reports with single- and multiple-page tables.

## Verified locally

- Backend Pytest: 11 passed. This includes a real OpenCV video decode and encode exercise with mocked YOLO predictions, live frame session matching, and rejection when trained weights are missing.
- Isolated CPU environment: package compatibility and Python imports passed. OpenCV uses the FFmpeg writer explicitly so the Windows native codec fallback is avoided.
- Frontend Vitest: 6 passed. ESLint and the Vite production build passed.
- Browser smoke in headless Edge: demo sign-in, database dashboard, record search, repair update and verification, repair history, PDF download, settings, missing-model handling and sign-out.
- Local PostgreSQL: all four SQL files applied with stubbed Auth and Storage schemas. Paginated search, change-repair transaction, observation merging and retry idempotency passed.
- PDF: one-page sample and a four-page layout fixture rendered with Poppler. Record identifiers and dates remain on one line. Later pages repeat table headers and page numbers.

## External prerequisites

- [ ] Provision a Supabase project and administrator. Verify hosted login, password recovery, direct access restrictions and evidence storage with real credentials.
- [ ] Obtain labeled RDD2022 source archives. Train and evaluate a genuine checkpoint in a GPU environment with sufficient storage. Confirm behavior with the actual `best.pt` and its metrics.
- [ ] Test on physical laptop and smartphone cameras with HTTPS, user-granted location permissions and real GPS samples.
- [ ] Deploy to the selected hosting accounts and verify HTTPS, CORS, storage, resource limits and password recovery links.

## Implementation choices and limits

- Common pages and components share module files. The on-disk project map is in README.md.
- The repair board uses accessible status selectors. Repairs can be reopened and verified.
- IoU tracking is lightweight and can split or confuse physical potholes. GPS proximity flags candidates for review.
- Video jobs and video output are temporary and process-local. Persisted observation evidence uses private JPEG storage. The video bucket is provisioned for future durable video retention.
- Production list pagination and search run in PostgreSQL. Whole-range dashboard, reports and map aggregation read filtered datasets in the application and target the academic workload.
- The map depends on tile connectivity. The app can still show stored coordinates when tiles fail.
