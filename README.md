# AI Road Pothole Detection · PotholeWatch

PotholeWatch turns road photos and videos into reviewable pothole detections. Operators can verify locations, track repairs, review past analyses, and turn the record inventory into a field inspection itinerary.

[Watch the demo walkthrough](docs/media/potholewatch-demo.mp4)

## Run locally

Prerequisites: **Node.js 20.9 or newer**, **Python 3.11**, Git, and internet access for the initial dependency installation.

### Windows PowerShell

```powershell
git clone https://github.com/chethud/AI_Road_Pothole_Detection.git
Set-Location AI_Road_Pothole_Detection
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe -m pip install -r backend/requirements-demo.txt
npm ci
.\scripts\install-demo-model.ps1
npm run dev
```

### Linux or macOS

```bash
git clone https://github.com/chethud/AI_Road_Pothole_Detection.git
cd AI_Road_Pothole_Detection
python3.11 -m venv .venv
.venv/bin/python -m pip install --upgrade pip
.venv/bin/python -m pip install -r backend/requirements-demo.txt
npm ci
bash scripts/install-demo-model.sh
npm run dev
```

1. Open [http://localhost:3000](http://localhost:3000).
2. Leave the email blank and sign in with `potholewatch-demo`, or use **Sign up** to create a local account.
3. Open **Image Detection**, upload a road image, and select **Detect potholes**. Detections show a bounding box and confidence when the model finds a candidate.
4. Open **History** to review analyses, including runs with zero candidates. The **Field Run Planner** turns saved records into an ordered list of repair or verification stops.

One command starts the Next.js website and its private Python inference process. Browsers use the public Next.js origin for both the UI and `/api`. Demo mode uses local SQLite and sample records. The model installation is optional for management features and required for real detection. The ONNX download is pinned and checksum-verified. See [model provenance](backend/models/README.md).

## If detection fails on another laptop

Stop the running app, pull the latest commit and install the local demo dependencies. Use the same virtual environment as the app.

```powershell
git pull
.\.venv\Scripts\python.exe -m pip install -r backend/requirements-demo.txt
.\scripts\install-demo-model.ps1
npm run check:model
npm run dev
```

The supplied demo model uses OpenCV DNN on CPU. The model check runs it independently of the website or database. To check a specific file, run `npm run check:model -- "C:\path\to\road.jpg"`. If the check fails, its terminal traceback identifies the failing dependency or model file. If the website reports that the Python service stopped, copy the terminal output including the worker exit code and any Python fault traceback. To capture a log in PowerShell, start the app with `npm run dev 2>&1 | Tee-Object potholewatch-debug.log`, reproduce the error once, and stop with Ctrl+C. The local demo keeps the web server open after a worker exit so it can show the failure. Restart after resolving the cause.

## Build and host

To test the production build locally in Demo Mode:

```bash
npm run build
npm start -- --demo
```

For hosted operation, use a **single Docker service** on a container host. The service exposes port **3000** and runs the Next.js app and the Python inference engine together. Use a host with enough memory for CPU inference, upload requests and background video jobs.

1. Set up Supabase. Apply [schema.sql](database/schema.sql), [policies.sql](database/policies.sql), [storage.sql](database/storage.sql), and [detection_runs.sql](database/detection_runs.sql). Create the administrator and trusted profile using [seed.sql](database/seed.sql). Disable public signup and allow the hosted `/signup` and `/reset-password` redirects as needed.
2. Build the Docker image with `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` as build arguments. Those two values are public browser settings.
3. Supply runtime secrets `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` through the host. Mount a trusted pothole-only model, configure `MODEL_PATH` to its absolute path, and set `MODEL_DEVICE=cpu`. Use `DEMO_MODE=false`.
4. Set the health check to `/api/health`, expose the port supplied by the host or default `3000`, and serve the app over HTTPS for browser camera and GPS permissions. Use a persistent data volume if retaining local runtime files.
5. Use a single running instance for this implementation. In-progress video jobs and pending evidence use process-local state.

The Dockerfile is intended for a container host that runs both Node.js and Python in one service. A static export or front-end-only hosting plan cannot execute this inference pipeline. See the [hosting guide](docs/deployment.md).

## Project layout

| Path | Purpose |
| --- | --- |
| `app/` | Next.js App Router entry points and application shell |
| `src/` | Dashboard, detection, history, map, repairs, and Field Run Planner |
| `backend/` | Private Python inference worker, reports, storage, and data access |
| `database/` | Supabase schema, policies, storage, and setup queries |
| `machine_learning/` | Custom RDD2022 dataset conversion, training, evaluation, and Colab notebook |
| `scripts/` | Single-process entry command and optional demo model installers |
| `docs/` | User guide, deployment notes, and demo video |

## Check the project

```powershell
npm run lint
npm test
npm run build
Push-Location backend
..\.venv\Scripts\python.exe -m pytest -q
Pop-Location
```

For custom weights and training, install `backend/requirements.txt`. For the custom training workflow, see the [RDD2022 training guide](machine_learning/README.md). Video tracking and detections are estimates and can require review. The Field Run Planner uses straight-line distances for ordering and comparison.
