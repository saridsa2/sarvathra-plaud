# Initial monorepo import

The initial import collects eight previously independent, uncommitted component
working trees into one repository. Existing directory names preserve relative links
and script paths. It is a source snapshot, not an import of unrelated Git history.
The original workspace and its running services are unchanged.

The active product is mobile + edge + pipeline + knowledge. SwiftUI, early MLX,
Modal and design prototypes are retained as historical reference at their existing
paths. Modal is retired. The personal-agent-builder specification was included
in the initial snapshot and subsequently moved to the independent private
[Personal Agent Factory repository](https://github.com/saridsa2/personal-agent-factory).
Its product documents and implementation belong there, not in this repository.

Excluded: dependencies, build output, generated iOS/Android projects, model weights,
private runtime configurations, recordings, XAPK/firmware, demo capture artifacts,
and Font Awesome Pro vector data. A names-only icon manifest and local generator
preserve the licensed developer build. A recorder serial embedded in Android test
fixtures was replaced consistently in assertions and manufacturer bytes with a
synthetic value. Developer signing/account defaults were removed from configuration.
The supplied AGENTS.md is preserved verbatim.

Older component READMEs and validation notes describe historical milestones. The
root README identifies current responsibilities and prerequisites. No deployment,
recording, model execution or hardware enrollment is performed by cloning.
