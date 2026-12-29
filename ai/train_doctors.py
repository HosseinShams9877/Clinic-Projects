"""Fit a weekly operations forecast on the isolated synthetic clinic only."""
import csv
import json
import math
import sqlite3
from pathlib import Path
from statistics import mean, pstdev

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "scratch" / "doctor-ai"
MODEL = ROOT / "src" / "modules" / "doctor-ai" / "model.json"


def hours(value):
    hour, minute = map(int, value.split(":"))
    return hour + minute / 60


def dataset(db):
    # The fixture has one fixed working window every weekday and same-day payments.
    doctors = db.execute("""
        SELECT DISTINCT doctorId FROM appointments WHERE id LIKE 'ai-%'
    """).fetchall()
    for (doctor,) in doctors:
        weekly_hours = sum(hours(end) - hours(start) for start, end in db.execute(
            "SELECT startTime, endTime FROM doctor_working_hours WHERE doctorId=?", (doctor,)))
        visits = db.execute("""
            SELECT a.localDate, a.status, a.customerId,
                   COALESCE((SELECT SUM(amount) FROM payments WHERE appointmentId=a.id),0)
            FROM appointments a WHERE a.doctorId=? AND a.id LIKE 'ai-%'
            ORDER BY a.localDate, a.localTime
        """, (doctor,)).fetchall()
        days = sorted({row[0] for row in visits})[-364:]
        if len(days) != 364 or weekly_hours <= 0:
            raise ValueError("Run the isolated doctor seed first")
        weeks = []
        for start in range(0, 364, 7):
            group = [row for row in visits if days[start] <= row[0] <= days[start + 6]]
            done = [row for row in group if row[1] == "COMPLETED"]
            weeks.append([len(group) / weekly_hours, len({row[2] for row in done}) / weekly_hours,
                          len(done) / len(group), sum(row[3] for row in group) / 10 / weekly_hours])
        for week in range(4, len(weeks)):
            yield week, sum(weeks[week - 4:week], []), weeks[week][-1]


def fit(rows, penalty):
    features = list(zip(*(x for _, x, _ in rows)))
    centers = list(map(mean, features))
    scales = [pstdev(column) or 1 for column in features]
    columns = [[(v - center) / scale for v in col]
               for col, center, scale in zip(features, centers, scales)]
    intercept = mean(y for _, _, y in rows)
    residual = [y - intercept for _, _, y in rows]
    weights = [0.0] * len(columns)
    for _ in range(500):
        largest = 0
        for j, column in enumerate(columns):
            norm = sum(v*v for v in column)
            delta = (sum(v*r for v, r in zip(column, residual)) - penalty*weights[j]) / (norm + penalty)
            weights[j] += delta
            largest = max(largest, abs(delta))
            residual = [r - delta*v for r, v in zip(residual, column)]
        if largest < 0.0001:
            break
    coefficients = [w/s for w, s in zip(weights, scales)]
    return {"weights": coefficients, "bias": intercept - sum(w*c for w, c in zip(coefficients, centers))}


def forecast(model, x):
    return max(0, model["bias"] + sum(w*v for w, v in zip(model["weights"], x)))


def mae(model, rows):
    return round(mean(abs(y - forecast(model, x)) for _, x, y in rows))


def main():
    with sqlite3.connect((DATA / "doctor-ai.db").as_uri() + "?mode=ro", uri=True) as db:
        rows = sorted(dataset(db))
    with (DATA / "weekly.csv").open("w", newline="") as file:
        writer = csv.writer(file)
        writer.writerow(["week"] + [f"{metric}_{lag}" for lag in range(4, 0, -1)
                         for metric in ("bookings_per_hour", "patients_per_hour", "completion", "toman_per_hour")]
                        + ["next_toman_per_hour"])
        for week, x, y in rows:
            writer.writerow([week, *x, y])
    train = [r for r in rows if r[0] < 36]
    validation = [r for r in rows if 36 <= r[0] < 44]
    test = [r for r in rows if r[0] >= 44]
    scores = {p: mae(fit(train, p), validation) for p in (0.1, 1, 5, 20, 100)}
    best = min(scores, key=scores.get)
    model = fit(train + validation, best)
    metrics = dict(split=[len(train), len(validation), len(test)], validationMAE=scores,
                   penalty=best, testMAE=mae(model, test),
                   lastWeekMAE=round(mean(abs(y - x[-1]) for _, x, y in test)))
    assert all(math.isfinite(v) for v in model["weights"])
    MODEL.parent.mkdir(parents=True, exist_ok=True)
    MODEL.write_text(json.dumps({**model, "metrics": metrics}, indent=2) + "\n")
    print(metrics)


if __name__ == "__main__":
    main()
