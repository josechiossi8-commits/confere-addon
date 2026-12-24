"""Gera ZIPs pequenos de exemplo para a suíte local (só biblioteca padrão)."""
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile
import json

OUT = Path(__file__).parent / "fixtures"
OUT.mkdir(exist_ok=True)

manifest = {
    "format_version": 2,
    "header": {
        "name": "Exemplo de Recursos",
        "description": "Fixture de teste local",
        "uuid": "8d79d5b8-83df-4d75-94d7-3d37a52b9190",
        "version": [1, 0, 0],
        "min_engine_version": [1, 20, 0],
    },
    "modules": [{
        "type": "resources",
        "uuid": "0d4afc60-8d2a-4cc2-9de1-cd929f3cae1a",
        "version": [1, 0, 0],
    }],
}

with ZipFile(OUT / "valid.mcpack", "w", ZIP_DEFLATED) as z:
    z.writestr("manifest.json", json.dumps(manifest))
    z.writestr("textures/blocks/sample.png", b"fake-image-content-for-structure-test")

with ZipFile(OUT / "bad-json.mcpack", "w", ZIP_DEFLATED) as z:
    z.writestr("manifest.json", "{not valid JSON")

bad_uuid = json.loads(json.dumps(manifest))
bad_uuid["header"]["uuid"] = "not-a-uuid"
bad_uuid["modules"][0]["version"] = [1, -1, 0]
with ZipFile(OUT / "bad-fields.mcpack", "w", ZIP_DEFLATED) as z:
    z.writestr("manifest.json", json.dumps(bad_uuid))
    z.writestr("textures/sample.png", b"x")

with ZipFile(OUT / "nested-manifest.mcpack", "w", ZIP_DEFLATED) as z:
    z.writestr("addon/manifest.json", json.dumps(manifest))
    z.writestr("textures/sample.png", b"x")

with ZipFile(OUT / "traversal.mcpack", "w", ZIP_STORED) as z:
    z.writestr("../outside.txt", "no extraction should happen")
    z.writestr("manifest.json", json.dumps(manifest))

# ZIP válido, porém sem nenhum manifest.
with ZipFile(OUT / "missing-manifest.mcpack", "w", ZIP_DEFLATED) as z:
    z.writestr("textures/sample.png", b"x")
