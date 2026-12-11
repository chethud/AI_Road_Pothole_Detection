# RDD2022 training

Download RDD2022 from the [official Figshare dataset](https://figshare.com/articles/dataset/RDD2022_-_The_multi-national_Road_Damage_Dataset_released_through_CRDDC_2022/21431547) or the [challenge site](https://crddc2022.sekilab.global/data/). Cite Arya et al., *RDD2022: A multi-national image dataset for automatic Road Damage Detection*. The official Figshare release lists CC BY 4.0. Follow the license and attribution terms accompanying the specific distribution you use. The complete Figshare download is 12.36 GB. Review [Ultralytics licensing](https://www.ultralytics.com/license) before redistributing models or deploying the application.

Extract the top-level archive and country archives. The converter recognizes country/train/images paired with country/train/annotations/xmls. Unlabeled challenge test images are skipped. VOC objects labeled D40 become class 0 and labeled non-D40 images become negatives. Repeated bytes are deduplicated. Perceptual matches within three difference-hash bits and nearby sequential filename blocks are grouped. The 70/20/10 targets are approximate because groups are indivisible. Review route metadata manually if available.

From the workspace root with dependencies installed:

```powershell
python machine_learning/prepare_dataset.py D:\Datasets\RDD2022
python machine_learning/train.py --device 0
python machine_learning/evaluate.py --weights runs/potholes/yolov8n/weights/best.pt --output backend/models/metrics.json
Copy-Item runs/potholes/yolov8n/weights/best.pt backend/models/best.pt
python machine_learning/predict.py path/to/road.jpg --weights backend/models/best.pt
```

Omit the device override for GPU autodetection and CPU fallback. On a small GPU reduce the batch to 8 or 4. Training saves best and last checkpoints, training curves, confusion matrix, and results CSV. The held-out evaluation writes separate plots and measured metrics. Keep metrics.json paired with the exact weight checkpoint. The [Colab notebook](notebooks/pothole_training.ipynb) covers the equivalent workflow.
