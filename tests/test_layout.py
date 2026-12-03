import json
import sys
import tempfile
from pathlib import Path
from unittest import TestCase

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from materialize import ROOT, PRODUCTS, materialize


class LayoutContract(TestCase):
    def test_shared_engine_not_shadowed_and_independent_packaging_paths(self):
        inventory = json.loads((ROOT / "shared-files.json").read_text())
        required = {"annotation-pipeline.js", "choice-review.js", "review-payload.js",
                    "personal-dictionary.js", "python/backend/analysis.py"}
        shared_all = {record["target"] for record in inventory.values()
                      if set(record["products"]) == set(PRODUCTS)}
        self.assertTrue(required <= shared_all)
        with tempfile.TemporaryDirectory() as tmp:
            staged = []
            for product in PRODUCTS:
                folder = Path(tmp) / product
                materialize(product, folder)
                manifest = json.loads((folder / "manifest.json").read_bytes())
                package = json.loads((folder / "package.json").read_bytes())
                self.assertEqual(manifest["version"], package["version"])
                self.assertTrue((folder / manifest["background"]["service_worker"]).is_file())
                staged.append(folder)
            for target in required:
                self.assertEqual(len({(folder / target).read_bytes() for folder in staged}), 1)
