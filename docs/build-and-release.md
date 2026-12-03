# Build, test and release

The repository uses Python 3.12 and Node.js 22 in CI. Install the GitHub CLI (`gh`) to fetch pinned release inputs and npm dependencies as required by the build. Build a standalone extension from a verified runtime ZIP. Choose `web`, `epub`, or `srt`; you do not need to build all three.

```sh
product=web
mkdir -p .work
GITHUB_REPOSITORY=aetherion-nox/Korean-Hanja-Loanword-Annotator python3 scripts/release_inputs.py "$product" ".work/$product-runtime.zip"
python3 scripts/build.py "$product" --runtime ".work/$product-runtime.zip" --stage ".work/$product"
```

Find the packaged extension ZIP in `dist/`. To test it manually, unpack it and load the folder with `manifest.json` in Chrome's extension manager. Do not load the corresponding `apps/` directory directly: the build brings in the shared modules and browser runtime.

```sh
python3 -m unittest discover -s tests -p 'test_*.py'
(
  cd ".work/$product"
  npm ci --no-audit --no-fund --ignore-scripts
  find tests -name 'test_*.py' | sort | while IFS= read -r test; do
    PYTHONPATH=python/browser-support python "$test" || exit
  done
  node --test --test-timeout=120000 tests/*.test.mjs
)
```

The [product workflow](../.github/workflows/product.yml) also tests a Chromium in-place upgrade against the verified runtime input. Maintainers should use the [repository workflows](../.github/workflows) to validate and release the affected product or all products. Update the appropriate product in [`versions.json`](../versions.json) and use a product-scoped tag (`web-vX.Y.Z`, `epub-vX.Y.Z`, or `srt-vX.Y.Z`). Do not commit runtime caches, dictionary attachments or credentials.
