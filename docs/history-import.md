# Keep the legacy repositories and start a clean history

The unified repository begins with the current migration as its first commit. Do not import legacy commits, branches, tags, or releases into it. The original repositories remain the authoritative location for their own full histories.

1. Record verified default-branch SHAs, latest official versions, release metadata, and critical release attachments before publication. Retain any copies of legacy Git bundles and metadata securely outside the new repository; do not commit them or change legacy Git histories.
2. Seed the new private repository's authenticated `build-runtime-v1` release (internal, not a product release) with verified baseline build inputs (the SRT baseline excludes legacy changelogs and its old README) `web-runtime.zip`, `epub-runtime.zip`, `srt-runtime.zip`, and `hanja_dict.zip`. Check every download against the predetermined SHA256. These inputs allow independent builds after old repositories become private. Store no tokens in source.
3. Verify the first independent formal release of every product. Verify its tested commit, ZIP manifest, and downloadable attachment checksum. Only then add the new repository link to legacy READMEs, set private where not already private, archive, and verify authenticated access to original code, branches, tags, Issues/PR/Wiki and old release assets.
4. Use the actual time for every new commit; no amended or fabricated timestamps, no force pushes. Keep daily changes in the new repository.
