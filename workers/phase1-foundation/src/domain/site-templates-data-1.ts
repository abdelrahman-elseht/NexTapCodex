// Templates 1 to 13 of the guest site template catalog, in catalog order (classic to clay): data only, converted from
// docs/mockups/guest-templates/data/templates-v2.json (owner-approved tokens, touches, heading font metrics and contrast); site-templates.ts owns the type, the full ordered list and the lookup.
import type { SiteTemplate } from "./site-templates";
export const siteTemplatesPart1: SiteTemplate[] = [
  {
    "id": "classic", "group": "calm", "nameEn": "NexTap classic", "body": null,
    "colors": {"main": "#490f24", "onMain": "#f8f4ec", "page": "#e7dac3", "accent": "#d7ad58", "ink": "#211b1c", "muted": "#6b635c"},
    "tokens": {
      "--primary": "#490f24", "--secondary": "#e7dac3", "--white": "#f8f4ec", "--accent": "#d7ad58",
      "--announcement": "#681533", "--black": "#211b1c", "--ink-dark": "#211b1c", "--small-txt": "#6b635c",
      "--surface-soft": "#f0e7d8", "--line": "#5c544e", "--badge-ink": "#f8f4ec", "--badge-ring": "#f8f4ec",
      "--on-dark-muted": "rgb(248 244 236 / 0.7)", "--shadow-card": "0 2px 2.5px #c9bdaa", "--g-deep": "58 12 29", "--g-lift": "78 22 43",
      "--g-shade": "53 11 26", "--g-base": "34 7 17", "--g-sheen": "133 94 108"
    },
    "touches": {},
    "latin": null,
    "arabic": null,
    "intro": {"scale": 1, "digits": null},
    "contrast": {
      "Text on main colour": 13.9, "Icons/labels on tiles": 13.9, "Headings on page": 11.05,
      "Accent with main": 7.27, "Body text on page": 12.29, "Small grey text on page": 4.27,
      "Small grey on tiles": 5.37, "Text on announcement band": 10.74, "Main on soft panels": 13.45
    }
  },
  {
    "id": "espresso", "group": "calm", "nameEn": "Espresso", "body": "plex",
    "colors": {"main": "#2e1a10", "onMain": "#f7f2ea", "page": "#ead9c4", "accent": "#c8915a", "ink": "#2b1a12", "muted": "#6e5a4c"},
    "tokens": {
      "--primary": "#2e1a10", "--secondary": "#ead9c4", "--white": "#f7f2ea", "--accent": "#c8915a",
      "--announcement": "#412517", "--black": "#2b1a12", "--ink-dark": "#1b0f09", "--small-txt": "#6e5a4c",
      "--surface-soft": "#f0e6d7", "--line": "#645347", "--badge-ink": "#f7f2ea", "--badge-ring": "#f7f2ea",
      "--on-dark-muted": "rgb(247 242 234 / 0.7)", "--shadow-card": "0 2px 2.5px #cdbca9", "--g-deep": "37 21 13", "--g-lift": "52 33 23",
      "--g-shade": "34 19 12", "--g-base": "22 12 8", "--g-sheen": "115 102 95", "--radius-button": "999px",
      "--ink": "#1d100a", "--tint-deep": "21 12 7", "--tint-panel": "29 16 10", "--tint-hero": "20 11 7",
      "--tint-shade": "20 11 7"
    },
    "touches": {"radiusButton": 999},
    "latin": {"file": "espresso-latin.285d73b6ae199d01.woff2", "sizeAdjust": 1.03, "ascent": 102.0, "descent": 34.0, "capRatio": 1.04},
    "arabic": {"file": "espresso-arabic.089d1a6eca3831cf.woff2", "sizeAdjust": 1.012},
    "intro": {"scale": 1, "digits": [-0.118, 0.131, 0.249]},
    "contrast": {
      "Text on main colour": 14.82, "Icons/labels on tiles": 14.82, "Headings on page": 11.97,
      "Accent with main": 6.02, "Body text on page": 12.09, "Small grey text on page": 4.71,
      "Small grey on tiles": 5.83, "Text on announcement band": 12.55, "Main on soft panels": 13.37
    }
  },
  {
    "id": "olive", "group": "calm", "nameEn": "Olive garden", "body": "plex",
    "colors": {"main": "#343d1f", "onMain": "#f4efe4", "page": "#e6ddca", "accent": "#e9a27c", "ink": "#22261a", "muted": "#5f6253"},
    "tokens": {
      "--primary": "#343d1f", "--secondary": "#e6ddca", "--white": "#f4efe4", "--accent": "#e9a27c",
      "--announcement": "#4a572c", "--black": "#22261a", "--ink-dark": "#1e2312", "--small-txt": "#5f6253",
      "--surface-soft": "#ede6d7", "--line": "#5d5d4f", "--badge-ink": "#f4efe4", "--badge-ring": "#f4efe4",
      "--on-dark-muted": "rgb(244 239 228 / 0.7)", "--shadow-card": "0 2px 2.5px #c9c2b0", "--g-deep": "42 49 25", "--g-lift": "58 67 38",
      "--g-shade": "38 45 23", "--g-base": "24 29 15", "--g-sheen": "119 125 105", "--radius-card": "20px",
      "--radius-inner": "16px", "--ink": "#202613", "--tint-deep": "23 27 14", "--tint-panel": "32 38 19",
      "--tint-hero": "23 27 14", "--tint-shade": "22 26 13"
    },
    "touches": {"radiusCard": 20},
    "latin": {"file": "olive-latin.efda8ea8992ff0fe.woff2", "sizeAdjust": 1.105, "ascent": 95.1, "descent": 31.7, "capRatio": 1.04},
    "arabic": {"file": "espresso-arabic.089d1a6eca3831cf.woff2", "sizeAdjust": 1.012},
    "intro": {"scale": 0.998, "digits": [0.019, 0.143, 0.124]},
    "contrast": {
      "Text on main colour": 9.99, "Icons/labels on tiles": 9.99, "Headings on page": 8.49,
      "Accent with main": 5.41, "Body text on page": 11.44, "Small grey text on page": 4.63,
      "Small grey on tiles": 5.45, "Text on announcement band": 6.81, "Main on soft panels": 9.22
    }
  },
  {
    "id": "ember", "group": "bold", "nameEn": "Ember green", "body": "rubik",
    "colors": {"main": "#0b3b32", "onMain": "#f6e7b8", "page": "#ecdcaa", "accent": "#ffd966", "ink": "#0b2a24", "muted": "#4f5a45"},
    "tokens": {
      "--primary": "#0b3b32", "--secondary": "#ecdcaa", "--white": "#f6e7b8", "--accent": "#ffd966",
      "--announcement": "#105447", "--black": "#0b2a24", "--ink-dark": "#06221d", "--small-txt": "#4f5a45",
      "--surface-soft": "#f1e2b1", "--line": "#4e5f4c", "--badge-ink": "#f6e7b8", "--badge-ring": "#f6e7b8",
      "--on-dark-muted": "rgb(246 231 184 / 0.7)", "--shadow-card": "0 2px 2.5px #cac196", "--g-deep": "9 47 40", "--g-lift": "18 65 56",
      "--g-shade": "8 43 37", "--g-base": "5 28 24", "--g-sheen": "92 124 118", "--ink": "#07251f",
      "--tint-deep": "5 27 23", "--tint-panel": "7 37 31", "--tint-hero": "5 26 22", "--tint-shade": "5 25 22"
    },
    "touches": {"strip": "stripes"},
    "latin": {"file": "ember-latin.86648c7fa086858a.woff2", "sizeAdjust": 0.937, "ascent": 112.1, "descent": 37.4, "capRatio": 0.95},
    "arabic": {"file": "ember-arabic.2746527299f03d42.woff2", "sizeAdjust": 0.75},
    "intro": {"scale": 0.975, "digits": [-0.102, 0.162, 0.263]},
    "contrast": {
      "Text on main colour": 10.11, "Icons/labels on tiles": 10.11, "Headings on page": 9.13,
      "Accent with main": 9.12, "Body text on page": 11.22, "Small grey text on page": 5.34,
      "Small grey on tiles": 5.92, "Text on announcement band": 7.16, "Main on soft panels": 9.64
    }
  },
  {
    "id": "bakesale", "group": "bold", "nameEn": "Bake sale", "body": "readex",
    "colors": {"main": "#aa1f2e", "onMain": "#fff8ec", "page": "#fbe0dc", "accent": "#f7c948", "ink": "#3a0d14", "muted": "#6b4a45"},
    "tokens": {
      "--primary": "#aa1f2e", "--secondary": "#fbe0dc", "--white": "#fff8ec", "--accent": "#f7c948",
      "--announcement": "#cf2639", "--black": "#3a0d14", "--ink-dark": "#551017", "--small-txt": "#6b4a45",
      "--surface-soft": "#fdece4", "--line": "#744c50", "--badge-ink": "#fff8ec", "--badge-ring": "#fff8ec",
      "--on-dark-muted": "rgb(255 248 236 / 0.7)", "--shadow-card": "0 2px 2.5px #dec0be", "--g-deep": "117 22 32", "--g-lift": "149 34 46",
      "--g-shade": "107 20 29", "--g-base": "69 13 19", "--g-sheen": "182 102 111", "--ink": "#5b1119",
      "--tint-deep": "66 12 18", "--tint-panel": "91 17 25", "--tint-hero": "64 12 18", "--tint-shade": "63 12 17"
    },
    "touches": {"strip": "stripes", "caps": 1},
    "latin": {"file": "bakesale-latin.0963fdad67f73f47.woff2", "sizeAdjust": 0.767, "ascent": 136.9, "descent": 45.6, "capRatio": 0.94},
    "arabic": {"file": "bakesale-arabic.c1693fa7c644df2b.woff2", "sizeAdjust": 1.032},
    "ui": {"sizeAdjust": 0.997, "ascent": 136.9, "descent": 45.6},
    "intro": {"scale": 1, "digits": [0, 0.095, 0.096]},
    "contrast": {
      "Text on main colour": 6.75, "Icons/labels on tiles": 6.75, "Headings on page": 5.7,
      "Accent with main": 4.55, "Body text on page": 13.46, "Small grey text on page": 6.24,
      "Small grey on tiles": 7.39, "Text on announcement band": 7.44, "Main on soft panels": 6.21
    }
  },
  {
    "id": "records", "group": "street", "nameEn": "Record shop", "body": "alexandria",
    "colors": {"main": "#3f2b26", "onMain": "#f6efe0", "page": "#e9dfc6", "accent": "#f2c230", "ink": "#2a1f1b", "muted": "#5e5248"},
    "tokens": {
      "--primary": "#3f2b26", "--secondary": "#e9dfc6", "--white": "#f6efe0", "--accent": "#f2c230",
      "--announcement": "#593d36", "--black": "#2a1f1b", "--ink-dark": "#251916", "--small-txt": "#5e5248",
      "--surface-soft": "#f0e7d3", "--line": "#63594e", "--badge-ink": "#f6efe0", "--badge-ring": "#f6efe0",
      "--on-dark-muted": "rgb(246 239 224 / 0.7)", "--shadow-card": "0 2px 2.5px #ccc2ac", "--g-deep": "50 34 30", "--g-lift": "69 49 45",
      "--g-shade": "46 31 28", "--g-base": "30 20 18", "--g-sheen": "126 113 110", "--radius-card": "2px",
      "--radius-inner": "0px", "--radius-button": "2px", "--radius-tile": "2px", "--radius-sheet": "8px",
      "--ink": "#271b18", "--tint-deep": "28 19 17", "--tint-panel": "39 27 24", "--tint-hero": "28 19 17",
      "--tint-shade": "27 18 16"
    },
    "touches": {"radiusCard": 2, "radiusButton": 2, "radiusTile": 2, "strip": "rule", "caps": 1},
    "latin": {"file": "records-latin.e90551bb1ecbfbce.woff2", "sizeAdjust": 0.814, "ascent": 125.1, "descent": 46.8, "capRatio": 0.94},
    "arabic": {"file": "records-arabic.59932d2f7c185196.woff2", "sizeAdjust": 0.986},
    "ui": {"sizeAdjust": 1.022, "ascent": 125.1, "descent": 46.8},
    "intro": {"scale": 1, "digits": [-0.061, 0.085, 0.146]},
    "contrast": {
      "Text on main colour": 11.57, "Icons/labels on tiles": 11.57, "Headings on page": 9.99,
      "Accent with main": 7.91, "Body text on page": 12.09, "Small grey text on page": 5.7,
      "Small grey on tiles": 6.61, "Text on announcement band": 8.55, "Main on soft panels": 10.77
    }
  },
  {
    "id": "doughy", "group": "bold", "nameEn": "Peach dough", "body": "rubik",
    "colors": {"main": "#4a0a14", "onMain": "#ffe9d6", "page": "#ffd5b8", "accent": "#ff7a2f", "ink": "#4a0a14", "muted": "#6e3a3a"},
    "tokens": {
      "--primary": "#4a0a14", "--secondary": "#ffd5b8", "--white": "#ffe9d6", "--accent": "#ff7a2f",
      "--announcement": "#690e1c", "--black": "#4a0a14", "--ink-dark": "#2b060c", "--small-txt": "#6e3a3a",
      "--surface-soft": "#ffdfc7", "--line": "#804745", "--badge-ink": "#ffe9d6", "--badge-ring": "#ffe9d6",
      "--on-dark-muted": "rgb(255 233 214 / 0.7)", "--shadow-card": "0 2px 2.5px #e4b79f", "--g-deep": "59 8 16", "--g-lift": "79 17 27",
      "--g-shade": "54 7 15", "--g-base": "35 5 9", "--g-sheen": "134 91 98", "--radius-card": "20px",
      "--radius-inner": "16px", "--ink": "#2e060c", "--tint-deep": "33 5 9", "--tint-panel": "46 6 12",
      "--tint-hero": "33 4 9", "--tint-shade": "32 4 9"
    },
    "touches": {"radiusCard": 20},
    "latin": {"file": "doughy-latin.cee766ebdd0344f0.woff2", "sizeAdjust": 0.817, "ascent": 125.1, "descent": 46.3, "capRatio": 0.92},
    "arabic": {"file": "ember-arabic.2746527299f03d42.woff2", "sizeAdjust": 0.75},
    "intro": {"scale": 0.991, "digits": [-0.15, 0.155, 0.305]},
    "contrast": {
      "Text on main colour": 13.3, "Icons/labels on tiles": 13.3, "Headings on page": 11.5,
      "Accent with main": 6.01, "Body text on page": 11.5, "Small grey text on page": 6.64,
      "Small grey on tiles": 7.68, "Text on announcement band": 10.64, "Main on soft panels": 12.37
    }
  },
  {
    "id": "checker", "group": "bold", "nameEn": "Checker red", "body": "rubik",
    "colors": {"main": "#aa1914", "onMain": "#fff6e6", "page": "#ffe6c2", "accent": "#ffc72c", "ink": "#1b1b1b", "muted": "#5a4c40"},
    "tokens": {
      "--primary": "#aa1914", "--secondary": "#ffe6c2", "--white": "#fff6e6", "--accent": "#ffc72c",
      "--announcement": "#cf1f18", "--black": "#1b1b1b", "--ink-dark": "#550d0a", "--small-txt": "#5a4c40",
      "--surface-soft": "#ffeed4", "--line": "#5f584d", "--badge-ink": "#fff6e6", "--badge-ring": "#fff6e6",
      "--on-dark-muted": "rgb(255 246 230 / 0.7)", "--shadow-card": "0 2px 2.5px #ddc8a9", "--g-deep": "117 18 14", "--g-lift": "149 29 24",
      "--g-shade": "107 16 12", "--g-base": "69 10 8", "--g-sheen": "182 99 96", "--ink": "#5b0e0b",
      "--tint-deep": "66 10 8", "--tint-panel": "91 14 11", "--tint-hero": "64 10 7", "--tint-shade": "63 9 7"
    },
    "touches": {"strip": "checker"},
    "latin": {"file": "checker-latin.ce25289ae1604b02.woff2", "sizeAdjust": 0.739, "ascent": 129.9, "descent": 59.6, "capRatio": 0.74},
    "arabic": {"file": "bakesale-arabic.c1693fa7c644df2b.woff2", "sizeAdjust": 1.032},
    "intro": {"scale": 1, "digits": [-0.095, 0.142, 0.238]},
    "contrast": {
      "Text on main colour": 6.85, "Icons/labels on tiles": 6.85, "Headings on page": 6.07,
      "Accent with main": 4.71, "Body text on page": 14.23, "Small grey text on page": 6.82,
      "Small grey on tiles": 7.7, "Text on announcement band": 7.09, "Main on soft panels": 6.45
    }
  },
  {
    "id": "riot", "group": "street", "nameEn": "Grill night", "body": "alexandria",
    "colors": {"main": "#1e1d1b", "onMain": "#f3ead8", "page": "#e8dcc4", "accent": "#ffcf3a", "ink": "#1e1d1b", "muted": "#5b5246"},
    "tokens": {
      "--primary": "#1e1d1b", "--secondary": "#e8dcc4", "--white": "#f3ead8", "--accent": "#ffcf3a",
      "--announcement": "#2b2926", "--black": "#1e1d1b", "--ink-dark": "#111110", "--small-txt": "#5b5246",
      "--surface-soft": "#eee3ce", "--line": "#5b564e", "--badge-ink": "#f3ead8", "--badge-ring": "#f3ead8",
      "--on-dark-muted": "rgb(243 234 216 / 0.7)", "--shadow-card": "0 2px 2.5px #cabfab", "--g-deep": "24 23 22", "--g-lift": "37 36 34",
      "--g-shade": "22 21 20", "--g-base": "14 14 13", "--g-sheen": "104 104 102", "--ink": "#131211",
      "--tint-deep": "14 13 12", "--tint-panel": "19 18 17", "--tint-hero": "13 13 12", "--tint-shade": "13 12 12"
    },
    "touches": {"strip": "checker", "caps": 1},
    "latin": {"file": "riot-latin.7f54966e8a6adcbb.woff2", "sizeAdjust": 0.941, "ascent": 113.2, "descent": 35.5, "capRatio": 0.94},
    "arabic": {"file": "records-arabic.59932d2f7c185196.woff2", "sizeAdjust": 0.986},
    "ui": {"sizeAdjust": 1.223, "ascent": 113.2, "descent": 35.5},
    "intro": {"scale": 1, "digits": [-0.008, 0.026, 0.034]},
    "contrast": {
      "Text on main colour": 14.09, "Icons/labels on tiles": 14.09, "Headings on page": 12.4,
      "Accent with main": 11.42, "Body text on page": 12.4, "Small grey text on page": 5.64,
      "Small grey on tiles": 6.41, "Text on announcement band": 12.14, "Main on soft panels": 13.25
    }
  },
  {
    "id": "crumbs", "group": "calm", "nameEn": "Amber crumbs", "body": "rubik",
    "colors": {"main": "#1c0d07", "onMain": "#fff4dc", "page": "#ffe5b0", "accent": "#ff9f0a", "ink": "#1c0d07", "muted": "#6b5444"},
    "tokens": {
      "--primary": "#1c0d07", "--secondary": "#ffe5b0", "--white": "#fff4dc", "--accent": "#ff9f0a",
      "--announcement": "#28120a", "--black": "#1c0d07", "--ink-dark": "#100804", "--small-txt": "#6b5444",
      "--surface-soft": "#ffecc6", "--line": "#604e3a", "--badge-ink": "#fff4dc", "--badge-ring": "#fff4dc",
      "--on-dark-muted": "rgb(255 244 220 / 0.7)", "--shadow-card": "0 2px 2.5px #ddc597", "--g-deep": "22 10 6", "--g-lift": "35 20 14",
      "--g-shade": "20 9 5", "--g-base": "13 6 3", "--g-sheen": "103 93 89", "--ink": "#110804",
      "--tint-deep": "13 6 3", "--tint-panel": "17 8 4", "--tint-hero": "12 6 3", "--tint-shade": "12 6 3"
    },
    "touches": {},
    "latin": {"file": "crumbs-latin.5fa89a8af127da9e.woff2", "sizeAdjust": 1.036, "ascent": 101.4, "descent": 33.8, "capRatio": 1.04},
    "arabic": {"file": "bakesale-arabic.c1693fa7c644df2b.woff2", "sizeAdjust": 1.032},
    "ui": {"sizeAdjust": 1.149, "ascent": 101.4, "descent": 33.8},
    "intro": {"scale": 1, "digits": [-0.177, 0.125, 0.302]},
    "contrast": {
      "Text on main colour": 17.32, "Icons/labels on tiles": 17.32, "Headings on page": 15.39,
      "Accent with main": 9.2, "Body text on page": 15.39, "Small grey text on page": 5.74,
      "Small grey on tiles": 6.46, "Text on announcement band": 16.28, "Main on soft panels": 16.28
    }
  },
  {
    "id": "night", "group": "street", "nameEn": "Night shift", "body": "alexandria",
    "colors": {"main": "#0d0d0d", "onMain": "#f5f5f0", "page": "#e8e6df", "accent": "#ff5a1f", "ink": "#0d0d0d", "muted": "#55534e"},
    "tokens": {
      "--primary": "#0d0d0d", "--secondary": "#e8e6df", "--white": "#f5f5f0", "--accent": "#ff5a1f",
      "--announcement": "#121212", "--black": "#0d0d0d", "--ink-dark": "#080808", "--small-txt": "#55534e",
      "--surface-soft": "#eeeee8", "--line": "#4f4e4c", "--badge-ink": "#f5f5f0", "--badge-ring": "#f5f5f0",
      "--on-dark-muted": "rgb(245 245 240 / 0.7)", "--shadow-card": "0 2px 2.5px #c7c5bf", "--g-deep": "10 10 10", "--g-lift": "20 20 20",
      "--g-shade": "9 9 9", "--g-base": "6 6 6", "--g-sheen": "93 93 93", "--radius-card": "4px",
      "--radius-inner": "0px", "--radius-button": "4px", "--ink": "#080808", "--tint-deep": "6 6 6",
      "--tint-panel": "8 8 8", "--tint-hero": "6 6 6", "--tint-shade": "6 6 6"
    },
    "touches": {"strip": "stripes", "caps": 1, "radiusCard": 4, "radiusButton": 4},
    "latin": {"file": "night-latin.4219e6b36c227282.woff2", "sizeAdjust": 0.824, "ascent": 124.4, "descent": 45.6, "capRatio": 0.94},
    "arabic": {"file": "records-arabic.59932d2f7c185196.woff2", "sizeAdjust": 0.986},
    "ui": {"sizeAdjust": 1.071, "ascent": 124.4, "descent": 45.6},
    "intro": {"scale": 1, "digits": [-0.031, 0.102, 0.133]},
    "contrast": {
      "Text on main colour": 17.77, "Icons/labels on tiles": 17.77, "Headings on page": 15.56,
      "Accent with main": 6.23, "Body text on page": 15.56, "Small grey text on page": 6.15,
      "Small grey on tiles": 7.02, "Text on announcement band": 17.13, "Main on soft panels": 16.69
    }
  },
  {
    "id": "sky", "group": "bright", "nameEn": "Sky checkers", "body": "readex",
    "colors": {"main": "#2140c4", "onMain": "#ffffff", "page": "#d9e8fb", "accent": "#ffd400", "ink": "#0d1f6e", "muted": "#44507f"},
    "tokens": {
      "--primary": "#2140c4", "--secondary": "#d9e8fb", "--white": "#ffffff", "--accent": "#ffd400",
      "--announcement": "#2c57ff", "--black": "#0d1f6e", "--ink-dark": "#12236c", "--small-txt": "#44507f",
      "--surface-soft": "#ecf4fd", "--line": "#4a5b98", "--badge-ink": "#ffffff", "--badge-ring": "#ffffff",
      "--on-dark-muted": "rgb(255 255 255 / 0.7)", "--shadow-card": "0 2px 2.5px #bacae6", "--g-deep": "25 49 149", "--g-lift": "38 67 188",
      "--g-shade": "23 45 136", "--g-base": "15 29 87", "--g-sheen": "105 125 209", "--ink": "#132673",
      "--tint-deep": "14 27 84", "--tint-panel": "19 38 115", "--tint-hero": "14 27 82", "--tint-shade": "13 26 80"
    },
    "touches": {"strip": "checker", "caps": 1},
    "latin": {"file": "sky-latin.9068cef5636f95cb.woff2", "sizeAdjust": 0.941, "ascent": 108.6, "descent": 40.2, "capRatio": 0.94},
    "arabic": {"file": "sky-arabic.15b36513460843dc.woff2", "sizeAdjust": 0.976},
    "ui": {"sizeAdjust": 1.178, "ascent": 108.6, "descent": 40.2},
    "intro": {"scale": 1, "digits": [-0.007, 0.11, 0.117]},
    "contrast": {
      "Text on main colour": 8.09, "Icons/labels on tiles": 8.09, "Headings on page": 6.51,
      "Accent with main": 5.65, "Body text on page": 11.74, "Small grey text on page": 6.25,
      "Small grey on tiles": 7.78, "Text on announcement band": 10.48, "Main on soft panels": 7.29
    }
  },
  {
    "id": "clay", "group": "calm", "nameEn": "Clay studio", "body": "readex",
    "colors": {"main": "#1b1918", "onMain": "#f6f1ee", "page": "#ebe1da", "accent": "#e2551d", "ink": "#1b1918", "muted": "#5f5753"},
    "tokens": {
      "--primary": "#1b1918", "--secondary": "#ebe1da", "--white": "#f6f1ee", "--accent": "#e2551d",
      "--announcement": "#262422", "--black": "#1b1918", "--ink-dark": "#100e0e", "--small-txt": "#5f5753",
      "--surface-soft": "#f0e9e4", "--line": "#595552", "--badge-ink": "#f6f1ee", "--badge-ring": "#f6f1ee",
      "--on-dark-muted": "rgb(246 241 238 / 0.7)", "--shadow-card": "0 2px 2.5px #ccc3bd", "--g-deep": "22 20 19", "--g-lift": "34 32 31",
      "--g-shade": "20 18 18", "--g-base": "13 12 11", "--g-sheen": "102 101 100", "--radius-button": "999px",
      "--ink": "#11100f", "--tint-deep": "12 11 11", "--tint-panel": "17 16 15", "--tint-hero": "12 11 11",
      "--tint-shade": "12 11 10"
    },
    "touches": {"radiusButton": 999, "strip": "rule"},
    "latin": {"file": "clay-latin.7dcff99b12a7452a.woff2", "sizeAdjust": 0.793, "ascent": 125.9, "descent": 50.7, "capRatio": 0.85},
    "arabic": {"file": "records-arabic.59932d2f7c185196.woff2", "sizeAdjust": 0.986},
    "intro": {"scale": 0.976, "digits": [-0.117, 0.188, 0.306]},
    "contrast": {
      "Text on main colour": 15.63, "Icons/labels on tiles": 15.63, "Headings on page": 13.61,
      "Accent with main": 4.63, "Body text on page": 13.61, "Small grey text on page": 5.48,
      "Small grey on tiles": 6.3, "Text on announcement band": 13.8, "Main on soft panels": 14.58
    }
  }
];
