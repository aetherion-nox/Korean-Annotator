# Korean Annotator maintenance

- First classify each change as shared behavior or a product-specific requirement. Implement generic annotation, dictionary, model, review, cache, batching, settings and UI components in the relevant shared package.
- Never copy a shared implementation into an app or manually propagate fixes between app trees. Products expose environment, input, output and workflow differences as small adapters or explicit capabilities.
- Keep common setting semantics and defaults aligned unless a documented product difference requires otherwise. Do not remove a working behavior simply to achieve code uniformity.
- Shared changes must pass every product's relevant regression suite, build and package checks. Product-only changes need the affected product's checks. Products remain independently installable and releasable.
- This monorepo is the sole development location. Do not perform daily development or releases in legacy repositories. Do not rewrite or drop legacy history.
- Never commit credentials, tokens, signing keys, or private backup material.
