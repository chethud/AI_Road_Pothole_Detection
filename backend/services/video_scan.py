from services.duplicate_service import iou
from services.severity_service import severity


def scan_frame(detector, image, settings, polygon=None, offset=(0, 0), frame_size=None):
    width, height = image.size
    frame_width, frame_height = frame_size or image.size
    regions = [(0, 0, width, height)]
    if settings.get("small_features") and min(width, height) >= 128:
        w, h = round(width * .6), round(height * .6)
        regions.extend((x,y,x+w,y+h) for x in (0,width-w) for y in (0,height-h))
    candidates = []
    for x,y,right,bottom in regions:
        detections, _ = detector.predict(image.crop((x,y,right,bottom)), settings, background=True)
        for item in detections:
            x1,y1,x2,y2 = item["bounding_box"]
            box = [x1+x+offset[0],y1+y+offset[1],x2+x+offset[0],y2+y+offset[1]]
            if polygon is not None:
                import cv2
                center = ((box[0]+box[2])/2,(box[1]+box[3])/2)
                if cv2.pointPolygonTest(polygon,center,False) < 0:
                    continue
            level, ratio = severity(box, frame_width, frame_height, settings)
            candidates.append({**item,"bounding_box":box,"image_width":frame_width,"image_height":frame_height,
                               "estimated_severity":level,"area_ratio":ratio})
    if len(regions) == 1:
        return candidates
    unique = []
    for item in sorted(candidates,key=lambda item:item["confidence"],reverse=True):
        if all(iou(item["bounding_box"],prior["bounding_box"]) < .4 for prior in unique):
            unique.append(item)
            if len(unique) == 300:
                break
    return unique
