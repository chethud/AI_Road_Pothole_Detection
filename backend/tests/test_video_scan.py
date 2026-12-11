from types import SimpleNamespace

from PIL import Image

from config import DEFAULTS
from services.video_scan import scan_frame


def test_small_feature_crops_remap_and_merge_duplicates():
    calls = []
    boxes = [[70,40,100,70], [70,40,100,70], [], [70,40,100,70], [0,0,20,20]]

    def predict(image, settings, background):
        index = len(calls)
        calls.append(image.size)
        box = boxes[index]
        return ([{"bounding_box":box,"confidence":.9-index*.05}] if box else []), 1

    found = scan_frame(SimpleNamespace(predict=predict), Image.new("RGB",(200,200)),
                       {**DEFAULTS,"small_features":True}, offset=(10,20), frame_size=(300,300))
    assert calls == [(200,200)] + [(120,120)]*4
    assert [row["bounding_box"] for row in found] == [[80,60,110,90],[160,60,190,90],[90,100,110,120]]
    assert all(row["image_width"] == 300 for row in found)
