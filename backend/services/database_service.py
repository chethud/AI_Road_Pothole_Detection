import json
import sqlite3
from datetime import datetime, timedelta, timezone
from threading import RLock
from uuid import uuid4

SEVERITIES = ("Low", "Medium", "High")
STATUSES = ("Pending", "In Progress", "Repaired")
SOURCES = ("Image", "Video", "Live Camera")


def now():
    return datetime.now(timezone.utc).isoformat()


class Repository:
    """SQLite demo storage or the same transactional operations via Supabase RPC."""

    def __init__(self, path=None, client=None):
        self.client = client
        self.lock = RLock()
        if client is None:
            self.db = sqlite3.connect(path, check_same_thread=False)
            self.db.execute("CREATE TABLE IF NOT EXISTS documents (kind TEXT, id TEXT, body TEXT, PRIMARY KEY(kind,id))")
            if not self.get("meta", "seed"):
                for i, (location, lat, lon) in enumerate([
                    ("Sayyaji Rao Road", 12.3138, 76.6514),
                    ("Hunsur Road", 12.3262, 76.6150),
                    ("JLB Road", 12.3055, 76.6452),
                    ("Bannimantap Road", 12.3377, 76.6548),
                    ("Bogadi Road", 12.3010, 76.6032),
                    ("Kuvempunagar", 12.2828, 76.6242),
                ]):
                    item = record({"location_name": location, "latitude": lat, "longitude": lon,
                                   "estimated_severity": SEVERITIES[(i + 2) % 3], "source_type": SOURCES[i % 3],
                                   "location_source": "Synthetic demo", "is_demo": True}, "demo")
                    observed_at = (datetime.now(timezone.utc) - timedelta(days=i*3)).isoformat()
                    item.update(created_at=observed_at, first_detected_at=observed_at, last_detected_at=observed_at)
                    self.put("potholes", item["id"], item)
                    if i % 3:
                        self.status(item["id"], STATUSES[i % 3], "Synthetic repair activity", None, "demo")
                self.put("meta", "seed", {"initialized": True})

    def rpc(self, operation, **arguments):
        return self.client.rpc(operation, arguments).execute().data

    def get(self, kind, key):
        if self.client:
            result = self.client.table(kind).select("*").eq("id", key).limit(1).execute().data
            return result[0] if result else None
        with self.lock:
            row = self.db.execute("SELECT body FROM documents WHERE kind=? AND id=?", (kind, key)).fetchone()
            return json.loads(row[0]) if row else None

    def all(self, kind):
        if self.client:
            rows = []
            while True:
                batch = self.client.table(kind).select("*").order("id").range(len(rows), len(rows)+499).execute().data
                rows.extend(batch)
                if len(batch) < 500:
                    return rows
        with self.lock:
            return [json.loads(row[0]) for row in self.db.execute("SELECT body FROM documents WHERE kind=?", (kind,))]

    def patch(self, kind, key, fields):
        if self.client:
            return self.client.table(kind).update(fields).eq("id", key).execute().data[0]
        with self.lock, self.db:
            previous = self.get(kind, key)
            value = {**previous, **fields}
            self.write(kind, key, value)
            return value

    def search(self, params, page, size):
        if self.client:
            return self.rpc("search_potholes", filters=dict(params), page_number=page, page_size=size)
        from services.analytics_service import filtered
        rows = filtered(self.all("potholes"), params)
        return {"items": rows[(page-1)*size:page*size], "total": len(rows), "page":page, "size":size}

    def put(self, kind, key, value):
        if self.client:
            return self.client.table(kind).upsert({**value, "id": key}).execute().data[0]
        with self.lock, self.db:
            self.write(kind, key, value)
        return value

    def run_page(self, source, page, size=20):
        offset = (page - 1) * size
        if self.client:
            query = self.client.table("detection_runs").select(
                "id,filename,source_type,status,created_at,completed_at,candidate_count", count="exact"
            )
            if source:
                query = query.eq("source_type", source)
            result = query.order("created_at", desc=True).order("id").range(offset, offset+size-1).execute()
            return {"items": result.data, "total": result.count, "page": page, "size": size}
        condition = "kind=?"
        params = ["detection_runs"]
        if source:
            condition += " AND json_extract(body,'$.source_type')=?"
            params.append(source)
        with self.lock:
            total = self.db.execute(f"SELECT count(*) FROM documents WHERE {condition}", params).fetchone()[0]
            rows = self.db.execute(
                f"SELECT json_remove(body,'$.result') FROM documents WHERE {condition} "
                "ORDER BY json_extract(body,'$.created_at') DESC,id LIMIT ? OFFSET ?", [*params,size,offset]
            )
            return {"items": [json.loads(row[0]) for row in rows], "total": total, "page": page, "size": size}

    def add_demo_account(self, email, account):
        with self.lock, self.db:
            result = self.db.execute(
                "INSERT OR IGNORE INTO documents VALUES (?, ?, ?)",
                ("demo_accounts", email, json.dumps(account)),
            )
            return result.rowcount == 1

    def write(self, kind, key, value):
        self.db.execute("INSERT OR REPLACE INTO documents VALUES (?,?,?)", (kind, key, json.dumps(value)))

    def delete(self, key):
        if self.client:
            self.client.table("potholes").delete().eq("id", key).execute()
            return
        with self.lock, self.db:
            self.db.execute("DELETE FROM documents WHERE kind='potholes' AND id=?", (key,))
            for kind in ("detection_history", "repair_history"):
                self.db.execute("DELETE FROM documents WHERE kind=? AND json_extract(body,'$.pothole_id')=?", (kind,key))

    def status(self, key, status, notes, image, user, verify=False):
        if self.client:
            return self.rpc("change_repair_status", target=key, next_status=status, notes_text=notes, evidence=image, actor=user, verify_repair=verify)
        with self.lock, self.db:
            item = self.get("potholes", key)
            history = {"id": str(uuid4()), "pothole_id": key, "previous_status": item["status"],
                       "new_status": status, "repair_notes": notes, "repair_image_path": image,
                       "updated_by": user, "updated_at": now(), "verified": verify}
            item.update(status=status, updated_at=now(), repaired_at=(item.get("repaired_at") or now()) if status == "Repaired" else None)
            if verify:
                item.update(repair_verified_at=now(), repair_verified_by=user)
            elif status != "Repaired":
                item.update(repair_verified_at=None, repair_verified_by=None)
            self.write("potholes", key, item)
            self.write("repair_history", history["id"], history)
            return item

    def observe(self, item, observation):
        sample = item
        if self.client:
            return self.rpc("save_observation", proposed=item, observation=observation)
        with self.lock, self.db:
            previous = self.get("detection_history", observation["id"])
            if previous:
                return self.get("potholes", previous["pothole_id"])
            existing = next((row for row in self.all("detection_history")
                             if row["detection_session_id"] == observation["detection_session_id"]
                             and observation["tracking_id"] is not None
                             and row["tracking_id"] == observation["tracking_id"]), None)
            if existing and not self.get("potholes", existing["pothole_id"])["is_archived"]:
                item = self.get("potholes", existing["pothole_id"])
                item.update(observation_count=item["observation_count"] + 1, last_detected_at=now())
                if observation["confidence"] > item["confidence"]:
                    item.update({key: value for key, value in sample.items() if key in (
                        "confidence", "bounding_box", "image_width", "image_height", "area_ratio",
                        "original_image_path", "annotated_image_path", "estimated_severity")})
                item["updated_at"] = now()
            observation["pothole_id"] = item["id"]
            self.write("potholes", item["id"], item)
            self.write("detection_history", observation["id"], observation)
            return item


def record(fields, actor):
    identifier = str(uuid4())
    timestamp = now()
    return {"id": identifier, "pothole_code": "PW-" + identifier[:8].upper(), "status": "Pending",
            "created_by": actor, "latitude": None, "longitude": None, "gps_accuracy": None,
            "location_source": "Unknown", "location_verified": False, "location_name": "",
            "confidence": None, "verified_severity": None, "notes": "", "is_archived": False,
            "observation_count": 1, "first_detected_at": timestamp, "last_detected_at": timestamp,
            "created_at": timestamp, "updated_at": timestamp, **fields}
