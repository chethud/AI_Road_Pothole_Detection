# Deployment

Use one Docker service for PotholeWatch. The public Next.js server receives browser requests and streams `/api/*` to its private Python inference worker. Run the app on one instance while background jobs and pending evidence remain process-local.

Build with the project URL and anonymous key:

```bash
docker build --build-arg NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT.supabase.co \
  --build-arg NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR_PUBLIC_ANON_KEY \
  -t potholewatch .
```

Use your hosting platform's secret manager, or create an ignored local file named `.env.production.local` for Docker runtime environment values:

```dotenv
SUPABASE_URL=https://YOUR_PROJECT.supabase.co
SUPABASE_ANON_KEY=YOUR_PUBLIC_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY=YOUR_PRIVATE_SERVICE_ROLE_KEY
DEMO_MODE=false
MODEL_PATH=/models/best.pt
MODEL_DEVICE=cpu
```

From a Bash shell with a trusted checkpoint in a local `models/` directory:

```bash
docker run --rm -p 3000:3000 --env-file .env.production.local \
  --mount type=bind,src="$(pwd)/models",dst=/models,readonly \
  --mount type=volume,src=potholewatch-data,dst=/var/potholewatch potholewatch
```

Provision the Supabase project using the migrations in README.md and allowlist the HTTPS site URL and authentication redirects. Point the host health check at `/api/health`. Configure the host's upload and request timeout limits for your media workload. Keep the service-role key exclusively in backend runtime configuration. Use the local demo launcher for isolated synthetic data.

The default base map uses OpenStreetMap tiles. Preserve visible attribution and normal HTTP caching. For sustained production traffic, follow the [OpenStreetMap tile usage policy](https://operations.osmfoundation.org/policies/tiles/).
