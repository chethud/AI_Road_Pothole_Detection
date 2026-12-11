# Model assets

Place the trusted, locally trained pothole-only YOLOv8n checkpoint here as best.pt. Place held-out evaluation output beside it as metrics.json. Restart Flask after replacing weights. Model weights use PyTorch serialization. Load checkpoints only from trusted sources.

## Published model for local demos

Demo Mode uses published-yolov8s.onnx if it exists and there is no configured MODEL_PATH or custom best.pt. The artifact is from [PeterHdd's single-class YOLOv8s model card](https://huggingface.co/peterhdd/pothole-detection-yolov8). Its exported metadata labels class 0 as "0". PotholeWatch maps that class to pothole only for the exact published SHA-256 91dd7de7a110c61314ea19a958fcc85c7b3461cc6d60d87fefc08b41ac6e32c5. The downloaded model is for local verification. The model card lists Apache-2.0 and the export metadata names AGPL-3.0. Resolve the upstream terms before redistribution.

To restore the local model, download [the pinned ONNX export](https://huggingface.co/peterhdd/pothole-detection-yolov8/resolve/da7747e/best.onnx) as backend/models/published-yolov8s.onnx. Verify its checksum with Get-FileHash, install backend requirements, then restart the demo. Custom-model evaluation remains separate.
