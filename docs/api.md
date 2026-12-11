# API reference

Base URL `http://localhost:5000/api`. Except health and demo login, use an administrator bearer token. Successful JSON uses `success`, `message`, and `data`. Errors use `success=false`, `message`, and `error_code`.

| Method and path | Input and output |
| --- | --- |
| GET /health | Backend version and mode |
| POST /auth/demo | Demo-only JSON password, returns session token |
| GET /auth/profile | Trusted administrator profile |
| POST /auth/logout | Revokes a demo session |
| GET /model/status | Checkpoint availability and loaded classes |
| POST /detect/image, /detect/frame | Multipart file, optional confidence_threshold and iou_threshold |
| POST /detect/video | Multipart file, optional sampling and gps CSV, returns job ID |
| GET /detect/video/{id} | State, progress, counts, duration |
| POST /detect/video/{id}/cancel | Requests job cancellation |
| GET /detect/video/{id}/result | Tracked detections, format, optional download=true |
| POST /detections/save | detection_id and optional location fields, returns record and nearby candidates |
| GET /potholes | Filters, optional page and size, returns items and total |
| POST /potholes | Manual entry with estimated_severity, optional source_type, notes and location |
| GET /potholes/{id} | Record details |
| PATCH /potholes/{id} | notes or is_archived |
| DELETE /potholes/{id} | Permanently removes an archived record and its history |
| PATCH /potholes/{id}/status | JSON or multipart status, repair_notes, optional image file |
| PATCH /potholes/{id}/severity | verified_severity, null to clear |
| PATCH /potholes/{id}/location | latitude, longitude, location_name, location_source, gps_accuracy |
| POST /potholes/{id}/restore | Restore archived record |
| GET /potholes/{id}/history | Detection and repair history |
| GET /dashboard/stats, /dashboard/recent | Summary and activity |
| GET /map/potholes | Located and unknown records |
| GET /analytics/trends, /severity, /repairs, /sources | Operational summary, optional interval daily/weekly/monthly |
| GET /analytics/model | Genuine metrics JSON or null |
| GET /reports/csv, /reports/pdf | Download filtered records |
| GET /settings | Current application preferences |
| PATCH /settings | Validated settings or restore_defaults=true |
| GET /media/{bucket}/{filename} | Administrator-protected JPEG |

List filters include q, severity, status, source, start, end, location, archived and sort=severity. Dates use YYYY-MM-DD and are inclusive UTC dates. Detect responses contain pixel coordinates in left/top/right/bottom order and confidence between zero and one. The settings and model endpoints can return unavailable status until their prerequisites are configured.
