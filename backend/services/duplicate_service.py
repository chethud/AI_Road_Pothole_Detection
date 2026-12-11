from services.gps_service import distance

def nearby(rows, lat, lon, radius):
    if lat is None or lon is None:
        return []
    return [row["pothole_code"] for row in rows
            if not row["is_archived"] and row.get("latitude") is not None
            and distance(lat, lon, row["latitude"], row["longitude"]) <= radius]

def iou(first, second):
    left, top = max(first[0], second[0]), max(first[1], second[1])
    right, bottom = min(first[2], second[2]), min(first[3], second[3])
    overlap = max(0, right-left) * max(0, bottom-top)
    areas = sum((box[2]-box[0])*(box[3]-box[1]) for box in (first, second))
    return overlap / max(1, areas-overlap)
