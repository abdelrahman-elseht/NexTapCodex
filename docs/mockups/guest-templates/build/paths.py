"""Shared paths for the guest template mockup build. Nothing here is served by any app."""
import os
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)  # docs/mockups/guest-templates
REPO = os.path.abspath(os.path.join(ROOT, '..', '..', '..'))
ASSETS = os.path.join(REPO, 'workers/phase1-foundation/public/profile-assets')
DATA = os.path.join(ROOT, 'data')
PAL = os.path.join(DATA, 'templates-v2.json')
SPEED = os.path.join(DATA, 'speed.json')
SCREENS = os.path.join(DATA, 'screens')
FONTS = os.path.join(ROOT, 'fonts')
OUT = os.environ.get('GT_OUT', '/tmp/nextap-guest-templates')
WORK = os.environ.get('GT_WORK', OUT + '-work')
SHOTS = os.environ.get('GT_SHOTS', OUT + '-shots')
# Full (not subset) Google Fonts files, only needed when fonts.py makes new subsets.
SRC_FONTS = os.environ.get('GT_SRC_FONTS', os.path.join(WORK, 'src-fonts'))
