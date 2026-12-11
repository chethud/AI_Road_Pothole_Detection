from uuid import UUID
from uuid import uuid4
from werkzeug.exceptions import NotFound

BUCKETS = {"pothole-images", "pothole-videos", "repair-evidence"}

class Storage:
    def __init__(self, root, client):
        self.root, self.client = root, client

    def write(self, bucket, data, suffix="jpg"):
        filename = f"{uuid4()}.{suffix}"
        if self.client:
            self.client.storage.from_(bucket).upload(filename, data, {"content-type": "image/jpeg"})
        else:
            directory = self.root / bucket
            directory.mkdir(parents=True, exist_ok=True)
            (directory / filename).write_bytes(data)
        return f"{bucket}/{filename}"

    def read(self, path):
        bucket, _, filename = path.partition("/")
        try:
            stem, suffix = filename.split(".")
            if bucket not in BUCKETS or suffix != "jpg" or str(UUID(stem)) != stem:
                raise ValueError
        except ValueError:
            raise NotFound() from None
        if self.client:
            return self.client.storage.from_(bucket).download(filename)
        try:
            return (self.root / bucket / filename).read_bytes()
        except FileNotFoundError:
            raise NotFound("Evidence unavailable.") from None
