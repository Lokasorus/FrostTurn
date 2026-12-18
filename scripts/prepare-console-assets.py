"""Package a FrostTurn CDK assembly for upload through the AWS console."""

import argparse
import json
import shutil
import zipfile
from pathlib import Path


def package(assembly: Path, output: Path, bucket: str, region: str) -> None:
    manifest = json.loads((assembly / "FrostTurn.assets.json").read_text(encoding="utf-8"))
    template = assembly / "FrostTurn.template.json"
    if "BootstrapVersion" in json.loads(template.read_text(encoding="utf-8")).get("Parameters", {}):
        raise ValueError("Synthesize with the consoleAssetBucket context before packaging.")

    output.mkdir(parents=True, exist_ok=False)
    for entry in manifest["files"].values():
        source = assembly / entry["source"]["path"]
        if source == template:
            continue
        destinations = list(entry["destinations"].values())
        if len(destinations) != 1 or destinations[0]["bucketName"] != bucket or destinations[0]["region"] != region:
            raise ValueError(f"Unexpected destination for {entry['displayName']}")
        key = destinations[0]["objectKey"]
        if Path(key).name != key:
            raise ValueError(f"Expected a flat object key, got {key}")
        target = output / key
        mode = entry["source"]["packaging"]
        if mode == "file":
            shutil.copyfile(source, target)
        elif mode == "zip":
            with zipfile.ZipFile(target, "w", compression=zipfile.ZIP_DEFLATED) as archive:
                for file in sorted(source.rglob("*")):
                    if file.is_file():
                        archive.write(file, file.relative_to(source).as_posix())
        else:
            raise ValueError(f"Unsupported CDK asset packaging mode {mode}")
        print(f"{entry['displayName']} -> {key}")

    shutil.copyfile(template, output / template.name)
    print(f"CloudFormation template -> {template.name}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("assembly", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("bucket")
    parser.add_argument("region")
    args = parser.parse_args()
    package(args.assembly, args.output, args.bucket, args.region)
