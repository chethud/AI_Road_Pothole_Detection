import argparse
import json
from pathlib import Path
from ultralytics import YOLO

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Evaluate a trained model on the held-out RDD2022 split.")
    parser.add_argument("--weights",type=Path,required=True)
    parser.add_argument("--data",type=Path,default=Path(__file__).parent/"dataset/data.yaml")
    parser.add_argument("--output",type=Path,required=True)
    parser.add_argument("--device",default="cpu")
    args = parser.parse_args()
    model = YOLO(str(args.weights))
    if model.task != "detect" or list(model.names.values()) != ["pothole"]:
        parser.error("Expected a single-class pothole detection model.")
    result = model.val(data=str(args.data.resolve()),split="test",device=args.device,plots=True,
                       project=str(args.output.parent/"evaluation"),name="test")
    precision, recall = float(result.box.mp),float(result.box.mr)
    latency = float(result.speed["inference"])
    metrics = {"precision":precision,"recall":recall,
               "f1_score":2*precision*recall/(precision+recall) if precision+recall else 0,
               "mAP_50":float(result.box.map50),"mAP_50_95":float(result.box.map),
               "inference_ms":latency,"inference_images_per_second":1000/latency if latency else None,
               "split":"test","device":args.device,"weights":args.weights.name}
    args.output.parent.mkdir(parents=True,exist_ok=True)
    args.output.write_text(json.dumps(metrics,indent=2,allow_nan=False),encoding="utf-8")
    print(json.dumps(metrics,indent=2))
