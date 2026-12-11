def severity(box, width, height, settings):
    x1, y1, x2, y2 = box
    ratio = (x2 - x1) * (y2 - y1) / (width * height)
    level = "High" if ratio >= settings["high_severity_threshold"] else (
        "Medium" if ratio >= settings["low_severity_threshold"] else "Low")
    return level, ratio
