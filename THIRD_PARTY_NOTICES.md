# Third-party notices

- **Font Awesome Pro:** icon vector paths are not distributed in this repository.
  `scripts/icon-manifest.json` contains icon names/styles only. Developers with an
  appropriate license can generate ignored subsets from their own SVG package using
  `scripts/prepare-icons.py`. The original developer used version 7.3.1. Generated
  assets remain subject to that license; do not commit them or publish the SVG package.
- **Geist / Geist Mono:** bundled font license copies are retained in
  `sarvathra-mobile/assets/fonts/LICENSE.txt` and `sarvathra-design/assets/fonts/LICENSE.txt`.
- **Ignite:** the mobile project was generated from Infinite Red's Ignite template.
  Existing template notices and comments are retained; dependency licenses apply.
- **vLLM, Whisper, DBOS and other dependencies:** installed separately from the
  manifests and lockfiles. Their respective software and model licenses apply.
  Model weights and the licensed Conductor distribution are not included.
- **Plaud:** no official APK, extracted application source, or firmware image is
  included. The recorder integration is an independent interoperability implementation.

Publication of this repository does not grant a new license to third-party assets.
No project-wide open-source license has been selected for the original Sarvathra code.
