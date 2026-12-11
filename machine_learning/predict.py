import argparse
from ultralytics import YOLO

if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Run a verified pothole-only weight file on local evidence.")
    parser.add_argument("source")
    parser.add_argument("--weights",required=True)
    parser.add_argument("--conf",type=float,default=.5)
    parser.add_argument("--device",default="cpu")
    args = parser.parse_args()
    model = YOLO(args.weights)
    if model.task != "detect" or list(model.names.values()) != ["pothole"]:
        parser.error("Expected pothole-only trained weights.")
    for _ in model.predict(args.source,conf=args.conf,device=args.device,save=True,stream=True):
        pass
