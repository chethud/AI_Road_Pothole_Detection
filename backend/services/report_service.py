from csv import DictWriter
from io import BytesIO, StringIO
from json import dumps
from xml.sax.saxutils import escape
from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, LongTable
from services.analytics_service import summarize
from services.database_service import now

FIELDS = ("id", "pothole_code", "location_name", "latitude", "longitude", "gps_accuracy", "gps_captured_at",
          "location_source", "location_verified", "confidence", "estimated_severity", "verified_severity",
          "status", "source_type", "observation_count", "first_detected_at", "last_detected_at",
          "repaired_at", "repair_verified_at", "repair_verified_by", "notes", "is_archived", "created_by", "created_at", "updated_at",
          "bounding_box", "image_width", "image_height", "area_ratio", "original_image_path", "annotated_image_path")

def csv_report(rows):
    stream = StringIO()
    writer = DictWriter(stream, fieldnames=FIELDS)
    writer.writeheader()
    for row in rows:
        values = {}
        for key in FIELDS:
            value = row.get(key)
            if isinstance(value, str) and (value.startswith(("\t", "\r", "\n"))
                                          or value.lstrip().startswith(("=", "+", "-", "@"))):
                value = "'" + value
            values[key] = dumps(value) if isinstance(value, list) else value
        writer.writerow(values)
    return BytesIO(stream.getvalue().encode("utf-8-sig"))

def pdf_report(rows, filters, demo):
    stream = BytesIO()
    styles = getSampleStyleSheet()
    table_style = ParagraphStyle("RecordCell", parent=styles["BodyText"], fontSize=9, leading=12)
    def cell(value, style=None):
        return Paragraph(escape(str(value)), style or styles["BodyText"])
    columns = ("pothole_code", "location_name", "estimated_severity", "verified_severity",
               "status", "source_type", "first_detected_at")
    table_rows = [["Record", "Location", "Estimated", "Verified", "Repair", "Source", "Date"]]
    for row in rows:
        table_rows.append([cell((row.get(key) or "")[:10] if key.endswith("_at") else row.get(key) or "-", table_style)
                           for key in columns])
    table = LongTable(table_rows, colWidths=[85, 100, 58, 50, 64, 58, 70], repeatRows=1, style=[
        ("BACKGROUND", (0,0), (-1,0), colors.HexColor("#0F172A")),
        ("TEXTCOLOR", (0,0), (-1,0), colors.white),
        ("ROWBACKGROUNDS", (0,1), (-1,-1), [colors.white, colors.HexColor("#F1F5F9")]),
        ("VALIGN", (0,0), (-1,-1), "TOP"), ("BOTTOMPADDING", (0,0), (-1,-1), 7)])
    stats = summarize(rows)
    story = [Paragraph("PotholeWatch", styles["Title"]),
             Paragraph("AI-Based Road Pothole Detection and Management System", styles["Heading2"]),
             cell(("Synthetic demo report | " if demo else "") + now()[:10]),
             cell("Filters: " + (", ".join(f"{key}={value}" for key, value in filters.items() if value) or "All active records")),
             cell(f"Total records: {len(rows)}")]
    for group in ("severity", "repairs", "sources"):
        story.append(cell(" | ".join(f"{name}: {count}" for name, count in stats[group].items())))
    story.extend([Spacer(1, 18), table])
    def footer(canvas, doc):
        canvas.setFillColor(colors.HexColor("#475569"))
        canvas.drawRightString(doc.pagesize[0] - 65, 40, f"Page {doc.page}")
    SimpleDocTemplate(stream, leftMargin=56, rightMargin=56).build(story, onFirstPage=footer, onLaterPages=footer)
    stream.seek(0)
    return stream
