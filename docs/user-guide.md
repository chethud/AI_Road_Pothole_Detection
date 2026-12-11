# Operator guide

- **Image detection** accepts JPG, PNG and WEBP. Upload a road photo, adjust the confidence cutoff, compare the annotated image, and select the detections to save. Device GPS and EXIF require explicit selection. Leave the coordinates blank to record an unknown location.
- **Video detection** accepts MP4, AVI and MOV when the local codec can decode them. Sampling every five frames is the default. Upload optional CSV with the columns `seconds,latitude,longitude,gps_accuracy`. Points within two seconds of a sampled track frame can be used after opting in. Manual coordinates override aligned coordinates. If output falls back to AVI, download it.
- **Live detection** uses the browser's front or rear camera. Start the camera, optionally enable GPS tracking, then start detection. Samples older than ten seconds or less accurate than 50 meters are excluded from live saving. Pause to stop inference and GPS watch. Stop the camera to release camera tracks. Treat camera location as approximate.
- **Map and records** can filter by dates, status, source and severity. Click a record to open evidence and edit its location via coordinates or a map point. Archived records can be restored or permanently deleted.
- **Repair management** shows Pending, In Progress and Repaired columns. Use Update repair to change status, add notes, and upload a completion image. Open the detail screen to inspect history or reopen a repair.
- **Analytics and reports** use the selected records. Test-set evaluation appears separately when metrics.json is installed.

For smartphone use, serve the frontend and API through trusted HTTPS endpoints, configure the frontend API URL and backend origin allowlist, then open the frontend on the phone and grant camera or location permission as prompted. Use a stationary device. Camera and GPS may be blocked by insecure origins, browser permissions or OS privacy settings.

## Inspection Desk

Open the Inspection Desk from the dashboard or sidebar. Start an image, video, or live inspection from its capture shortcuts. Saved detections link directly to location review. The desk lists unverified locations, open repairs in severity order, and completed repairs awaiting verification. Select a record to jump to the relevant editor. Reopen the desk to see the latest queue after a save.

### Excluding video background

Scrub to a representative frame and choose **Draw road area**. Place 3–12 points in order along the road edges, close with **Finish drawing**, then review the outline at other points in the clip. Only detections centered in the selected polygon enter the output. The crop also gives small road features more room in the model input. The polygon stays fixed on screen, so use shorter sections if the camera moves enough for the road to leave it. Lower the video confidence threshold to review faint candidates, then select true potholes individually before saving.

## Detection History

History shows image and video analysis runs, including zero-candidate results and candidates that were never submitted to the pothole inventory. It keeps image previews, video frame evidence and detection details after the temporary video download expires. The existing pothole record history still shows saved observations and repair updates. Apply database/detection_runs.sql in Supabase to enable the new history table.

New video jobs produce browser-playable H.264 MP4 when the included PyAV encoder is available. AVI remains the fallback. An AVI source may still be processed even if the browser cannot preview it for road-area selection.

## Present the Field Run Planner

1. Run one image or video analysis and open it from **History**. Show the difference between a model candidate and a pothole record that an operator has reviewed.
2. Open **Inspection Desk** and select **Plan a field run**. Point out the numbered map and severity-first itinerary built from the workspace records.
3. Pick a new starting point and switch to **Nearest next stop**. Compare the order and straight-line distance with the severity-first plan. Use the stop limit to build a short run.
4. Mark a stop visited, open the record in its own tab, and show repair evidence or the verification action. Visit marks in the planner are separate from the repair status saved in the record.
5. Switch to **Verify completed repairs** and export the itinerary CSV. Explain that location verification, prioritization and repair follow-up are the application contribution. The Haversine lines estimate direct distance and do not calculate driving directions.
