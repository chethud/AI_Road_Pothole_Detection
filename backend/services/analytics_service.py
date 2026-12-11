from collections import Counter
from datetime import datetime
from services.database_service import SEVERITIES, STATUSES, SOURCES


def filtered(rows, params):
    chosen = []
    for row in rows:
        severity = row.get("verified_severity") or row["estimated_severity"]
        day = row["first_detected_at"][:10]
        query = params.get("q", "").casefold()
        if (row["is_archived"] != (params.get("archived") == "true")
            or params.get("severity") not in ("", None, severity)
            or params.get("status") not in ("", None, row["status"])
            or params.get("source") not in ("", None, row["source_type"])
            or query not in f'{row["pothole_code"]} {row["location_name"]}'.casefold()
            or params.get("start", "") > day or day > (params.get("end") or "9999")
            or params.get("location", "").casefold() not in row["location_name"].casefold()):
            continue
        chosen.append(row)
    return sorted(chosen, key=lambda row: (
        SEVERITIES.index(row.get("verified_severity") or row["estimated_severity"]) if params.get("sort") == "severity" else 0,
        row["first_detected_at"]), reverse=True)


def summarize(rows, interval="daily", history=()):
    severity = {key: 0 for key in SEVERITIES}
    repairs = {key: 0 for key in STATUSES}
    sources = {key: 0 for key in SOURCES}
    trends, observations, locations = Counter(), Counter(), Counter()
    def period(value):
        date = datetime.fromisoformat(value)
        return date.strftime({"daily": "%Y-%m-%d", "weekly": "%G-W%V", "monthly": "%Y-%m"}[interval])
    confidence, duration, priority = [], [], []
    ids = {row["id"] for row in rows}
    for entry in history:
        if entry["pothole_id"] in ids:
            observations[period(entry["detected_at"])] += 1
    for row in rows:
        level = row.get("verified_severity") or row["estimated_severity"]
        severity[level] += 1
        repairs[row["status"]] += 1
        sources[row["source_type"]] += 1
        trends[period(row["first_detected_at"])] += 1
        locations[row["location_name"] or "Unknown"] += 1
        if row["confidence"] is not None:
            confidence.append(row["confidence"])
        if row.get("repaired_at"):
            duration.append((datetime.fromisoformat(row["repaired_at"]) - datetime.fromisoformat(row["first_detected_at"])).total_seconds() / 3600)
        if level == "High" and row["status"] != "Repaired":
            priority.append(row)
    return dict(total=len(rows), severity=severity, repairs=repairs, sources=sources,
                trends=dict(sorted(trends.items())), observations=dict(sorted(observations.items())),
                locations=dict(locations.most_common()), priority=priority[:10],
                completion=round(100 * repairs["Repaired"] / max(1, len(rows)), 1),
                average_confidence=sum(confidence)/len(confidence) if confidence else None,
                average_repair_hours=sum(duration)/len(duration) if duration else None)
