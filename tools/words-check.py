"""Check (and with --fix, tidy) words/words.json.

    python tools/words-check.py         # report problems, exit 1 if any
    python tools/words-check.py --fix   # also sort the list and fill missing optional fields

Sorting is newest first, then A to Z, so a contributor can append anywhere.
"""
import datetime
import json
import pathlib
import sys

PATH = pathlib.Path(__file__).resolve().parent.parent / "words" / "words.json"
REQUIRED = ["word", "pos", "definition", "synonyms", "antonyms", "familiarity", "added", "added_by", "written_by"]
OPTIONAL = ["pronunciation", "example", "etymology", "note", "seen_in"]
ORDER = ["word", "pos", "pronunciation", "definition", "example", "etymology",
         "synonyms", "antonyms", "familiarity", "note", "seen_in", "added", "added_by", "written_by"]
FAMILIARITY = {"new", "seen rarely"}


def main():
    fix = "--fix" in sys.argv
    try:
        data = json.loads(PATH.read_text(encoding="utf-8"))
    except json.JSONDecodeError as e:
        print(f"{PATH.name}: not valid JSON: {e}")
        return 1

    words = data.get("words")
    if not isinstance(words, list):
        print('words.json needs a top-level "words" array')
        return 1

    problems, seen = [], {}
    for i, w in enumerate(words):
        name = w.get("word") or f"entry {i + 1}"
        for key in REQUIRED:
            if key not in w or w[key] in ("", None):
                problems.append(f"{name}: missing {key}")
        for key in ("synonyms", "antonyms"):
            if key in w and not (isinstance(w[key], list) and all(isinstance(s, str) for s in w[key])):
                problems.append(f"{name}: {key} must be a list of strings")
        if w.get("familiarity") and w["familiarity"] not in FAMILIARITY:
            problems.append(f'{name}: familiarity must be one of {sorted(FAMILIARITY)}')
        try:
            datetime.date.fromisoformat(str(w.get("added", "")))
        except ValueError:
            problems.append(f"{name}: added must be a date like 2026-12-12")
        unknown = set(w) - set(ORDER)
        if unknown:
            problems.append(f"{name}: unknown field(s) {sorted(unknown)}")
        key = str(w.get("word", "")).strip().lower()
        if key in seen:
            problems.append(f"{name}: duplicate of entry {seen[key] + 1}")
        seen[key] = i

    if fix:
        tidy = []
        for w in words:
            for key in OPTIONAL:
                w.setdefault(key, "")
            w["word"] = str(w.get("word", "")).strip()
            tidy.append({k: w[k] for k in ORDER if k in w} | {k: v for k, v in w.items() if k not in ORDER})
        tidy.sort(key=lambda w: str(w.get("word", "")).lower())
        tidy.sort(key=lambda w: str(w.get("added", "")), reverse=True)
        data["words"] = tidy
        PATH.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    for p in problems:
        print(p)
    print(f"{len(words)} words, {len(problems)} problem(s){' (sorted and saved)' if fix else ''}")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
