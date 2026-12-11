# PotholeWatch development

Keep frontend, backend, database and model development separate. Preserve the API envelopes and the trusted administrator check. Demo data belongs only in the isolated local provider. Real inference requires pothole-only weights. Keep private evidence, model checkpoints, GPS data and secrets outside source control.

Run backend pytest from backend/ and npm test, lint and build from the repository root after relevant changes. Record externally blocked checks in PROGRESS.md.
