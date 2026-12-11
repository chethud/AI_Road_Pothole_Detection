# Architecture

```mermaid
flowchart LR
    Input["Upload / camera"] --> API["Flask validation + auth"]
    API --> YOLO["Pillow / OpenCV + YOLOv8n"]
    YOLO --> Review["Bounds, confidence, estimated severity"]
    Review --> GPS["Operator review + location"]
    GPS --> History["Records, observations, evidence"]
    History --> Dashboard["Map, repairs, analytics, reports"]
```

The inference service loads the configured checkpoint lazily and uses a lock to serialize model access. A bounded executor handles recorded videos with polling and cancellation. Camera inference waits for each HTTP request to settle before sending another frame. Video tracking uses one-to-one greedy IoU assignment and accepts brief gaps between sampled frames.

Flask holds pending evidence in a bounded expiring cache. Saved detection IDs become idempotency keys. Nearby points use Haversine distance to suggest review. Matching tracks from the same video session can update the same record. GPS alone does not drive merges. Unknown locations are stored as null values and shown separately from mapped records.

Confidence is model output. Severity is the fraction of the image covered by a box, using 0.02 and 0.08 as configurable prototype cutoffs. Only an administrative verification can set the separately stored verified severity.
