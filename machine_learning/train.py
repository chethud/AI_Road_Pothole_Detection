import argparse
from pathlib import Path
import torch
from ultralytics import YOLO

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Fine-tune a one-class YOLOv8n model.")
    parser.add_argument("--data",type=Path,default=Path(__file__).parent/"dataset/data.yaml")
    parser.add_argument("--model",default="yolov8n.pt")
    parser.add_argument("--device",default="0" if torch.cuda.is_available() else "cpu")
    parser.add_argument("--epochs",type=int,default=50)
    parser.add_argument("--batch",type=int,default=16)
    parser.add_argument("--imgsz",type=int,default=640)
    parser.add_argument("--patience",type=int,default=10)
    parser.add_argument("--seed",type=int,default=42)
    parser.add_argument("--project",default="runs/potholes")
    parser.add_argument("--name",default="yolov8n")
    config = parser.parse_args()
    YOLO(config.model).train(data=str(config.data.resolve()),device=config.device,epochs=config.epochs,
        batch=config.batch,imgsz=config.imgsz,patience=config.patience,seed=config.seed,
        project=config.project,name=config.name,optimizer="auto",plots=True,deterministic=True,
        degrees=5,scale=.35,fliplr=.5,hsv_h=.012,hsv_s=.35,hsv_v=.28,perspective=.0003)
