# Database and storage

Run schema.sql, policies.sql, and storage.sql in a new Supabase project. The migration creates profiles, potholes, detection_history, repair_history, detection_sessions and app_settings, with UUID keys, checks and access restrictions. Repair updates and their history use one PostgreSQL function and transaction. The observation function serializes matching session writes and uses idempotency keys.

Confirm the administrator email in Auth and run the query in seed.sql with that address. Only a trusted operator can change profiles.role. The browser uses Supabase Auth to obtain a bearer session and Flask verifies it with Supabase before authorizing a request. The browser is blocked from direct writes to application tables and private buckets. Evidence is streamed through Flask after administrator authorization.

In Demo Mode a separate SQLite file contains synthetic Mysuru records. Demo passwords are local to the application and demo sessions expire after eight hours. Repair and detection history cascade when a record is deleted. Media objects are retained and can be reviewed for separate retention or cleanup. Archive is reversible and preferred for invalid records.
Demo Mode supports local email and password accounts at /signup. The shared demo password also works from /login when the email field is empty. For invited Supabase operators, provision the trusted administrator profile and send the invitation with a redirect to the allowlisted frontend /signup URL.
