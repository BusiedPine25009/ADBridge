"""Run deterministic tests against the standalone support queue executable."""
import json
import subprocess
import sys

exe = sys.argv[1] if len(sys.argv) > 1 else "./adbridge-support"
now = 1_700_172_800


def ticket(id, category="technical", status="new", age=0, priority=None, first=None, resolved=None):
    created = now - age
    return dict(id=id, category=category, status=status, priorityOverride=priority,
                createdAt=created, waitingSince=created, firstResponseAt=first, resolvedAt=resolved)


def run(tickets, valid=True):
    result = subprocess.run([exe], input=json.dumps(dict(now=now, tickets=tickets)), text=True,
                            capture_output=True, timeout=5, check=False)
    if not valid:
        assert result.returncode != 0 and not result.stdout, result.stdout
        return
    assert result.returncode == 0, result.stderr
    return json.loads(result.stdout)


data = run([
    ticket("below", "access", age=43199),
    ticket("boundary", "access", age=43200),
    ticket("escalated", "access", age=86400),
    ticket("manual", "other", age=14400, priority="critical"),
    ticket("waiting", "login", "waiting", age=172800),
    ticket("resolved", "platform", "resolved", age=3600, first=now-3000, resolved=now),
    ticket("b", age=1),
    ticket("a", age=1),
])
items = data["items"]
assert [item["id"] for item in items] == [
    "escalated", "manual", "boundary", "below", "a", "b", "waiting", "resolved"
]
by_id = {item["id"]: item for item in items}
assert by_id["escalated"]["recommendedPriority"] == "critical"
assert by_id["manual"]["recommendedPriority"] == "low"
assert by_id["manual"]["effectivePriority"] == "critical"
assert by_id["boundary"]["overdue"] and not by_id["below"]["overdue"]
assert not by_id["waiting"]["overdue"]
stats = data["stats"]
assert stats["overdueCount"] == 3
assert stats["averageResponseMinutes"] == 10
assert stats["averageResolutionMinutes"] == 60
assert stats["categoryCounts"]["access"] == 3 and stats["statusCounts"]["new"] == 6
assert run([])["stats"]["averageResponseMinutes"] is None
run([ticket("dup"), ticket("dup")], False)
run([ticket("bad", category="invalid")], False)
run([ticket("bad", status="invalid")], False)
run([ticket("bad", priority="invalid")], False)
run([ticket("bad", age=-1)], False)
print("PASS: queue ranking, stable ties, escalation, manual priority, deadline boundary, statistics, invalid data")
