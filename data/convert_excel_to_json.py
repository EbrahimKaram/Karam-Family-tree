import json
from pathlib import Path

import pandas as pd

source_file = Path("Baskinta Names.xlsx")
out_dir = Path("src/data")
out_file = out_dir / "people.json"


def clean_value(value):
    if pd.isna(value):
        return ""
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    return str(value).strip()


def normalize_gender(value):
    text = clean_value(value)
    if text == "1":
        return "Male"
    if text == "2":
        return "Female"
    return text


def main():
    df = pd.read_excel(source_file)
    df.columns = [str(col).strip() for col in df.columns]

    records = []
    for index, row in df.iterrows():
        national_id = clean_value(row.get("National ID", ""))
        name = clean_value(row.get("Name", ""))

        if not name:
            continue

        records.append(
            {
                "id": national_id or f"name:{name}:{index}",
                "nationalId": national_id,
                "name": name,
                "father": clean_value(row.get("Father", "")),
                "mother": clean_value(row.get("Mothers's Name", "")),
                "gender": normalize_gender(row.get("Gender", "")),
                "birthday": clean_value(row.get("Birthday", "")),
                "religion": clean_value(row.get("Religion", "")),
                "registration": clean_value(row.get("Registration", "")),
                "notes": clean_value(row.get("Notes", "")),
                "photoUrl": "",
            }
        )

    out_dir.mkdir(parents=True, exist_ok=True)
    out_file.write_text(json.dumps(records, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"Wrote {len(records)} people to {out_file}")


if __name__ == "__main__":
    main()
